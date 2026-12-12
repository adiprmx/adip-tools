import { h as T } from '../../core.js';
import { laporanMarkdown, unduh } from '../../osint-net.js';

export const meta = {
  id: 'email-header',
  name: 'Email Header Forensik',
  cat: 'osint',
  icon: '📧',
  desc: 'Bedah header email mentah: jalur hop, IP asal, dan hasil SPF/DKIM/DMARC.',
  keywords: 'email,header,received,spf,dkim,dmarc,phishing,forensik,osint,ip',
  since: '6.23.0',
};

/* Parser header email: hanya teks yang ditempel pengguna. Tidak ada
   koneksi jaringan, jadi tidak ada yang bisa "menghubungi" penyerang
   balik lewat gambar atau tautan di dalam email. */

function pecahHeader(teks) {
  const baris = String(teks).replace(/\r\n/g, '\n').split('\n');
  const gabung = [];
  baris.forEach((b) => {
    if (/^[ \t]/.test(b) && gabung.length) gabung[gabung.length - 1] += ' ' + b.trim();
    else if (b.trim()) gabung.push(b.trim());
  });
  const peta = [];
  gabung.forEach((b) => {
    const m = /^([A-Za-z-]+):\s*(.*)$/.exec(b);
    if (m) peta.push({ nama: m[1].toLowerCase(), nilai: m[2] });
  });
  const ambil = (nama) => peta.filter((p) => p.nama === nama).map((p) => p.nilai);
  return { peta, ambil };
}

function ipDari(nilai) {
  const m = /\[?(\d{1,3}(?:\.\d{1,3}){3})\]?/.exec(nilai);
  if (m) return m[1];
  const v6 = /\[?([0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7})\]?/i.exec(nilai);
  return v6 ? v6[1] : null;
}

function tanggalDari(nilai) {
  const m = /;\s*(.+)$/.exec(nilai);
  if (!m) return null;
  const d = new Date(m[1]);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function render(root) {
  const ta = T.ta(10, 'Tempel seluruh header email (Gmail: Tampilkan asli → copy semua)');
  const box = T.out();
  const btn = T.btn('Bedah header', jalan, true);
  let data = null;

  function jalan() {
    const teks = ta.value.trim();
    if (!teks) { T.notice(box, T.esc('Belum ada header yang ditempel.'), 'info'); return; }
    const { ambil } = pecahHeader(teks);

    const received = ambil('received');
    const hops = received.map((r, i) => ({
      urutan: received.length - i,
      dari: (/from\s+([^\s;]+)/i.exec(r) || [])[1] || '-',
      oleh: (/by\s+([^\s;]+)/i.exec(r) || [])[1] || '-',
      ip: ipDari(r) || '-',
      waktu: tanggalDari(r),
      mentah: r.slice(0, 160),
    }));

    const dari = ambil('from')[0] || '';
    const balas = ambil('reply-to')[0] || '';
    const kembali = ambil('return-path')[0] || '';
    const auth = ambil('authentication-results')[0] || '';
    const spf = (/spf=(\w+)/i.exec(auth) || [])[1] || null;
    const dkim = (/dkim=(\w+)/i.exec(auth) || [])[1] || null;
    const dmarc = (/dmarc=(\w+)/i.exec(auth) || [])[1] || null;
    const subject = ambil('subject')[0] || '(tanpa subjek)';
    const messageId = ambil('message-id')[0] || '-';
    const tanggal = tanggalDari(ambil('date')[0] || '') || null;

    const alamatDari = (/[\w.+-]+@[\w.-]+/.exec(dari) || [])[0] || null;
    const alamatBalas = (/[\w.+-]+@[\w.-]+/.exec(balas) || [])[0] || null;
    const alamatKembali = (/[\w.+-]+@[\w.-]+/.exec(kembali) || [])[0] || null;

    const temuan = [];
    if (alamatDari && alamatBalas && alamatDari.toLowerCase() !== alamatBalas.toLowerCase()) {
      temuan.push('Reply-To beda dengan From: balasan akan masuk ke ' + alamatBalas + ', bukan pengirim asli.');
    }
    if (alamatDari && alamatKembali && alamatDari.toLowerCase() !== alamatKembali.toLowerCase()) {
      temuan.push('Return-Path beda dengan From: ini ciri kuat email massal atau spoofing.');
    }
    if (spf && /fail|softfail/i.test(spf)) temuan.push('SPF ' + spf + ': server pengirim tidak diizinkan domain itu.');
    if (dkim && /fail/i.test(dkim)) temuan.push('DKIM gagal: tanda tangan tidak cocok, isi bisa berubah di jalan.');
    if (dmarc && /fail/i.test(dmarc)) temuan.push('DMARC gagal: domain itu memerintahkan penerima menolak email seperti ini.');
    if (!auth) temuan.push('Tidak ada Authentication-Results — server penerima tidak mencatat hasil verifikasi.');

    const jeda = [];
    for (let i = hops.length - 1; i > 0; i--) {
      if (hops[i].waktu && hops[i - 1].waktu) {
        const detik = Math.round((hops[i - 1].waktu - hops[i].waktu) / 1000);
        if (detik > 60) jeda.push(hops[i - 1].dari + ' → ' + hops[i].dari + ': ' + Math.round(detik / 60) + ' menit');
      }
    }
    if (jeda.length) temuan.push('Jeda antar-hop mencurigakan: ' + jeda.join('; ') + '. Email instan biasanya di bawah 1 menit.');

    data = { waktu: new Date().toISOString(), subject, dari, balas, kembali, spf, dkim, dmarc, messageId, tanggal, hops, temuan };

    T.show(box, '');
    box.appendChild(T.calcResult({
      big: (spf || '-') + ' / ' + (dkim || '-') + ' / ' + (dmarc || '-'),
      label: 'SPF / DKIM / DMARC menurut header',
      rows: [
        ['Subjek', subject],
        ['Dari', alamatDari || dari || '-'],
        ['Reply-To', alamatBalas || 'sama dengan From'],
        ['Return-Path', alamatKembali || '-'],
        ['Jumlah hop', String(hops.length)],
        ['Message-ID', messageId.slice(0, 60)],
        ['Tanggal', tanggal ? tanggal.toISOString().replace('T', ' ').slice(0, 19) + ' UTC' : '-'],
      ],
      explain: temuan.length ? temuan[0] : 'Tidak ada indikator spoofing yang jelas dari header ini.',
      note: 'Hasil verifikasi di header ditulis oleh server penerima. Kalau header ini dari email yang kamu terima, angka SPF/DKIM/DMARC itu hasil pemeriksaan server tersebut, bukan hitungan tool ini.',
    }));

    if (temuan.length) {
      const wrap = T.el('<div style="margin-top:12px"></div>');
      wrap.innerHTML = '<div style="font-weight:700;font-size:13.5px;margin-bottom:6px">Temuan (' + temuan.length + ')</div>'
        + temuan.map((c) => '<div style="padding:6px 0;border-bottom:1px solid var(--line);font-size:12.5px;line-height:1.55">' + T.esc(c) + '</div>').join('');
      box.appendChild(wrap);
    }

    const jalur = T.el('<div style="margin-top:12px"></div>');
    jalur.innerHTML = '<div style="font-weight:700;font-size:13.5px;margin-bottom:6px">Jalur hop (dari terbaru ke terlama)</div>'
      + hops.map((x) => '<div style="padding:5px 0;border-bottom:1px solid var(--line);font-size:12px;line-height:1.5">'
        + '<b>' + x.urutan + '.</b> ' + T.esc(x.dari) + ' → ' + T.esc(x.oleh)
        + '<div class="hint">IP ' + T.esc(x.ip) + (x.waktu ? ' · ' + x.waktu.toISOString().slice(0, 19).replace('T', ' ') : '') + '</div></div>').join('');
    box.appendChild(jalur);
    box.appendChild(T.row(T.copyBtn(() => JSON.stringify(data, null, 2), 'Salin JSON')));
    box.appendChild(T.nextSteps([
      { id: 'dns-postur', icon: '📮', name: 'Postur DNS', desc: 'Cek SPF/DMARC domain pengirim' },
      { id: 'ipintel', icon: '🛰️', name: 'IP & ASN', desc: 'Lacak IP hop terakhir' },
    ]));
  }

  function ekspor() {
    if (!data) return;
    unduh(JSON.stringify(data, null, 2), 'email-header.json', 'application/json');
    unduh(laporanMarkdown('Forensik header email', [
      { judul: 'Ringkasan', baris: ['Subjek: ' + data.subject, 'From: ' + data.dari, 'SPF/DKIM/DMARC: ' + [data.spf, data.dkim, data.dmarc].join(' / ')] },
      { judul: 'Temuan', baris: data.temuan.length ? data.temuan : ['Tidak ada.'] },
      { judul: 'Hop', tabel: [['#', 'dari', 'oleh', 'ip', 'waktu'], ...data.hops.map((x) => [x.urutan, x.dari, x.oleh, x.ip, x.waktu ? x.waktu.toISOString() : '-'])] },
    ]), 'email-header.md', 'text/markdown');
  }

  root.appendChild(T.row(btn, T.btn('Ekspor', ekspor, false)));
  root.appendChild(T.field('Header mentah', ta, 'Jangan buka lampiran atau tautan di email yang mencurigakan — cukup headernya.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Semua parsing lokal: nol koneksi, nol gambar dimuat, nol tautan diklik. Alamat IP di sini adalah IP server yang dilewati email, bukan lokasi pengirim.</p>'));
  T.onLeave(() => { ta.value = ''; });
}
