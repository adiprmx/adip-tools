import { h as T } from '../../core.js';

export const meta = {
  id: 'username-variasi',
  name: 'Variasi Username',
  cat: 'osint',
  icon: '🧩',
  desc: 'Buat kemungkinan nama pengguna dari nama orang, buat lacak akun yang sama.',
  keywords: 'username,variasi,osint,nama pengguna,permutasi,lacak akun,pencarian',
  since: '6.23.0',
};

const AKHIRAN = ['', '1', '12', '123', '01', '99', '07', '_', '.', 'official', 'real', 'id'];

export function render(root) {
  const inNama = T.input('text', 'misal: adip rmz');
  const inTahun = T.input('text', 'tahun atau angka favorit, misal 2001');
  const inKota = T.input('text', 'kota atau kata tambahan, misal jogja');
  const box = T.out();
  const btn = T.btn('Buat variasi', jalan, true);
  let hasil = [];

  function kandidat() {
    const nama = inNama.value.trim().toLowerCase().replace(/[^a-z0-9 ]/g, '');
    const bagian = nama.split(/\s+/).filter(Boolean);
    if (!bagian.length) return [];
    const tahun = inTahun.value.trim().replace(/\D/g, '');
    const kota = inKota.value.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    const set = new Set();
    const tambah = (s) => {
      const v = String(s).replace(/\s+/g, '').slice(0, 32);
      if (v.length >= 3) set.add(v);
    };

    if (bagian.length === 1) {
      const a = bagian[0];
      AKHIRAN.forEach((akh) => tambah(a + akh));
      ['_', '.'].forEach((s) => AKHIRAN.slice(0, 6).forEach((akh) => tambah(a + s + akh.replace(/[_.]/g, ''))));
      if (tahun) tambah(a + tahun);
      if (kota) tambah(a + kota), tambah(kota + a);
    } else {
      const depan = bagian[0];
      const belakang = bagian[bagian.length - 1];
      const inisial = bagian.slice(1).map((s) => s[0]).join('');
      [depan + belakang, depan + '.' + belakang, depan + '_' + belakang, depan + '-' + belakang,
        depan[0] + belakang, depan + inisial, inisial + belakang, depan + belakang[0]].forEach(tambah);
      [depan + belakang, depan + '.' + belakang, depan[0] + belakang].forEach((dasar) => {
        if (tahun) tambah(dasar + tahun);
        if (kota) tambah(dasar + kota);
        AKHIRAN.slice(1, 8).forEach((akh) => tambah(dasar + akh));
      });
    }
    if (tahun) tambah('the' + bagian[0] + tahun);
    return [...set].slice(0, 60);
  }

  function jalan() {
    hasil = kandidat();
    if (!hasil.length) {
      T.notice(box, T.esc('Isi minimal satu nama. Nama panjang dipisah spasi.'), 'info');
      return;
    }
    T.show(box, '');
    box.appendChild(T.el('<div style="font-size:12.5px;color:var(--mut);margin-bottom:8px">' + hasil.length + ' kemungkinan, paling masuk akal dulu:</div>'));
    const daftar = T.el('<div></div>');
    daftar.innerHTML = hasil.map((u) =>
      '<div style="display:flex;gap:8px;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid var(--line)">'
      + '<code style="font-size:13px">' + T.esc(u) + '</code>'
      + '<a class="btn" style="flex:none;font-size:12px" href="https://www.google.com/search?q=' + encodeURIComponent('"' + u + '"') + '" target="_blank" rel="noopener">Cari ↗</a></div>').join('');
    box.appendChild(daftar);
    box.appendChild(T.row(T.copyBtn(() => hasil.join('\n'), 'Salin semua')));
    box.appendChild(T.nextSteps([
      { id: 'username-laporan', icon: '🧾', name: 'Laporan Username', desc: 'Cek satu nama ke banyak platform' },
      { id: 'dork-builder', icon: '🎯', name: 'Dork Builder', desc: 'Rakit query pencarian' },
    ]));
  }

  root.appendChild(T.row(btn, T.btn('Bersihkan', () => {
    inNama.value = ''; inTahun.value = ''; inKota.value = ''; hasil = []; T.hide(box);
  })));
  root.appendChild(T.field('Nama', inNama, 'Nama asli atau nama panggilan. Spasi memisahkan bagian nama.'));
  root.appendChild(T.field('Tahun / angka', inTahun, 'Opsional. Sering dipakai orang di nama pengguna.'));
  root.appendChild(T.field('Kota / kata tambahan', inKota, 'Opsional, misal nama kota domisili.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Hasilnya tebakan, bukan bukti: dua orang bisa punya nama pengguna yang sama. Pakai buat mencari akun sendiri atau riset terbuka.</p>'));
}
