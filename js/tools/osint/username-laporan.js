import { h as T } from '../../core.js';
import { cekUsernameMatriks, PLATFORM_USERNAME, csvSederhana, unduh, laporanMarkdown } from '../../osint-net.js';

export const meta = {
  id: 'username-laporan',
  name: 'Laporan Username',
  cat: 'osint',
  icon: '🧾',
  desc: 'Cek satu nama pengguna di banyak platform sekaligus, lalu simpan jadi laporan.',
  keywords: 'username,osint,laporan,cari akun,mata-mata,rekam jejak,export,csv,json',
  since: '6.23.0',
  online: true,
};

const KUNCI = 'osint.username.terakhir';
const BATAS_BERSAMAAN = 4;

export function render(root) {
  const inp = T.input('text', 'nama pengguna, tanpa @');
  const status = T.el('<div class="hint" style="margin:6px 0 0" aria-live="polite"></div>');
  const box = T.out();
  let jalan = null;
  let hasilTerakhir = null;
  let usernameTerakhir = '';

  const btnJalan = T.btn('Jalankan', () => mulai(), true);
  const btnStop = T.btn('Berhenti', () => { if (jalan) jalan.abort(); }, false, true);
  const btnExport = T.btn('Ekspor', () => ekspor(), false, true);

  function simpan() {
    try {
      localStorage.setItem(KUNCI, JSON.stringify({ username: usernameTerakhir, waktu: Date.now(), hasil: hasilTerakhir }));
      return true;
    } catch (e) {
      return false;
    }
  }

  function pulihkan() {
    try {
      const d = JSON.parse(localStorage.getItem(KUNCI) || 'null');
      if (!d || !d.username || !Array.isArray(d.hasil)) return false;
      usernameTerakhir = d.username;
      hasilTerakhir = d.hasil;
      inp.value = d.username;
      status.textContent = 'Hasil terakhir dipulihkan otomatis dari perangkat (' + new Date(d.waktu).toLocaleString('id-ID') + ').';
      renderHasil();
      btnExport.disabled = false;
      return true;
    } catch (e) {
      return false;
    }
  }

  function labelStatus(s) {
    const warna = s === 'ada' ? 'var(--ok)' : s === 'tidak ada' ? 'var(--mut)' : 'var(--warn)';
    return '<b style="color:' + warna + '">' + T.esc(s) + '</b>';
  }

  function renderHasil() {
    if (!hasilTerakhir) return;
    T.show(box, '');
    const ada = hasilTerakhir.filter((r) => r.status === 'ada').length;
    const tidak = hasilTerakhir.filter((r) => r.status === 'tidak ada').length;
    const ragu = hasilTerakhir.filter((r) => r.status === 'tidak pasti').length;
    box.appendChild(T.calcResult({
      big: ada + '/' + hasilTerakhir.length,
      label: 'Platform yang mengonfirmasi nama pengguna ini dipakai',
      rows: [
        ['Ada', ada + ' platform'],
        ['Tidak ada', tidak + ' platform'],
        ['Tidak pasti', ragu + ' platform (diblokir CORS, limit, atau lambat)'],
      ],
      explain: 'Yang "tidak pasti" bukan berarti tidak ada — artinya server platform itu tidak menjawab dengan cara yang bisa dipercaya dari browser. Jangan disimpulkan sebagai kosong.',
      note: 'Cek ini hanya memakai API publik tanpa login. GitHub tanpa token dibatasi 60 permintaan per jam per IP.',
    }));
    const tabel = T.el('<div style="margin-top:12px"></div>');
    tabel.innerHTML = hasilTerakhir.map((r) =>
      '<div style="display:flex;gap:10px;justify-content:space-between;align-items:baseline;padding:7px 0;border-bottom:1px solid var(--line)">'
      + '<span style="font-size:13.5px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + T.esc(r.platform) + '</span>'
      + '<span style="font-size:12px;text-align:right;flex:none">' + labelStatus(r.status)
      + '<span class="hint" style="display:block">' + T.esc(r.keterangan || '') + '</span></span></div>').join('');
    box.appendChild(tabel);
  }

  async function mulai() {
    const u = inp.value.trim().replace(/^@/, '');
    if (!/^[A-Za-z0-9._-]{2,32}$/.test(u)) {
      T.notice(box, T.esc('Nama pengguna 2-32 karakter, hanya huruf, angka, titik, garis bawah, atau strip.'), 'error');
      return;
    }
    jalan = new AbortController();
    btnJalan.disabled = true;
    btnStop.disabled = false;
    btnExport.disabled = true;
    status.textContent = 'Menjalankan…';
    T.hide(box);
    try {
      hasilTerakhir = await cekUsernameMatriks(u, {
        sinyal: jalan.signal,
        batasBersamaan: BATAS_BERSAMAAN,
        onProgress: (n, total) => { status.textContent = 'Cek ' + n + '/' + total + '…'; },
      });
      usernameTerakhir = u;
      const tersimpan = simpan();
      status.textContent = 'Selesai. ' + (tersimpan ? 'Hasil disimpan otomatis di perangkat.' : 'Hasil TIDAK bisa disimpan (penyimpanan perangkat penuh).');
      renderHasil();
      btnExport.disabled = false;
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
      status.textContent = '';
    } finally {
      jalan = null;
      btnJalan.disabled = false;
      btnStop.disabled = true;
    }
  }

  function ekspor() {
    if (!hasilTerakhir) return;
    const header = ['platform', 'status', 'keterangan'];
    const baris = hasilTerakhir.map((r) => [r.platform, r.status, r.keterangan || '']);
    const nama = 'osint-username-' + usernameTerakhir;
    unduh(csvSederhana(header, baris), nama + '.csv', 'text/csv');
    unduh(JSON.stringify({ username: usernameTerakhir, waktu: new Date().toISOString(), hasil: hasilTerakhir }, null, 2), nama + '.json', 'application/json');
    unduh(laporanMarkdown('Laporan username: ' + usernameTerakhir, [
      { judul: 'Ringkasan', tabel: [['Platform', 'Status', 'Keterangan'], ...baris] },
      { judul: 'Catatan', baris: ['Status "tidak pasti" bukan berarti akun tidak ada.', 'Sumber: API publik platform, tanpa login.'] },
    ]), nama + '.md', 'text/markdown');
    status.textContent = 'Tiga berkas diunduh: CSV, JSON, dan MD.';
  }

  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') mulai(); });
  root.appendChild(T.row(btnJalan, btnStop, btnExport));
  root.appendChild(status);
  root.appendChild(T.field('Nama pengguna', inp, 'Dipakai apa adanya ke API resmi tiap platform, tidak ke halaman profil.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Platform: '
    + T.esc(PLATFORM_USERNAME.map((p) => p.nama).join(', '))
    + '. Nama pengguna tidak dikirim ke server tool ini dan tidak masuk analytics; yang tersimpan di perangkat cuma hasil cek terakhir supaya tidak perlu mengulang.</p>'));

  if (!pulihkan()) {
    T.notice(box, T.esc('Masukkan satu nama pengguna, lalu Jalankan. Hasil terakhir akan dipulihkan otomatis saat tool dibuka lagi.'), 'info');
  }

  T.onLeave(() => {
    if (jalan) jalan.abort();
    inp.value = '';
  });
}
