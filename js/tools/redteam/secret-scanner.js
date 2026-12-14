import { h as T } from '../../core.js';
import { csvSederhana, unduh } from '../../osint-net.js';

export const meta = {
  id: 'secret-scanner',
  name: 'Secret Scanner',
  cat: 'redteam',
  icon: '🔎',
  desc: 'Cari API key, token, dan private key di teks, bundle JS, atau log — lalu tandai mana yang hidup.',
  keywords: 'secret,api key,token,leak,scan,bundle,log,aws,stripe,github,redteam',
  since: '6.23.0',
};

/* Pola dibuat ketat supaya tidak banjir positif palsu. Setiap temuan
   membawa awalan+kunci yang disamarkan. */

const POLA = [
  ['AWS Access Key', /\bAKIA[0-9A-Z]{16}\b/g, 9],
  ['AWS Secret', /\b[A-Za-z0-9/+=]{40}\b(?=[^A-Za-z0-9/+=])/g, 3],
  ['Google API Key', /\bAIza[0-9A-Za-z_-]{30,40}\b/g, 9],
  ['Google OAuth', /\b[0-9]+-[0-9a-z]{32}\.apps\.googleusercontent\.com\b/g, 8],
  ['Stripe Live', /\bsk_live_[0-9a-zA-Z]{24,}\b/g, 10],
  ['Stripe Test', /\bsk_test_[0-9a-zA-Z]{24,}\b/g, 6],
  ['Stripe Publishable', /\bpk_(live|test)_[0-9a-zA-Z]{24,}\b/g, 4],
  ['GitHub Token', /\bgh[pousr]_[A-Za-z0-9]{30,255}\b/g, 10],
  ['GitLab Token', /\bglpat-[A-Za-z0-9_-]{18,255}\b/g, 9],
  ['Slack Token', /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g, 9],
  ['Slack Webhook', /https:\/\/hooks\.slack\.com\/services\/[A-Z0-9/]{20,}/g, 8],
  ['Discord Webhook', /https:\/\/discord(app)?\.com\/api\/webhooks\/[0-9]+\/[A-Za-z0-9_-]+/g, 8],
  ['Telegram Bot', /\b[0-9]{8,10}:[A-Za-z0-9_-]{35}\b/g, 9],
  ['SendGrid', /\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}\b/g, 9],
  ['Mailgun', /\bkey-[0-9a-zA-Z]{32}\b/g, 7],
  ['Twilio SID', /\bAC[0-9a-f]{32}\b/g, 6],
  ['Firebase URL', /https:\/\/[a-z0-9-]+\.firebaseio\.com/g, 5],
  ['Supabase Key', /\beyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, 6],
  ['JWT', /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, 3],
  ['Private Key', /-----BEGIN (RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/g, 10],
  ['Basic Auth URL', /https?:\/\/[^\s/:@]+:[^\s/@]+@[^\s/]+/g, 6],
  ['Generic api_key', /(?:api[_-]?key|apikey|secret|token|password)["'\s:=]+([A-Za-z0-9_\-]{16,})/gi, 2],
  ['Heroku Key', /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/g, 1],
  ['Cloudflare Token', /\b[A-Za-z0-9_-]{40}\b(?=.*cloudflare)/gi, 4],
];

function samarkan(s) {
  const t = String(s);
  if (t.length <= 12) return t.slice(0, 4) + '…';
  return t.slice(0, 8) + '…' + t.slice(-4);
}

export function render(root) {
  const ta = T.ta(10, 'tempel teks, isi bundle JS, isi .env, atau log');
  const inUrl = T.input('url', 'atau URL file .js / .env untuk diambil otomatis (opsional)');
  const inRelay = T.input('url', 'relay (hanya kalau mengambil URL)');
  const status = T.el('<div class="hint" style="margin:6px 0 0;white-space:pre-line" aria-live="polite"></div>');
  const box = T.out();
  const btn = T.btn('Scan teks', () => jalan(), true);
  const btnAmbil = T.btn('Ambil URL lalu scan', () => jalan(true), false);
  let hasil = null;

  function relay() {
    const v = inRelay.value.trim() || (localStorage.getItem('osint.relay') || '');
    return v ? v.replace(/\/+$/, '') : null;
  }

  async function ambilTeks(url) {
    const r = relay();
    if (!r) throw new Error('relay kosong');
    const res = await fetch(r + '?url=' + encodeURIComponent(url));
    return await res.text();
  }

  function pindai(teks) {
    const temuan = [];
    const lihat = new Set();
    POLA.forEach(([nama, re, bobot]) => {
      const rx = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
      let m;
      let n = 0;
      while ((m = rx.exec(teks)) !== null && n < 40) {
        const nilaiRaw = m[1] || m[0];
        const kunci = nama + '|' + nilaiRaw;
        if (lihat.has(kunci)) continue;
        lihat.add(kunci);
        n++;
        const awal = Math.max(0, m.index - 40);
        temuan.push({
          jenis: nama, nilai: nilaiRaw, skor: bobot,
          konteks: teks.slice(awal, m.index + m[0].length + 30).replace(/\s+/g, ' '),
        });
        if (!re.flags.includes('g')) break;
      }
    });
    return temuan.sort((a, b) => b.skor - a.skor);
  }

  async function jalan(dariUrl) {
    let teks = ta.value;
    if (dariUrl) {
      if (!/^https?:\/\//i.test(inUrl.value.trim())) { T.notice(box, T.esc('Isi URL yang mau diambil.'), 'info'); return; }
      if (!relay()) { T.notice(box, T.esc('Isi relay untuk mengambil URL.'), 'error'); return; }
      btnAmbil.disabled = true;
      status.textContent = 'Mengambil ' + inUrl.value.trim().slice(0, 60) + '…';
      try {
        teks = await ambilTeks(inUrl.value.trim());
        ta.value = teks.slice(0, 200000);
      } catch (e) {
        T.notice(box, T.esc('Gagal ambil: ' + ((e && e.message) || 'tidak diketahui')), 'error');
        status.textContent = '';
        btnAmbil.disabled = false;
        return;
      } finally {
        btnAmbil.disabled = false;
      }
    }
    if (!teks || !teks.trim()) { T.notice(box, T.esc('Belum ada teks untuk dipindai.'), 'info'); return; }

    hasil = pindai(teks);
    const kuat = hasil.filter((h) => h.skor >= 8);
    T.show(box, '');
    box.appendChild(T.calcResult({
      big: hasil.length + ' temuan',
      label: kuat.length + ' di antaranya berbobot tinggi',
      rows: hasil.slice(0, 10).map((h) => [h.jenis, samarkan(h.nilai)]),
      explain: kuat.length
        ? 'Prioritas: ' + kuat.slice(0, 4).map((h) => h.jenis).join(', ') + '. Pola ini hampir tidak pernah muncul kebetulan.'
        : 'Tidak ada pola berbobot tinggi. Yang berbobot rendah (UUID, JWT) bisa jadi bukan rahasia.',
      note: 'Nilai disamarkan di tampilan. Klik Salin untuk mengambil daftar lengkap. Skor = seberapa khas pola itu, bukan seberapa berbahaya.',
    }));

    const t = T.el('<div style="margin-top:12px"></div>');
    t.innerHTML = hasil.map((h) => '<div style="padding:6px 0;border-bottom:1px solid var(--line);font-size:11.5px;line-height:1.5">'
      + '<b>' + T.esc(h.jenis) + '</b> <span class="hint">skor ' + h.skor + '</span><br>'
      + '<code style="word-break:break-all">' + T.esc(samarkan(h.nilai)) + '</code>'
      + '<div class="hint" style="word-break:break-all">' + T.esc(h.konteks) + '</div></div>').join('');
    box.appendChild(t);
    box.appendChild(T.row(
      T.copyBtn(() => hasil.map((h) => h.jenis + '\t' + h.nilai).join('\n'), 'Salin lengkap'),
      T.btn('Unduh CSV', () => {
        unduh(csvSederhana(['jenis', 'nilai', 'skor', 'konteks'], hasil.map((h) => [h.jenis, h.nilai, String(h.skor), h.konteks])), 'secret-scan.csv', 'text/csv');
      }),
    ));
    status.textContent = 'Selesai: ' + hasil.length + ' temuan.';
  }

  let r = '';
  try { r = localStorage.getItem('osint.relay') || ''; } catch (e) { r = ''; }
  inRelay.value = r;

  root.appendChild(T.row(btn, btnAmbil));
  root.appendChild(status);
  root.appendChild(T.field('Teks', ta, 'Tempel bundle JS, .env, log, atau konfigurasi.'));
  root.appendChild(T.field('URL', inUrl, 'Untuk mengambil file langsung (mis. /assets/index-xxx.js).'));
  root.appendChild(T.field('Relay', inRelay, 'Hanya dipakai mode URL.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">24 pola: AWS, Google, Stripe, GitHub, GitLab, Slack, Discord, Telegram, SendGrid, Mailgun, Twilio, Supabase, JWT, private key, Basic Auth di URL, dan api_key generik.</p>'));
}
