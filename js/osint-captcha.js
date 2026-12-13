/* ============================================================
   osint-captcha.js — deteksi + solver captcha, dipakai bersama.

   BUKAN tool (tidak masuk manifest). Dipakai captcha-solver dan
   bypass-shortlink.

   Deteksi: hanya dari HTML yang sudah diambil — tidak ada tebakan.
   Solver: CapSolver/YesCaptcha (CORS terbuka) atau 2Captcha (lewat relay).
   ============================================================ */

export const PENYEDIA = [
  ['capsolver', 'CapSolver', 'https://api.capsolver.com'],
  ['yescaptcha', 'YesCaptcha', 'https://api.yescaptcha.com'],
  ['2captcha', '2Captcha', 'https://2captcha.com'],
  ['nopecha', 'NopeCHA (gratis, tanpa key)', 'https://api.nopecha.com'],
  ['flaresolverr', 'FlareSolverr (host sendiri)', ''],
  ['manual', 'Manual (cookie dari browser)', ''],
];

const TIPE = {
  turnstile: { task: 'AntiTurnstileTaskProxyLess', field: 'cf-turnstile-response' },
  recaptcha2: { task: 'ReCaptchaV2TaskProxyLess', field: 'g-recaptcha-response' },
  recaptcha3: { task: 'ReCaptchaV3TaskProxyLess', field: 'g-recaptcha-response' },
  hcaptcha: { task: 'HCaptchaTaskProxyLess', field: 'h-captcha-response' },
};

/* Cari penanda captcha di HTML: sitekey, jenis, dan nama field yang dipakai. */
export function deteksiCaptcha(html) {
  const t = String(html || '');
  const hasil = { ada: false, jenis: null, sitekey: null, field: null, script: null };
  if (/challenges\.cloudflare\.com\/turnstile|cf-turnstile/i.test(t)) {
    hasil.ada = true; hasil.jenis = 'turnstile'; hasil.field = TIPE.turnstile.field;
    hasil.script = 'challenges.cloudflare.com/turnstile';
  } else if (/www\.google\.com\/recaptcha|g-recaptcha/i.test(t)) {
    hasil.ada = true; hasil.jenis = 'recaptcha2'; hasil.field = TIPE.recaptcha2.field;
    hasil.script = 'google.com/recaptcha';
  } else if (/hcaptcha\.com|h-captcha/i.test(t)) {
    hasil.ada = true; hasil.jenis = 'hcaptcha'; hasil.field = TIPE.hcaptcha.field;
    hasil.script = 'hcaptcha.com';
  }
  const kunci = /data-sitekey=["']([A-Za-z0-9_-]{10,})["']/i.exec(t)
    || /sitekey["']?\s*[:=]\s*["']([A-Za-z0-9_-]{10,})["']/i.exec(t);
  if (kunci) hasil.sitekey = kunci[1];
  if (hasil.ada && !hasil.sitekey) hasil.ada = false; // tanpa sitekey tidak bisa diselesaikan
  return hasil;
}

async function kirimJson(url, badan) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 25000);
  try {
    const r = await fetch(url, {
      method: 'POST', signal: c.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(badan),
    });
    clearTimeout(t);
    return { ok: r.ok, status: r.status, data: await r.json().catch(() => null) };
  } catch (e) {
    clearTimeout(t);
    return { ok: false, status: 0, data: null, pesan: e && e.name === 'AbortError' ? 'timeout' : 'gagal konek' };
  }
}

async function lewatRelay(relay, dasar, isi) {
  if (!relay) return { ok: false, pesan: 'relay kosong' };
  const badan = new URLSearchParams(isi).toString();
  const url = relay.replace(/\/+$/, '') + '?url=' + encodeURIComponent(dasar)
    + '&method=POST&body=' + encodeURIComponent(badan);
  try {
    const res = await fetch(url);
    const teks = await res.text();
    let data = null;
    try { data = JSON.parse(teks); } catch (e) { data = null; }
    return { ok: res.ok, status: res.status, data, teks };
  } catch (e) {
    return { ok: false, pesan: 'relay gagal' };
  }
}

const tidur = (ms) => new Promise((r) => setTimeout(r, ms));

/* Minta token. Mengembalikan { ok, token, pesan, detik }. */
export async function mintaToken({ penyedia, kunci, jenis, halaman, sitekey, aksi, relay, batasDetik = 120 }) {
  const tipe = TIPE[jenis] || TIPE.turnstile;

  /* NopeCHA: bisa tanpa key (kuota IP, sering 429). Kalau ada key, dipakai. */
  if (penyedia === 'nopecha') {
    const tipeNope = { turnstile: 'turnstile', recaptcha2: 'recaptcha2', recaptcha3: 'recaptcha3', hcaptcha: 'hcaptcha' }[jenis] || 'turnstile';
    const badan = { type: tipeNope, sitekey, url: halaman, ...(kunci ? { key: kunci } : {}) };
    /* NopeCHA gratis dibatasi per IP (error 11). Dicoba ulang dengan jeda:
       30s lalu 60s, karena kuota kadang pulih cepat. */
    let kirim = await kirimJson('https://api.nopecha.com/token', badan);
    let d = kirim.data || {};
    for (let coba = 0; d.error === 11 && coba < 2; coba++) {
      await tidur(coba === 0 ? 30000 : 60000);
      kirim = await kirimJson('https://api.nopecha.com/token', badan);
      d = kirim.data || {};
    }
    if (d.error) return { ok: false, pesan: (d.message || ('error ' + d.error)) + (d.error === 11 ? ' — kuota IP masih habis; isi key NopeCHA gratis atau tunggu' : '') };
    const id = d.data;
    if (!id) return { ok: false, pesan: 'tanpa id tugas' };
    for (let i = 0; i < Math.ceil(batasDetik / 3); i++) {
      await tidur(3000);
      const cek = await kirimJson('https://api.nopecha.com/token', { id, ...(kunci ? { key: kunci } : {}) });
      const r = cek.data || {};
      if (r.data && typeof r.data === 'string') return { ok: true, token: r.data, detik: (i + 1) * 3 };
      if (r.error && r.error !== 14) return { ok: false, pesan: r.message || ('error ' + r.error) };
    }
    return { ok: false, pesan: 'token tidak keluar dalam ' + batasDetik + ' detik' };
  }

  /* FlareSolverr: server sendiri (Docker/PC). Dia membuka halaman dan
     mengembalikan HTML final + cookie. Token diambil dari HTML itu. */
  if (penyedia === 'flaresolverr') {
    const dasar = (kunci || '').trim().replace(/\/+$/, '');
    if (!dasar) return { ok: false, pesan: 'isi URL FlareSolverr (mis. http://192.168.1.10:8191)' };
    const kirim = await kirimJson(dasar + '/v1', { cmd: 'request.get', url: halaman, maxTimeout: 60000 });
    const sol = kirim.data && kirim.data.solution;
    if (!sol) return { ok: false, pesan: (kirim.data && kirim.data.message) || kirim.pesan || 'FlareSolverr tidak menjawab' };
    const teks = sol.response || '';
    const m = /name=["'](?:cf-turnstile-response|g-recaptcha-response|h-captcha-response)["'][^>]*value=["']([^"']{10,})["']/i.exec(teks);
    const cookies = (sol.cookies || []).map((c) => c.name + '=' + c.value).join('; ');
    if (m) return { ok: true, token: m[1], detik: 0, cookies };
    return { ok: true, token: '', detik: 0, cookies, html: teks, catatan: 'cookie diterima, token tidak terlihat di HTML' };
  }

  if (penyedia === 'manual') {
    return { ok: false, pesan: 'mode manual: buka halaman di browser, selesaikan captcha, lalu tempel cookie (cf_clearance) atau URL akhirnya' };
  }

  if (penyedia === '2captcha') {
    const kirim = await lewatRelay(relay, 'https://2captcha.com/in.php', {
      key: kunci, method: 'turnstile', sitekey, pageurl: halaman, json: 1,
    });
    const id = kirim.data && kirim.data.status === 1 ? kirim.data.request : null;
    if (!id) return { ok: false, pesan: (kirim.data && kirim.data.request) || kirim.pesan || 'ditolak' };
    for (let i = 0; i < Math.ceil(batasDetik / 3); i++) {
      await tidur(3000);
      const cek = await lewatRelay(relay, 'https://2captcha.com/res.php', { key: kunci, action: 'get', id, json: 1 });
      if (cek.data && cek.data.status === 1) return { ok: true, token: cek.data.request, detik: (i + 1) * 3 };
      if (cek.data && cek.data.request && cek.data.request !== 'CAPCHA_NOT_READY') {
        return { ok: false, pesan: String(cek.data.request) };
      }
    }
    return { ok: false, pesan: 'token tidak keluar dalam ' + batasDetik + ' detik' };
  }

  const dasar = (PENYEDIA.find((p) => p[0] === penyedia) || PENYEDIA[0])[2];
  const buat = await kirimJson(dasar + '/createTask', {
    clientKey: kunci,
    task: {
      type: tipe.task, websiteURL: halaman, websiteKey: sitekey,
      ...(aksi ? { pageAction: aksi } : {}),
    },
  });
  const d = buat.data || {};
  if (d.errorId || !d.taskId) {
    return { ok: false, pesan: d.errorDescription || d.errorCode || buat.pesan || 'ditolak' };
  }
  const id = d.taskId;
  for (let i = 0; i < Math.ceil(batasDetik / 3); i++) {
    await tidur(3000);
    const cek = await kirimJson(dasar + '/getTaskResult', { clientKey: kunci, taskId: id });
    const r = cek.data || {};
    if (r.errorId) return { ok: false, pesan: r.errorDescription || r.errorCode || 'gagal' };
    if (r.status === 'ready') {
      const s = r.solution || {};
      const tok = s.token || s.gRecaptchaResponse || s.text;
      if (tok) return { ok: true, token: tok, detik: (i + 1) * 3 };
    }
  }
  return { ok: false, pesan: 'token tidak keluar dalam ' + batasDetik + ' detik' };
}
