import { h as T } from '../../core.js';
import { ambil, setRelay, relaySekarang, kolam, csvSederhana, unduh, laporanMarkdown } from '../../osint-net.js';
import { SITUS, VERIFIKASI_TERAKHIR } from '../../osint-situs.js';

export const meta = {
  id: 'jejak-akun',
  name: 'Jejak Akun',
  cat: 'osint',
  icon: '🕵️',
  desc: 'Lacak satu nama pengguna di 40 situs dengan aturan terverifikasi dan tingkat keyakinan.',
  keywords: 'jejak,akun,username,sherlock,osint,lacak,profil,keyakinan,bukti',
  since: '6.23.0',
  online: true,
};

const RELAY_KEY = 'osint.relay';
const HASIL_KEY = 'osint.jejak.terakhir';
const BATAS = 4;

/* Satu situs diperiksa sesuai aturan di dataset. Hasil dikembalikan
   dengan tingkat keyakinan, bukan biner ada/tidak:
     ada        → server memberi jawaban yang cocok aturan
     tidak ada  → server menjawab tegas "tidak ada"
     manual     → halaman membalas 200 untuk nama apa pun; tidak bisa dipastikan
     perlu relay→ situs menolak CORS dan relay belum diisi
     ragu       → error lain (403, 429, timeout, captcha) */
async function periksaSitus(situs, username) {
  if (situs.mode === 'manual') {
    return { id: situs.id, nama: situs.nama, ikon: situs.ikon, status: 'manual', keterangan: 'cek sendiri' };
  }
  const r = await ambil(situs.url(username), { json: situs.mode === 'json' });
  if (r.status === 0) {
    const perluRelay = /relay belum diisi/.test(r.pesan || '');
    return {
      id: situs.id, nama: situs.nama, ikon: situs.ikon,
      status: perluRelay ? 'perlu relay' : 'ragu',
      keterangan: perluRelay ? 'situs menolak CORS' : (r.pesan || 'tidak terjawab'),
    };
  }
  if (situs.mode === 'status') {
    if ((situs.kodeAda || [200]).includes(r.status)) return { id: situs.id, nama: situs.nama, ikon: situs.ikon, status: 'ada', keterangan: 'HTTP ' + r.status };
    if (r.status === 404) return { id: situs.id, nama: situs.nama, ikon: situs.ikon, status: 'tidak ada', keterangan: 'HTTP 404' };
    return { id: situs.id, nama: situs.nama, ikon: situs.ikon, status: 'ragu', keterangan: 'HTTP ' + r.status };
  }
  if (situs.mode === 'marker') {
    // Halaman ada/tidak dibedakan dari penanda yang hanya muncul di profil
    // nyata. Penanda hilang saat situs ganti template — validator yang
    // menangkapnya, bukan tebakan.
    if (r.status === 403 || r.status === 429) return { id: situs.id, nama: situs.nama, ikon: situs.ikon, status: 'ragu', keterangan: 'HTTP ' + r.status };
    const teks = String(r.teks || '');
    if (!teks) return { id: situs.id, nama: situs.nama, ikon: situs.ikon, status: 'ragu', keterangan: 'jawaban kosong' };
    const ada = teks.includes(situs.penanda);
    return { id: situs.id, nama: situs.nama, ikon: situs.ikon, status: ada ? 'ada' : 'tidak ada', keterangan: ada ? 'penanda profil ditemukan' : 'penanda profil tidak ada' };
  }
  if (situs.mode === 'json') {
    // 400/404 pada API JSON berarti "tidak ada" (handle tidak terdaftar),
    // bukan kegagalan jaringan. 403/429 tetap ragu.
    if (r.status === 400 || r.status === 404) return { id: situs.id, nama: situs.nama, ikon: situs.ikon, status: 'tidak ada', keterangan: 'HTTP ' + r.status };
    if (!r.ok && r.status !== 200) return { id: situs.id, nama: situs.nama, ikon: situs.ikon, status: 'ragu', keterangan: 'HTTP ' + r.status };
    const cocok = situs.uji(r.data);
    return {
      id: situs.id, nama: situs.nama, ikon: situs.ikon,
      status: cocok ? 'ada' : 'tidak ada',
      keterangan: cocok ? 'data profil cocok' : 'jawaban kosong',
    };
  }
  return { id: situs.id, nama: situs.nama, ikon: situs.ikon, status: 'ragu', keterangan: 'mode tidak dikenal' };
}

export function render(root) {
  const inUser = T.input('text', 'nama pengguna, tanpa @');
  const inRelay = T.input('url', 'https://osint-relay.nama.workers.dev (opsional)');
  const status = T.el('<div class="hint" style="margin:6px 0 0" aria-live="polite"></div>');
  const box = T.out();
  const btnJalan = T.btn('Lacak', () => mulai(), true);
  const btnExport = T.btn('Ekspor', () => ekspor(), false, true);
  let jalan = null;
  let hasil = null;
  let userTerakhir = '';

  function simpanRelay() {
    const v = inRelay.value.trim();
    setRelay(v || null);
    try { localStorage.setItem(RELAY_KEY, v || ''); } catch (e) { /* penyimpanan penuh: relay tetap aktif di sesi ini */ }
    status.textContent = v ? 'Relay dipakai: situs yang menolak CORS dibaca lewat Worker kamu.' : 'Relay kosong: hanya API yang membuka CORS yang bisa diperiksa.';
  }

  function muatRelay() {
    let v = '';
    try { v = localStorage.getItem(RELAY_KEY) || ''; } catch (e) { v = ''; }
    inRelay.value = v;
    setRelay(v || null);
  }

  function bandingkan(sebelum, sekarang) {
    if (!sebelum || !Array.isArray(sebelum.hasil)) return null;
    const lama = new Map(sebelum.hasil.map((r) => [r.id, r.status]));
    const baru = sekarang.filter((r) => r.status === 'ada' && lama.get(r.id) !== 'ada').map((r) => r.nama);
    const hilang = sekarang.filter((r) => lama.get(r.id) === 'ada' && r.status !== 'ada').map((r) => r.nama);
    return { waktu: sebelum.waktu, baru, hilang };
  }

  function render() {
    if (!hasil) return;
    T.show(box, '');
    const hitung = (s) => hasil.filter((r) => r.status === s).length;
    box.appendChild(T.calcResult({
      big: hitung('ada') + '/' + hasil.filter((r) => r.status !== 'manual').length,
      label: 'Situs yang memastikan nama pengguna ini dipakai',
      rows: [
        ['Ada', hitung('ada') + ' situs'],
        ['Tidak ada', hitung('tidak ada') + ' situs'],
        ['Perlu relay', hitung('perlu relay') + ' situs'],
        ['Ragu (403/429/timeout)', hitung('ragu') + ' situs'],
        ['Manual', hitung('manual') + ' situs (halaman membalas 200 untuk semua nama)'],
      ],
      explain: 'Angka pembagi tidak memasukkan situs manual, karena situs itu tidak memberi jawaban yang bisa dipercaya dari browser.',
      note: 'Aturan tiap situs terverifikasi ' + VERIFIKASI_TERAKHIR + ' dengan dua nama uji (satu ada, satu tidak ada). Situs yang aturannya tidak lulus uji tidak dimasukkan ke daftar.',
    }));

    const diff = bandingkan(JSON.parse(localStorage.getItem(HASIL_KEY) || 'null'), hasil);
    if (diff) {
      const teks = [];
      if (diff.baru.length) teks.push('Baru muncul: ' + diff.baru.join(', '));
      if (diff.hilang.length) teks.push('Hilang sejak cek terakhir: ' + diff.hilang.join(', '));
      T.notice && teks.length && box.appendChild(T.el('<p style="font-size:13px;line-height:1.6;margin:8px 0 0">'
        + T.esc('Dibanding cek sebelumnya: ' + (teks.join('. ') || 'tidak ada perubahan status "ada".')) + '</p>'));
    }

    const daftar = T.el('<div style="margin-top:12px"></div>');
    daftar.innerHTML = hasil.map((r) => {
      const warna = r.status === 'ada' ? 'var(--ok)' : r.status === 'tidak ada' ? 'var(--mut)' : 'var(--warn)';
      return '<div style="display:flex;gap:10px;justify-content:space-between;align-items:baseline;padding:7px 0;border-bottom:1px solid var(--line)">'
        + '<span style="font-size:13.5px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + T.esc(r.ikon + ' ' + r.nama) + '</span>'
        + '<span style="font-size:12px;text-align:right;flex:none"><b style="color:' + warna + '">' + T.esc(r.status) + '</b>'
        + '<span class="hint" style="display:block">' + T.esc(r.keterangan || '') + '</span></span></div>';
    }).join('');
    box.appendChild(daftar);
  }

  async function mulai() {
    const u = inUser.value.trim().replace(/^@/, '');
    if (!/^[A-Za-z0-9._-]{2,32}$/.test(u)) {
      T.notice(box, T.esc('Nama pengguna 2-32 karakter: huruf, angka, titik, garis bawah, strip.'), 'error');
      return;
    }
    jalan = new AbortController();
    btnJalan.disabled = true;
    btnExport.disabled = true;
    T.hide(box);
    try {
      hasil = await kolam(SITUS, BATAS, (s) => periksaSitus(s, u), (n, total) => {
        status.textContent = 'Memeriksa ' + n + '/' + total + ' situs…';
      });
      userTerakhir = u;
      try {
        localStorage.setItem(HASIL_KEY, JSON.stringify({ username: u, waktu: Date.now(), hasil }));
        status.textContent = 'Selesai. Hasil disimpan untuk pembanding di cek berikutnya.';
      } catch (e) {
        status.textContent = 'Selesai, tapi hasil gagal disimpan (penyimpanan perangkat penuh).';
      }
      render();
      btnExport.disabled = false;
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
      status.textContent = '';
    } finally {
      jalan = null;
      btnJalan.disabled = false;
    }
  }

  function ekspor() {
    if (!hasil) return;
    const baris = hasil.map((r) => [r.nama, r.status, r.keterangan || '']);
    const nama = 'jejak-akun-' + (userTerakhir || 'hasil');
    unduh(csvSederhana(['situs', 'status', 'keterangan'], baris), nama + '.csv', 'text/csv');
    unduh(JSON.stringify({ username: userTerakhir, waktu: new Date().toISOString(), aturan: VERIFIKASI_TERAKHIR, hasil }, null, 2), nama + '.json', 'application/json');
    unduh(laporanMarkdown('Jejak akun: ' + userTerakhir, [
      { judul: 'Hasil', tabel: [['Situs', 'Status', 'Keterangan'], ...baris] },
      { judul: 'Cara baca', baris: [
        'ada = server memberi jawaban yang cocok dengan aturan situs.',
        'tidak ada = server menjawab tegas tidak ada.',
        'ragu = 403/429/timeout; bukan berarti akun tidak ada.',
        'manual = halaman membalas 200 untuk nama apa pun, jadi harus dilihat sendiri.',
        'Aturan situs diverifikasi ' + VERIFIKASI_TERAKHIR + '.',
      ] },
    ]), nama + '.md', 'text/markdown');
    status.textContent = 'CSV, JSON, dan MD diunduh.';
  }

  muatRelay();
  inRelay.addEventListener('change', simpanRelay);
  inUser.addEventListener('keydown', (e) => { if (e.key === 'Enter') mulai(); });
  root.appendChild(T.row(btnJalan, btnExport));
  root.appendChild(status);
  root.appendChild(T.field('Nama pengguna', inUser, 'Dikirim ke situs sesuai aturan di dataset, bukan ke server tool ini.'));
  root.appendChild(T.field('Relay sendiri (opsional)', inRelay, 'Alamat Cloudflare Worker milikmu. Tanpanya, situs yang menolak CORS tampil sebagai "perlu relay".'));
  root.appendChild(box);
  root.appendChild(T.el('<details style="margin-top:14px"><summary style="cursor:pointer;font-size:13.5px;font-weight:650">Aturan per situs</summary>'
    + SITUS.map((s) => '<div style="display:flex;gap:8px;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--line);font-size:12.5px">'
      + '<span>' + T.esc(s.ikon + ' ' + s.nama) + '</span>'
      + '<span class="hint" style="text-align:right">' + T.esc(s.mode + (s.relay ? ' · perlu relay' : '') + (s.terverifikasi ? ' · uji ' + s.terverifikasi : ' · belum diuji')) + '</span></div>').join('')
    + '</details>'));
  root.appendChild(T.el('<p class="hint" style="margin-top:12px;line-height:1.6">Dataset dibuka di repo: js/osint-situs.js. Setiap entri mencatat kapan diuji dan nama uji yang dipakai. Skrip scripts/cek-situs-osint.mjs menguji ulang seluruh aturan, jadi aturan yang sudah lapuk bisa dibuang, bukan dibiarkan menipu.</p>'));

  T.onLeave(() => {
    if (jalan) jalan.abort();
    inUser.value = '';
  });
}
