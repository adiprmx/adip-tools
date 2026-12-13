import { h as T } from '../../core.js';

export const meta = {
  id: 'steganalysis',
  name: 'Steganalysis',
  cat: 'redteam',
  icon: '🔬',
  desc: 'Deteksi pesan tersembunyi di bit piksel: chi-square, RS analysis, dan rasio LSB.',
  keywords: 'steganalysis,lsb,chi-square,rs analysis,forensik,gambar,deteksi',
  since: '6.23.0',
};

/* Tiga uji klasik, semuanya dihitung dari piksel:
   1. Rasio LSB  — citra alami punya LSB hampir acak; pesan LSB membuatnya
      lebih acak dari seharusnya pada kanal tertentu.
   2. Chi-square — pasangan nilai (2k, 2k+1) pada citra alami tidak seimbang;
      penyisipan LSB membuat pasangan itu menyamakan frekuensinya.
   3. RS analysis — kelompok piksel diacak dengan fungsi flipping; citra bersih
      dan citra berisi pesan memberi kurva berbeda. Versi di sini memakai
      pendekatan sederhana: perbandingan jumlah grup yang naik/turun. */

async function ambilData(file) {
  const bmp = await createImageBitmap(file);
  const c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  if (bmp.close) bmp.close();
  return { data: ctx.getImageData(0, 0, c.width, c.height).data, lebar: c.width, tinggi: c.height };
}

function chiSquare(kanal) {
  const freq = new Array(256).fill(0);
  for (const v of kanal) freq[v]++;
  let chi = 0, derajat = 0;
  for (let i = 0; i < 256; i += 2) {
    const a = freq[i], b = freq[i + 1];
    const harap = (a + b) / 2;
    if (harap > 5) {
      chi += ((a - harap) ** 2) / harap + ((b - harap) ** 2) / harap;
      derajat += 1;
    }
  }
  return { chi, derajat, rasio: derajat ? chi / derajat : 0 };
}

function rsAnalysis(kanal) {
  let naik = 0, turun = 0, jumlah = 0;
  for (let i = 0; i + 3 < kanal.length; i += 4) {
    const g = [kanal[i], kanal[i + 1], kanal[i + 2], kanal[i + 3]];
    const f = (x) => (x % 2 === 0 ? x + 1 : x - 1);
    const beda = (a) => (Math.abs(a[1] - a[0]) + Math.abs(a[2] - a[1]) + Math.abs(a[3] - a[2]));
    const asli = beda(g);
    const acak = beda([f(g[0]), f(g[1]), f(g[2]), f(g[3])]);
    if (acak > asli) naik++;
    else if (acak < asli) turun++;
    jumlah++;
  }
  return { naik, turun, jumlah, rasio: jumlah ? (naik - turun) / jumlah : 0 };
}

function rasioLsb(kanal) {
  let satu = 0;
  for (let i = 0; i < kanal.length; i += 2) satu += kanal[i] & 1;
  return satu / Math.ceil(kanal.length / 2);
}

export function render(root) {
  const inFile = T.input('file', '');
  const box = T.out();
  const btn = T.btn('Analisis', jalan, true);
  let hasil = null;

  async function jalan() {
    const f = inFile.files && inFile.files[0];
    if (!f) { T.notice(box, T.esc('Pilih gambar PNG/BMP (JPEG sudah mengubah bit, hasilnya tidak sahih).'), 'info'); return; }
    if (f.size > 40 * 1024 * 1024) { T.notice(box, T.esc('Batas 40 MB.'), 'error'); return; }
    btn.disabled = true;
    try {
      const { data, lebar, tinggi } = await ambilData(f);
      const R = [], G = [], B = [];
      for (let i = 0; i < data.length; i += 4) { R.push(data[i]); G.push(data[i + 1]); B.push(data[i + 2]); }
      const kanal = [
        ['R', chiSquare(R), rsAnalysis(R), rasioLsb(R)],
        ['G', chiSquare(G), rsAnalysis(G), rasioLsb(G)],
        ['B', chiSquare(B), rsAnalysis(B), rasioLsb(B)],
      ];
      const skorChi = kanal.reduce((n, k) => n + (k[1].rasio < 1.5 ? 1 : 0), 0);
      const skorRs = kanal.reduce((n, k) => n + (Math.abs(k[2].rasio) < 0.02 ? 1 : 0), 0);
      const skorLsb = kanal.reduce((n, k) => n + (Math.abs(k[3] - 0.5) < 0.01 ? 1 : 0), 0);
      const total = skorChi + skorRs + skorLsb;
      hasil = { lebar, tinggi, kanal, total };

      const putusan = total >= 6 ? 'Kuat — sangat mungkin ada pesan LSB'
        : total >= 4 ? 'Sedang — perlu diperiksa lebih dalam'
          : total >= 2 ? 'Lemah — bisa jadi artefak kompresi'
            : 'Tidak ada indikasi pesan LSB';

      T.show(box, '');
      box.appendChild(T.calcResult({
        big: total + '/9',
        label: putusan,
        rows: kanal.map((k) => [k[0], 'χ² ' + k[1].rasio.toFixed(2) + ' · RS ' + k[2].rasio.toFixed(3) + ' · LSB ' + k[3].toFixed(3)]),
        explain: 'Chi-square mendekati 1 berarti pasangan nilai sudah menyatu (ciri LSB berisi data). RS mendekati 0 berarti struktur kelompok piksel tidak lagi alami. LSB mendekati 0,5 berarti bit terakhir sudah seragam acak.',
        note: 'Gambar yang sudah pernah dikompresi ulang, di-resize, atau dibuat sintetis (render/IG) bisa memicu positif palsu. Uji ini bukan bukti mutlak — bukti terkuat tetap ekstraksi isi pesannya.',
      }));
      box.appendChild(T.el('<p class="hint" style="margin-top:10px;line-height:1.6">Ukuran: ' + lebar + '×' + tinggi + ' piksel. Untuk memastikan, coba tool Stego (LSB) — kalau ada header panjang yang valid, isinya akan keluar.</p>'));
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
    } finally {
      btn.disabled = false;
    }
  }

  root.appendChild(T.row(btn));
  root.appendChild(T.field('Gambar', inFile, 'PNG/BMP paling sahih. JPEG tidak disarankan.'));
  root.appendChild(box);
  void hasil;
}
