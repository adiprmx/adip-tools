import { h as T } from '../../core.js';
import { cekUsernameMatriks, dnsQuery, rdap, arsipWayback, uraiNik, uraiNomor, tanggal, laporanMarkdown, unduh } from '../../osint-net.js';

export const meta = {
  id: 'osint-hub',
  name: 'OSINT Hub',
  cat: 'osint',
  icon: '🛰️',
  desc: 'Satu target masuk, semua modul jalan berurutan, hasil tersimpan otomatis.',
  keywords: 'osint,hub,otomatis,automasi,sinkron,rekam jejak,laporan,semua modul',
  since: '6.23.0',
  online: true,
};

const KUNCI = 'osint.hub.terakhir';

/* Modul dipilih otomatis dari bentuk target — pengguna tidak perlu tahu
   modul mana yang relevan. Yang tidak relevan tidak dijalankan. */
function jenisTarget(t) {
  const s = String(t).trim();
  if (/^\d{16}$/.test(s.replace(/\D/g, '')) && s.replace(/\D/g, '').length === 16) return 'nik';
  if (/^(\+?62|0)8\d{7,11}$/.test(s.replace(/[\s-]/g, ''))) return 'nomor';
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) return 'email';
  if (/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(s) && !s.includes(' ')) return 'domain';
  if (/^[A-Za-z0-9._-]{2,32}$/.test(s)) return 'username';
  return null;
}

export function render(root) {
  const inTarget = T.ta(4, 'Satu target per baris: username, email, domain, NIK 16 angka, atau nomor HP');
  const cekDomain = T.el('<label style="display:flex;gap:8px;align-items:center;font-size:13.5px;margin:6px 0"><input type="checkbox" checked> jalankan modul berat (DNS + RDAP + arsip + matriks username)</label>');
  const status = T.el('<div class="hint" style="margin:6px 0 0;white-space:pre-line" aria-live="polite"></div>');
  const box = T.out();
  const btnJalan = T.btn('Jalankan semua', () => mulai(), true);
  const btnExport = T.btn('Ekspor laporan', () => ekspor(), false, true);
  let laporan = null;

  function simpan() {
    try {
      localStorage.setItem(KUNCI, JSON.stringify({ waktu: Date.now(), laporan }));
      return true;
    } catch (e) {
      return false;
    }
  }

  function pulihkan() {
    try {
      const d = JSON.parse(localStorage.getItem(KUNCI) || 'null');
      if (!d || !Array.isArray(d.laporan) || !d.laporan.length) return false;
      laporan = d.laporan;
      status.textContent = 'Laporan terakhir dipulihkan otomatis (' + new Date(d.waktu).toLocaleString('id-ID') + ').';
      renderLaporan();
      btnExport.disabled = false;
      return true;
    } catch (e) {
      return false;
    }
  }

  function renderLaporan() {
    T.show(box, '');
    laporan.forEach((t) => {
      const kartu = T.el('<div style="border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-bottom:10px"></div>');
      kartu.innerHTML = '<div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline">'
        + '<b style="font-size:14px;word-break:break-all">' + T.esc(t.target) + '</b>'
        + '<span class="hint" style="flex:none">' + T.esc(t.jenis || 'tidak dikenal') + '</span></div>'
        + (t.baris && t.baris.length
          ? '<div style="margin-top:6px">' + t.baris.map((r) =>
            '<div style="display:flex;gap:8px;justify-content:space-between;padding:4px 0;border-bottom:1px solid var(--line);font-size:12.5px">'
            + '<span style="color:var(--mut);flex:none">' + T.esc(r[0]) + '</span><span style="text-align:right;word-break:break-word">' + T.esc(r[1]) + '</span></div>').join('') + '</div>'
          : '')
        + (t.catatan ? '<div class="hint" style="margin-top:6px;line-height:1.5">' + T.esc(t.catatan) + '</div>' : '');
      box.appendChild(kartu);
    });
  }

  async function jalankanSatu(target, berat) {
    const jenis = jenisTarget(target);
    const baris = [];
    let catatan = '';

    if (jenis === 'nik') {
      const h = uraiNik(target);
      if (!h.ok) { catatan = h.pesan; }
      else {
        baris.push(['Provinsi', h.provinsi]);
        baris.push(['Lahir', h.tanggalLahir]);
        baris.push(['Jenis kelamin', h.perempuan ? 'Perempuan' : 'Laki-laki']);
        baris.push(['Umur', h.umur + ' tahun']);
        baris.push(['Kode wilayah', h.kodeKabupaten + '/' + h.kodeKecamatan]);
      }
    } else if (jenis === 'nomor') {
      const h = uraiNomor(target);
      if (!h.ok) { catatan = h.pesan; }
      else {
        baris.push(['Operator (tebakan)', h.operator || 'tidak dikenal']);
        baris.push(['E.164', h.e164]);
        baris.push(['Prefix', h.prefix]);
        baris.push(['Pola', h.pola.join(', ') || 'tidak ada']);
      }
    } else if (jenis === 'email') {
      const [lokal, domain] = target.split('@');
      baris.push(['Domain', domain]);
      baris.push(['Nama lokal', lokal]);
      baris.push(['Alias +tag', lokal.includes('+') ? 'ya' : 'tidak']);
      if (berat) {
        const mx = await dnsQuery(domain, 'MX');
        baris.push(['MX', mx.ok ? (mx.kosong ? 'tidak ada' : (mx.jawaban || []).map((a) => String(a.data || '').replace(/^\d+\s+/, '')).join(', ')) : (mx.pesan || 'gagal')]);
      }
    } else if (jenis === 'domain') {
      if (!berat) { catatan = 'Modul berat dimatikan, jadi domain tidak diambil datanya.'; }
      else {
        const [rd, ar] = await Promise.all([rdap(target), arsipWayback(target)]);
        baris.push(['Registrar', rd.ok ? ((rd.registrar || []).join(', ') || 'tidak disebut') : (rd.pesan || 'RDAP gagal')]);
        baris.push(['Kedaluwarsa', rd.ok ? tanggal(rd.kedaluwarsa) : '-']);
        baris.push(['Nameserver', rd.ok ? ((rd.nameserver || []).join(', ') || '-') : '-']);
        baris.push(['Arsip', ar.ok ? (ar.ada ? 'snapshot ' + ar.terakhir : 'tidak ada snapshot') : (ar.pesan || 'gagal')]);
        if (berat) {
          const a = await dnsQuery(target, 'A');
          baris.push(['A', a.ok ? (a.kosong ? 'kosong' : (a.jawaban || []).map((x) => String(x.data || '')).join(', ')) : 'gagal']);
        }
      }
    } else if (jenis === 'username') {
      if (!berat) { catatan = 'Modul berat dimatikan, jadi platform tidak dicek.'; }
      else {
        const hasil = await cekUsernameMatriks(target, { batasBersamaan: 3 });
        const ada = hasil.filter((r) => r.status === 'ada');
        baris.push(['Platform ada', ada.length + '/' + hasil.length]);
        if (ada.length) baris.push(['Ditemukan di', ada.map((r) => r.platform).join(', ')]);
        const ragu = hasil.filter((r) => r.status === 'tidak pasti').length;
        if (ragu) baris.push(['Tidak pasti', ragu + ' platform']);
      }
    } else {
      catatan = 'Bentuk target tidak dikenali. Isi username, email, domain, NIK, atau nomor HP.';
    }
    return { target, jenis: jenis || 'tidak dikenal', baris, catatan, waktu: new Date().toISOString() };
  }

  async function mulai() {
    const daftar = inTarget.value.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 10);
    if (!daftar.length) {
      T.notice(box, T.esc('Isi minimal satu target di kotak atas.'), 'info');
      return;
    }
    const berat = cekDomain.querySelector('input').checked;
    btnJalan.disabled = true;
    btnExport.disabled = true;
    laporan = [];
    T.hide(box);
    try {
      for (let i = 0; i < daftar.length; i++) {
        status.textContent = 'Memproses ' + (i + 1) + '/' + daftar.length + ': ' + daftar[i];
        laporan.push(await jalankanSatu(daftar[i], berat));
      }
      const tersimpan = simpan();
      renderLaporan();
      status.textContent = 'Selesai ' + daftar.length + ' target. ' + (tersimpan ? 'Tersimpan otomatis di perangkat.' : 'Gagal menyimpan otomatis (penyimpanan penuh).');
      btnExport.disabled = false;
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
      status.textContent = '';
    } finally {
      btnJalan.disabled = false;
    }
  }

  function ekspor() {
    if (!laporan || !laporan.length) return;
    const bagian = laporan.map((t) => ({
      judul: t.target + ' (' + t.jenis + ')',
      tabel: t.baris && t.baris.length ? [['Hal', 'Nilai'], ...t.baris] : null,
      baris: t.baris && t.baris.length ? (t.catatan ? [t.catatan] : []) : [t.catatan || 'tidak ada data'],
    }));
    bagian.push({
      judul: 'Catatan',
      baris: [
        'Sumber data publik saja: RDAP, DNS publik, Internet Archive, API platform.',
        'Status "tidak pasti" bukan berarti akun tidak ada.',
        'Dibuat oleh ADIP Tools OSINT Hub, dihitung di perangkat pengguna.',
      ],
    });
    unduh(laporanMarkdown('Laporan OSINT Hub', bagian), 'osint-hub-' + Date.now() + '.md', 'text/markdown');
    unduh(JSON.stringify({ waktu: new Date().toISOString(), laporan }, null, 2), 'osint-hub-' + Date.now() + '.json', 'application/json');
    status.textContent = 'Dua berkas diunduh: laporan MD dan data JSON.';
  }

  root.appendChild(T.row(btnJalan, btnExport));
  root.appendChild(status);
  root.appendChild(T.field('Target', inTarget, 'Maksimal 10 baris sekali jalan. Bentuk target menentukan modul yang dipakai.'));
  root.appendChild(cekDomain);
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Automasi di sini artinya modul dijalankan berurutan di HP kamu dan hasilnya disimpan otomatis di perangkat — bukan di server, karena situs ini tidak punya backend. Pindah HP berarti laporan lama tidak ikut; pakai Ekspor buat memindahkannya.</p>'));

  if (!pulihkan()) {
    T.notice(box, T.esc('Tempel satu atau beberapa target, lalu Jalankan semua. Hasil terakhir dipulihkan otomatis saat tool dibuka lagi.'), 'info');
  }
}
