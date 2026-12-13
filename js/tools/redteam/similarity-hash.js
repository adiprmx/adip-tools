import { h as T } from '../../core.js';

export const meta = {
  id: 'similarity-hash',
  name: 'Kemiripan Dokumen',
  cat: 'redteam',
  icon: '🧬',
  desc: 'Sidik mirip (shingle + SimHash) untuk mengelompokkan dokumen yang diubah sedikit.',
  keywords: 'kemiripan,simhash,shingle,jaccard,plagiarisme,klaster,dokumen,forensik',
  since: '6.23.0',
};

/* Dua ukuran berbeda, sengaja dipakai bersama:
   - Jaccard atas 5-gram: tahan suntingan kecil, tapi bukan jarak.
   - SimHash 64-bit: jarak Hamming antar dua dokumen, bisa dikelompokkan. */

const K = 5;

function normalisasi(s) {
  return String(s).toLowerCase().replace(/\s+/g, ' ').trim();
}

function shingle(teks) {
  const set = new Set();
  const t = normalisasi(teks);
  for (let i = 0; i + K <= t.length; i++) set.add(t.slice(i, i + K));
  return set;
}

function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let irisan = 0;
  a.forEach((x) => { if (b.has(x)) irisan++; });
  return irisan / (a.size + b.size - irisan);
}

function hash32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function simhash(set) {
  const bit = new Array(64).fill(0);
  set.forEach((s) => {
    const h1 = hash32(s);
    const h2 = hash32(s + '#2');
    for (let i = 0; i < 32; i++) {
      bit[i] += (h1 >>> i) & 1 ? 1 : -1;
      bit[i + 32] += (h2 >>> i) & 1 ? 1 : -1;
    }
  });
  let a = 0, b = 0;
  for (let i = 0; i < 32; i++) {
    if (bit[i] > 0) a |= 1 << i;
    if (bit[i + 32] > 0) b |= 1 << i;
  }
  return [a >>> 0, b >>> 0];
}

function hamming(s1, s2) {
  let n = 0;
  for (let i = 0; i < 2; i++) {
    let x = (s1[i] ^ s2[i]) >>> 0;
    while (x) { n += x & 1; x >>>= 1; }
  }
  return n;
}

export function render(root) {
  const taA = T.ta(6, 'Dokumen A');
  const taB = T.ta(6, 'Dokumen B');
  const box = T.out();
  const btn = T.btn('Bandingkan', jalan, true);

  function jalan() {
    if (!taA.value.trim() || !taB.value.trim()) { T.notice(box, T.esc('Isi dua dokumen dulu.'), 'info'); return; }
    const a = shingle(taA.value), b = shingle(taB.value);
    const j = jaccard(a, b);
    const h1 = simhash(a), h2 = simhash(b);
    const ham = hamming(h1, h2);
    const identik = normalisasi(taA.value) === normalisasi(taB.value);

    const putusan = identik ? 'Identik'
      : j > 0.8 ? 'Sangat mirip — kemungkinan salinan dengan suntingan kecil'
        : j > 0.5 ? 'Mirip sebagian — ada blok yang sama'
          : j > 0.2 ? 'Sedikit mirip — mungkin satu sumber, banyak diubah'
            : 'Berbeda';

    T.show(box, '');
    box.appendChild(T.calcResult({
      big: (j * 100).toFixed(1) + '%',
      label: putusan,
      rows: [
        ['Jaccard (5-gram)', j.toFixed(4)],
        ['Jarak Hamming SimHash', ham + ' dari 64 bit'],
        ['Shingle unik A / B', a.size + ' / ' + b.size],
        ['Panjang A / B', normalisasi(taA.value).length + ' / ' + normalisasi(taB.value).length + ' karakter'],
      ],
      explain: 'Jaccard mengukur porsi potongan teks yang sama. Hamming menunjukkan jarak sidik: di bawah 8 bit biasanya dokumen turunan dari sumber yang sama.',
      note: 'Ambang di atas praktik umum, bukan angka ajaib. Untuk klaster besar, bandingkan tiap pasangan lalu kelompokkan pada Hamming ≤ 8.',
    }));
    box.appendChild(T.el('<p class="hint" style="margin-top:8px;line-height:1.6">Semua dihitung lokal tanpa model. Dokumen yang diterjemahkan atau ditulis ulang total bisa lolos dari uji ini — itu batas metode berbasis n-gram.</p>'));
  }

  root.appendChild(T.row(btn));
  root.appendChild(T.field('Dokumen A', taA, 'Tempel teks; PDF/Word harus diekstrak dulu.'));
  root.appendChild(T.field('Dokumen B', taB, 'Tempel teks pembanding.'));
  root.appendChild(box);
}
