import { h as T } from '../../core.js';
import { dnsQuery, rdap, arsipWayback, cekUsernameMatriks, ambil, tanggal, laporanMarkdown, unduh } from '../../osint-net.js';

export const meta = {
  id: 'osint-autopilot',
  name: 'OSINT Autopilot',
  cat: 'osint',
  icon: '✈️',
  desc: 'Satu target, semua modul jalan sendiri: DNS, RDAP, CT, arsip, postur email.',
  keywords: 'osint,autopilot,otomatis,recon,laporan,domain,username,email,sinkron',
  since: '6.23.0',
  online: true,
};

const KUNCI = 'osint.autopilot.terakhir';
const TIPE_DNS = ['A', 'AAAA', 'MX', 'NS', 'TXT', 'CAA'];

function jenis(t) {
  const s = String(t).trim();
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) return 'email';
  if (/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(s)) return 'domain';
  if (/^[A-Za-z0-9._-]{2,32}$/.test(s)) return 'username';
  return null;
}

function spfRingkas(txt) {
  const rec = (txt || []).find((t) => /^v=spf1/i.test(t));
  if (!rec) return null;
  const all = (/\s([~+-]?all)\b/i.exec(rec) || [])[1] || null;
  const include = (rec.match(/include:/gi) || []).length;
  return { rec, all, include };
}

export function render(root) {
  const inTarget = T.input('text', 'domain, email, atau username');
  const status = T.el('<div class="hint" style="margin:6px 0 0;white-space:pre-line" aria-live="polite"></div>');
  const box = T.out();
  const btnJalan = T.btn('Jalankan semua', () => mulai(), true);
  const btnExport = T.btn('Ekspor', () => ekspor(), false, true);
  let laporan = null;

  function simpan() {
    try {
      localStorage.setItem(KUNCI, JSON.stringify({ waktu: Date.now(), laporan }));
      return true;
    } catch (e) { return false; }
  }

  function pulihkan() {
    try {
      const d = JSON.parse(localStorage.getItem(KUNCI) || 'null');
      if (!d || !d.laporan || !d.laporan.modul) return false;
      laporan = d.laporan;
      status.textContent = 'Laporan terakhir dipulihkan (' + new Date(d.waktu).toLocaleString('id-ID') + ').';
      renderLaporan();
      btnExport.disabled = false;
      return true;
    } catch (e) { return false; }
  }

  function renderLaporan() {
    T.show(box, '');
    box.appendChild(T.calcResult({
      big: laporan.target,
      label: 'Target (' + laporan.jenis + ')',
      rows: laporan.modul.map((m) => [m.nama, m.ringkas || (m.ok ? 'ok' : 'gagal')]),
      explain: 'Modul dijalankan berurutan. Yang gagal tetap dicatat sebagai gagal — bukan dilewati diam-diam.',
      note: 'Laporan tersimpan otomatis di perangkat ini. Untuk pindah perangkat, pakai Ekspor.',
    }));
    laporan.detail.forEach((d) => {
      if (!d.baris || !d.baris.length) return;
      const blok = T.el('<details style="margin-top:10px"><summary style="cursor:pointer;font-size:13px;font-weight:650">' + T.esc(d.nama) + '</summary></details>');
      const isi = T.el('<div style="padding-top:6px"></div>');
      isi.innerHTML = d.baris.map((b) => '<div style="display:flex;gap:8px;justify-content:space-between;padding:4px 0;border-bottom:1px solid var(--line);font-size:12.5px">'
        + '<span style="color:var(--mut);flex:none;min-width:88px">' + T.esc(b[0]) + '</span>'
        + '<span style="word-break:break-word;text-align:right">' + T.esc(b[1]) + '</span></div>').join('');
      blok.appendChild(isi);
      box.appendChild(blok);
    });
  }

  async function mulai() {
    const t = inTarget.value.trim();
    const jn = jenis(t);
    if (!jn) { T.notice(box, T.esc('Bentuk target tidak dikenali. Isi domain, email, atau username.'), 'error'); return; }
    btnJalan.disabled = true;
    btnExport.disabled = true;
    T.hide(box);
    laporan = { target: t, jenis: jn, waktu: new Date().toISOString(), modul: [], detail: [] };
    const catat = (nama, ok, ringkas, baris) => {
      laporan.modul.push({ nama, ok, ringkas });
      laporan.detail.push({ nama, baris: baris || [] });
    };

    try {
      if (jn === 'username') {
        status.textContent = 'Matriks username (7 platform)…';
        const hasil = await cekUsernameMatriks(t, { batasBersamaan: 3 });
        const ada = hasil.filter((r) => r.status === 'ada');
        const ragu = hasil.filter((r) => r.status === 'tidak pasti').length;
        catat('Matriks platform', true, ada.length + ' ada / ' + ragu + ' ragu', hasil.map((r) => [r.platform, r.status]));
      }

      const domain = jn === 'email' ? t.split('@')[1] : t;

      if (jn === 'email') {
        status.textContent = 'MX domain…';
        const mx = await dnsQuery(domain, 'MX');
        catat('MX', mx.ok, mx.kosong ? 'tidak ada' : 'ada', (mx.jawaban || []).map((a) => ['MX', String(a.data || '')]));
      }

      if (jn === 'domain' || jn === 'email') {
        status.textContent = 'Sapu DNS…';
        const baris = [];
        for (const tp of TIPE_DNS) {
          const r = await dnsQuery(domain, tp);
          const isi = r.ok ? (r.kosong ? 'kosong' : (r.jawaban || []).map((x) => String(x.data || '').slice(0, 90)).join(' | ')) : (r.pesan || 'gagal');
          baris.push([tp, isi]);
        }
        catat('DNS', true, baris.length + ' tipe', baris);

        const spf = spfRingkas(baris.filter((b) => b[0] === 'TXT').map((b) => b[1]));
        if (spf) catat('SPF', true, spf.all || 'tanpa all', [['record', spf.rec.slice(0, 120)], ['all', spf.all || '-'], ['include', String(spf.include)]]);

        status.textContent = 'RDAP…';
        let rd = await rdap(domain);
        if (!rd.ok) { status.textContent = 'RDAP lambat, coba sekali lagi…'; rd = await rdap(domain); }
        catat('RDAP', rd.ok, rd.ok ? (rd.registrar && rd.registrar.join(', ')) || 'ok' : (rd.pesan || 'gagal'),
          rd.ok ? [['Registrar', (rd.registrar || []).join(', ')], ['Kedaluwarsa', tanggal(rd.kedaluwarsa)], ['Nameserver', (rd.nameserver || []).join(', ')]] : []);

        status.textContent = 'Certificate Transparency…';
        let ct = await ambil('https://crt.sh/?q=' + encodeURIComponent('%25.' + domain) + '&output=json');
        if (!ct.ok) { status.textContent = 'crt.sh lambat, coba sekali lagi…'; ct = await ambil('https://crt.sh/?q=' + encodeURIComponent('%25.' + domain) + '&output=json'); }
        let ctBaris = [];
        if (ct.ok) {
          try {
            const arr = JSON.parse(ct.teks || '[]');
            if (Array.isArray(arr)) {
              const nama = [...new Set(arr.flatMap((x) => String(x.name_value || '').split('\n')).map((s) => s.trim().toLowerCase()).filter(Boolean))];
              ctBaris = nama.slice(0, 40).map((n) => ['nama', n]);
              catat('Certificate Transparency', true, nama.length + ' nama', ctBaris);
            } else catat('Certificate Transparency', false, 'balasan bukan JSON', []);
          } catch (e) { catat('Certificate Transparency', false, 'crt.sh balas HTML/502', []); }
        } else catat('Certificate Transparency', false, 'HTTP ' + ct.status, []);

        status.textContent = 'Arsip Wayback…';
        const ar = await arsipWayback(domain);
        catat('Arsip', ar.ok, ar.ok ? (ar.ada ? 'snapshot ' + ar.terakhir : 'tidak ada') : (ar.pesan || 'gagal'),
          ar.ok && ar.ada ? [['terakhir', ar.terakhir], ['url', ar.url]] : []);
      }

      const gagal = laporan.modul.filter((m) => !m.ok).length;
      renderLaporan();
      const tersimpan = simpan();
      status.textContent = 'Selesai: ' + laporan.modul.length + ' modul, ' + gagal + ' gagal. ' + (tersimpan ? 'Laporan tersimpan otomatis.' : 'Gagal menyimpan (penyimpanan penuh).');
      btnExport.disabled = false;
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
      status.textContent = '';
    } finally {
      btnJalan.disabled = false;
    }
  }

  function ekspor() {
    if (!laporan) return;
    unduh(JSON.stringify(laporan, null, 2), 'osint-autopilot-' + Date.now() + '.json', 'application/json');
    unduh(laporanMarkdown('OSINT: ' + laporan.target, [
      { judul: 'Modul', tabel: [['modul', 'status', 'ringkas'], ...laporan.modul.map((m) => [m.nama, m.ok ? 'ok' : 'gagal', m.ringkas || ''])] },
      ...laporan.detail.filter((d) => d.baris.length).map((d) => ({ judul: d.nama, tabel: [['field', 'nilai'], ...d.baris] })),
    ]), 'osint-autopilot-' + Date.now() + '.md', 'text/markdown');
    status.textContent = 'JSON + MD diunduh.';
  }

  inTarget.addEventListener('keydown', (e) => { if (e.key === 'Enter') mulai(); });
  root.appendChild(T.row(btnJalan, btnExport));
  root.appendChild(status);
  root.appendChild(T.field('Target', inTarget, 'Satu target saja per jalan. Modul dipilih otomatis dari bentuk target.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Automasi di sini berarti modul dijalankan berurutan di HP dan laporannya disimpan otomatis di perangkat. Nol server, nol cron — situs ini statis, dan itu batas nyatanya.</p>'));

  if (!pulihkan()) {
    T.notice(box, T.esc('Isi satu target lalu Jalankan semua. Laporan terakhir dipulihkan otomatis saat tool dibuka lagi.'), 'info');
  }
}
