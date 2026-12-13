import { h as T } from '../../core.js';
import { csvSederhana, unduh } from '../../osint-net.js';

export const meta = {
  id: 'pii-scanner',
  name: 'PII Scanner',
  cat: 'redteam',
  icon: '🕵',
  desc: 'Temukan NIK, email, nomor HP, nomor kartu, dan NPWP di data sendiri lalu sensor.',
  keywords: 'pii,nik,email,nomor hp,kartu kredit,redaksi,dataset,audit,privasi',
  since: '6.23.0',
};

const POLA = [
  { nama: 'NIK', re: /\b\d{16}\b/g, cek: (s) => { const p = Number(s.slice(0, 2)); return p >= 11 && p <= 96; } },
  { nama: 'NPWP (15)', re: /\b\d{2}\.\d{3}\.\d{3}\.\d-\d{3}\.\d{3}\b/g },
  { nama: 'Email', re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  { nama: 'Nomor HP', re: /\b(?:\+62|62|0)8\d{7,11}\b/g },
  { nama: 'Kartu (16 digit)', re: /\b(?:\d[ -]?){15,18}\d\b/g, cek: luhn },
  { nama: 'NIB/akun bank', re: /\b\d{10,13}\b/g, longgar: true },
];

function luhn(s) {
  const d = String(s).replace(/\D/g, '');
  if (d.length < 13 || d.length > 19) return false;
  let jumlah = 0;
  for (let i = 0; i < d.length; i++) {
    let x = +d[d.length - 1 - i];
    if (i % 2) { x *= 2; if (x > 9) x -= 9; }
    jumlah += x;
  }
  return jumlah % 10 === 0;
}

function cari(teks) {
  const temuan = [];
  const terpakai = new Set();
  POLA.forEach((p) => {
    const re = new RegExp(p.re.source, 'g');
    let m;
    while ((m = re.exec(teks)) !== null) {
      const nilai = m[0];
      const awal = m.index;
      if (terpakai.has(awal)) continue;
      if (p.cek && !p.cek(nilai)) continue;
      if (p.longgar && /^\d{16}$/.test(nilai)) continue;
      terpakai.add(awal);
      temuan.push({ jenis: p.nama, nilai, awal, akhir: awal + nilai.length });
      if (temuan.length > 500) return;
    }
  });
  return temuan.sort((a, b) => a.awal - b.awal);
}

function sensor(teks, temuan) {
  let hasil = '';
  let pos = 0;
  temuan.forEach((t) => {
    hasil += teks.slice(pos, t.awal);
    const n = t.nilai.length;
    hasil += t.jenis === 'Email'
      ? t.nilai.slice(0, 2) + '***@' + (t.nilai.split('@')[1] || '')
      : t.nilai.slice(0, Math.min(4, n)) + '*'.repeat(Math.max(0, n - 8)) + t.nilai.slice(-4);
    pos = t.akhir;
  });
  return hasil + teks.slice(pos);
}

export function render(root) {
  const ta = T.ta(10, 'Tempel CSV/JSON/log/dataset yang mau diperiksa');
  const selectJenis = T.el('<div style="display:flex;flex-wrap:wrap;gap:10px;margin:6px 0"></div>');
  const pilih = {};
  POLA.forEach((p) => {
    pilih[p.nama] = true;
    const l = T.el('<label style="display:flex;gap:6px;align-items:center;font-size:12.5px"><input type="checkbox" checked> ' + p.nama + '</label>');
    l.querySelector('input').addEventListener('change', (e) => { pilih[p.nama] = e.target.checked; });
    selectJenis.appendChild(l);
  });
  const box = T.out();
  let hasil = null;
  let asli = '';

  function jalan() {
    asli = ta.value;
    if (!asli.trim()) { T.notice(box, T.esc('Belum ada data yang ditempel.'), 'info'); return; }
    const semua = cari(asli);
    hasil = semua.filter((t) => pilih[t.jenis]);
    const hitung = {};
    hasil.forEach((t) => { hitung[t.jenis] = (hitung[t.jenis] || 0) + 1; });
    T.show(box, '');
    box.appendChild(T.calcResult({
      big: String(hasil.length),
      label: 'Data pribadi ditemukan di ' + asli.split('\n').length + ' baris',
      rows: Object.keys(hitung).length ? Object.entries(hitung).map(([k, v]) => [k, String(v)]) : [['Tidak ada', '0']],
      explain: hasil.length ? 'Yang terdeteksi bisa langsung jadi bahan doxxing kalau file ini ikut terunggah ke repo publik.' : 'Tidak ada pola PII yang dikenali di data ini.',
      note: 'NIK divalidasi kode provinsi (11-96) supaya nomor acak 16 digit tidak dianggap temuan. Kartu divalidasi Luhn. Email/HP murni pola.',
    }));
    if (hasil.length) {
      const pre = T.el('<pre class="pre" style="white-space:pre-wrap;word-break:break-all;font-size:12px;margin-top:10px;max-height:260px;overflow:auto">'
        + T.esc(sensor(asli, hasil).slice(0, 4000)) + '</pre>');
      box.appendChild(T.el('<div style="font-weight:700;font-size:13px;margin-top:10px">Versi tersensor (aman dibagikan)</div>'));
      box.appendChild(pre);
      box.appendChild(T.row(
        T.copyBtn(() => sensor(asli, hasil), 'Salin versi sensor'),
        T.zipBtn ? T.btn('Unduh CSV temuan', () => unduh(csvSederhana(['jenis', 'nilai', 'posisi'], hasil.map((t) => [t.jenis, t.nilai, String(t.awal)])), 'pii-temuan.csv')) : '',
      ));
    }
  }

  root.appendChild(T.btn('Pindai', jalan, true));
  root.appendChild(T.field('Data', ta, 'Nol data keluar dari HP: semua regex jalan lokal.'));
  root.appendChild(T.el('<div class="hint" style="margin-top:6px">Jenis yang dicari:</div>'));
  root.appendChild(selectJenis);
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Ini penyaring pola, bukan jaminan lengkap. PII yang formatnya tidak lazim (mis. NIK dipisah spasi) bisa lolos — tetap periksa manual sebelum commit.</p>'));
  T.onLeave(() => { ta.value = ''; });
}
