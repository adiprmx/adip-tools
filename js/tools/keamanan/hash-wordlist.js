import { h as T } from '../../core.js';
import { unduh } from '../../osint-net.js';

export const meta = {
  id: 'hash-wordlist',
  name: 'Hash & Wordlist',
  cat: 'keamanan',
  icon: '#️⃣',
  desc: 'Kenali jenis hash, kelola aturan mangling, dan hitung ruang mask seperti hashcat.',
  keywords: 'hash,wordlist,mangling,rules,mask,hashcat,crack,bcrypt,sha256,redteam',
  since: '6.23.0',
};

const POLA = [
  { nama: 'MD5', re: /^[a-f0-9]{32}$/i, catatan: '32 hex. Paling sering, dan paling cepat dibobol.' },
  { nama: 'NTLM', re: /^[a-f0-9]{32}$/i, catatan: 'Bentuknya sama dengan MD5 — beda hanya di asal perhitungan.' },
  { nama: 'SHA-1', re: /^[a-f0-9]{40}$/i, catatan: '40 hex. Sudah dianggap lemah untuk tanda tangan.' },
  { nama: 'SHA-224', re: /^[a-f0-9]{56}$/i, catatan: '56 hex.' },
  { nama: 'SHA-256', re: /^[a-f0-9]{64}$/i, catatan: '64 hex.' },
  { nama: 'SHA-384', re: /^[a-f0-9]{96}$/i, catatan: '96 hex.' },
  { nama: 'SHA-512', re: /^[a-f0-9]{128}$/i, catatan: '128 hex.' },
  { nama: 'bcrypt', re: /^\$2[abxy]?\$\d\d\$[./A-Za-z0-9]{53}$/, catatan: 'Cost di tengah ($10$ = 2^10 putaran).' },
  { nama: 'Argon2', re: /^\$argon2(id|i|d)\$/, catatan: 'Parameter memori/putaran ada di string.' },
  { nama: 'sha512crypt', re: /^\$6\$/, catatan: 'Format /etc/shadow Linux.' },
  { nama: 'sha256crypt', re: /^\$5\$/, catatan: 'Format /etc/shadow Linux.' },
  { nama: 'MD5-crypt', re: /^\$1\$/, catatan: 'Format lama Linux.' },
  { nama: 'Kerberos 5', re: /^\$krb5/, catatan: 'Hash dari tiket Kerberos.' },
  { nama: 'MySQL4.1+', re: /^\*[A-F0-9]{40}$/i, catatan: 'Bintang di depan, SHA-1 ganda.' },
];

const LEET = { a: '4', e: '3', i: '1', o: '0', s: '5', t: '7', g: '9', b: '8' };

function mangle(kata, opsi) {
  const keluar = new Set([kata]);
  const dasar = [kata, kata.toLowerCase(), kata.toUpperCase(), kata[0].toUpperCase() + kata.slice(1).toLowerCase()];
  dasar.forEach((d) => keluar.add(d));
  if (opsi.leetspeak) {
    const l = [...kata.toLowerCase()].map((c) => LEET[c] || c).join('');
    keluar.add(l); keluar.add(l[0].toUpperCase() + l.slice(1));
  }
  if (opsi.angka) {
    for (let i = 0; i <= 9; i++) keluar.add(kata + i);
    for (let i = 0; i <= 99; i++) keluar.add(kata + String(i).padStart(2, '0'));
  }
  if (opsi.tahun) {
    for (let y = 1980; y <= 2026; y++) { keluar.add(kata + y); keluar.add(kata + String(y).slice(2)); }
  }
  if (opsi.simbol) {
    ['!', '@', '#', '$', '.', '_', '-'].forEach((s) => { keluar.add(kata + s); keluar.add(kata + s + '1'); });
  }
  if (opsi.balik) keluar.add([...kata].reverse().join(''));
  if (opsi.ganda) keluar.add(kata + kata);
  return [...keluar].filter((s) => s.length >= 3).slice(0, 5000);
}

const CHARSET = { '?l': 26, '?u': 26, '?d': 10, '?s': 33, '?a': 95, '?b': 256 };

export function render(root) {
  const inHash = T.input('text', 'tempel hash');
  const taKata = T.ta(4, 'kata dasar, satu per baris');
  const cek = {
    leetspeak: true, angka: true, tahun: true, simbol: true, balik: true, ganda: false,
  };
  const wadahOpsi = T.el('<div style="display:flex;flex-wrap:wrap;gap:10px;margin:6px 0"></div>');
  Object.keys(cek).forEach((k) => {
    const l = T.el('<label style="display:flex;gap:6px;align-items:center;font-size:12.5px"><input type="checkbox"' + (cek[k] ? ' checked' : '') + '> ' + k + '</label>');
    l.querySelector('input').addEventListener('change', (e) => { cek[k] = e.target.checked; });
    wadahOpsi.appendChild(l);
  });
  const inMask = T.input('text', '?u?l?l?l?d?d');
  const box = T.out();
  let daftar = null;

  function kenali() {
    const h = inHash.value.trim();
    if (!h) { T.notice(box, T.esc('Tempel hash dulu.'), 'info'); return; }
    const cocok = POLA.filter((p) => p.re.test(h));
    T.show(box, '');
    if (!cocok.length) {
      box.appendChild(T.el('<p class="hint" style="line-height:1.6">Tidak ada pola yang cocok. Panjang ' + h.length + ' karakter, tidak dikenali sebagai format hash umum.</p>'));
      return;
    }
    box.appendChild(T.calcResult({
      big: cocok[0].nama,
      label: 'Jenis hash paling mungkin',
      rows: cocok.map((p) => [p.nama, p.catatan]),
      explain: 'Panjang dan bentuk menentukan tebakan. Dua format bisa berbagi bentuk yang sama (MD5 dan NTLM), jadi nama di atas adalah kemungkinan, bukan kepastian.',
      note: 'Tool ini tidak memecahkan hash. Kalau hash ini dari sistem milikmu sendiri, pakai hashcat/john di mesinmu dengan wordlist yang kamu susun di sini.',
    }));
  }

  function buat() {
    const kata = taKata.value.split(/\n+/).map((s) => s.trim()).filter(Boolean);
    if (!kata.length) { T.notice(box, T.esc('Isi minimal satu kata dasar.'), 'info'); return; }
    daftar = [...new Set(kata.flatMap((k) => mangle(k, cek)))];
    T.show(box, '');
    box.appendChild(T.calcResult({
      big: daftar.length + ' kandidat',
      label: 'Wordlist hasil mangling',
      rows: [
        ['Kata dasar', String(kata.length)],
        ['Aturan aktif', Object.keys(cek).filter((k) => cek[k]).join(', ') || '-'],
        ['Contoh pertama', daftar.slice(0, 3).join(', ')],
      ],
      explain: 'Setiap kata diturunkan dengan aturan yang dicentang: huruf besar-kecil, leet, angka 0-99, tahun 1980-2026, simbol, balik, ganda.',
      note: 'Batas 5.000 kandidat per kata supaya HP tidak macet. Wordlist besar tetap lebih baik dibuat di komputer.',
    }));
    box.appendChild(T.row(T.copyBtn(() => daftar.join('\n'), 'Salin semua'), T.btn('Unduh .txt', () => unduh(daftar.join('\n') + '\n', 'wordlist.txt'))));
    const pre = T.el('<pre class="pre" style="white-space:pre-wrap;font-size:12px;margin-top:10px;max-height:260px;overflow:auto">' + T.esc(daftar.slice(0, 60).join('\n')) + (daftar.length > 60 ? '\n…' : '') + '</pre>');
    box.appendChild(pre);
  }

  function mask() {
    const pola = inMask.value.trim();
    if (!pola) { T.notice(box, T.esc('Isi pola mask dulu, mis. ?u?l?l?l?d?d'), 'info'); return; }
    let total = 1;
    let sisa = pola;
    const bagian = [];
    for (const m of pola.matchAll(/\?[ludsab]|\?./g)) {
      const t = m[0];
      if (CHARSET[t]) { total *= CHARSET[t]; bagian.push(t + ' (' + CHARSET[t] + ')'); }
      else if (t === '?h') { total *= 16; bagian.push('?h (16)'); }
      else bagian.push(t + ' (literal)');
    }
    sisa = sisa.replace(/\?[ludsabh]/g, '');
    const detik = total / 1e9; // asumsi 1 miliar tebakan/detik (GPU cepat)
    T.show(box, '');
    box.appendChild(T.calcResult({
      big: total.toLocaleString('id-ID'),
      label: 'Kombinasi dari mask ' + pola,
      rows: [
        ['Bagian', bagian.join(' · ')],
        ['Literal', sisa.split('').filter((c) => c.trim()).length + ' karakter tetap'],
        ['Perkiraan waktu @1 M/detik', detik < 60 ? Math.round(detik) + ' detik' : detik < 3600 ? Math.round(detik / 60) + ' menit' : detik < 86400 ? Math.round(detik / 3600) + ' jam' : Math.round(detik / 86400) + ' hari'],
      ],
      explain: 'Mask ?u huruf besar, ?l kecil, ?d angka, ?s simbol, ?a semua ASCII, ?b byte. Angka waktu memakai asumsi 1 miliar tebakan per detik — kartu grafis kelas menengah.',
      note: 'Waktu itu perkiraan kasar, bukan janji. Hash lambat (bcrypt/argon2) bisa 10.000× lebih lama.',
    }));
    box.appendChild(T.row(T.copyBtn(() => 'hashcat -a 3 hash.txt ' + pola, 'Salin perintah hashcat')));
  }

  root.appendChild(T.row(T.btn('Kenali hash', kenali, true)));
  root.appendChild(T.field('Hash', inHash, 'Tempel satu hash. Bukan untuk dipecahkan di sini.'));
  root.appendChild(T.el('<div class="divider" style="margin:16px 0"></div>'));
  root.appendChild(T.btn('Buat wordlist', buat, true));
  root.appendChild(T.field('Kata dasar', taKata, 'Nama, tanggal, kata favorit — satu per baris.'));
  root.appendChild(wadahOpsi);
  root.appendChild(T.el('<div class="divider" style="margin:16px 0"></div>'));
  root.appendChild(T.btn('Hitung mask', mask, true));
  root.appendChild(T.field('Pola mask', inMask, 'contoh ?u?l?l?l?d?d = Huruf besar + 3 huruf kecil + 2 angka.'));
  root.appendChild(box);
}
