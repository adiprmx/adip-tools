import { h as T } from '../../core.js';

/* ============================================================
   captcha-solver — minta token captcha lewat layanan solver.

   Kenapa di browser bisa: capsolver & yescaptcha mengirim
   Access-Control-Allow-Origin, jadi fetch langsung sah. 2captcha tidak,
   jadi jalurnya lewat relay milik pengguna (Worker) yang meneruskan POST.

   Yang benar-benar terjadi: layanan solver membuka halaman target di
   browser mereka, menyelesaikan captcha, dan mengembalikan TOKEN.
   Token itu yang harus ditempel ke form/halaman target. Tool ini tidak
   mengirim token ke mana pun.
   ============================================================ */

export const meta = {
  id: 'captcha-solver',
  name: 'Captcha Solver',
  cat: 'redteam',
  icon: '🧩',
  desc: 'Minta token reCAPTCHA/hCaptcha/Turnstile lewat capsolver, yescaptcha, atau 2captcha.',
  keywords: 'captcha,solver,turnstile,recaptcha,hcaptcha,capsolver,2captcha,bypass',
  since: '6.23.0',
  online: true,
};

const KUNCI_KEY = 'captcha.kunci';
const RELAY_KEY = 'osint.relay';

const PENYEDIA = [
  ['capsolver', 'CapSolver (CORS terbuka)'],
  ['yescaptcha', 'YesCaptcha (CORS terbuka)'],
  ['2captcha', '2Captcha (lewat relay)'],
];

const JENIS = [
  ['AntiTurnstileTaskProxyLess', 'Turnstile (Cloudflare)'],
  ['ReCaptchaV2TaskProxyLess', 'reCAPTCHA v2'],
  ['ReCaptchaV3TaskProxyLess', 'reCAPTCHA v3'],
  ['HCaptchaTaskProxyLess', 'hCaptcha'],
];

export function render(root) {
  const inPenyedia = T.select(PENYEDIA, 'capsolver');
  const inKunci = T.input('password', 'API key solver (disimpan di perangkat kalau dicentang)');
  const inJenis = T.select(JENIS, 'AntiTurnstileTaskProxyLess');
  const inUrl = T.input('url', 'https://situs-target/halaman');
  const inSitekey = T.input('text', 'sitekey (bukan URL, bukan token)');
  const inAksi = T.input('text', 'action / pageAction (untuk reCAPTCHA v3, opsional)');
  const cekIngat = T.el('<label style="display:flex;gap:8px;align-items:center;font-size:13px;margin:6px 0"><input type="checkbox"> simpan API key di perangkat ini</label>');
  const inRelay = T.input('url', 'relay (wajib untuk 2captcha)');
  const status = T.el('<div class="hint" style="margin:6px 0 0;white-space:pre-line" aria-live="polite"></div>');
  const box = T.out();
  const btn = T.btn('Minta token', jalan, true);

  try {
    inRelay.value = localStorage.getItem(RELAY_KEY) || '';
    const simpan = localStorage.getItem(KUNCI_KEY);
    if (simpan) { inKunci.value = simpan; cekIngat.querySelector('input').checked = true; }
  } catch (e) { /* storage penuh */ }

  function nyimpen() {
    try {
      if (cekIngat.querySelector('input').checked) localStorage.setItem(KUNCI_KEY, inKunci.value.trim());
      else localStorage.removeItem(KUNCI_KEY);
      localStorage.setItem(RELAY_KEY, inRelay.value.trim());
    } catch (e) { /* penuh */ }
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

  /* 2captcha: form-urlencoded, tanpa CORS -> lewat relay (method=POST). */
  async function lewatRelay(dasar, isi) {
    const r = inRelay.value.trim().replace(/\/+$/, '');
    if (!r) return { ok: false, pesan: 'relay kosong — isi dulu untuk 2captcha' };
    const badan = new URLSearchParams(isi).toString();
    const url = r + '?url=' + encodeURIComponent(dasar) + '&method=POST&body=' + encodeURIComponent(badan);
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 30000);
    try {
      const res = await fetch(url, { signal: c.signal });
      const teks = await res.text();
      clearTimeout(t);
      let data = null;
      try { data = JSON.parse(teks); } catch (e) { data = null; }
      return { ok: res.ok, status: res.status, teks, data };
    } catch (e) {
      clearTimeout(t);
      return { ok: false, pesan: e && e.name === 'AbortError' ? 'timeout' : 'gagal konek' };
    }
  }

  const tidur = (ms) => new Promise((r) => setTimeout(r, ms));

  async function jalan() {
    const penyedia = inPenyedia.value;
    const kunci = inKunci.value.trim();
    const jenis = inJenis.value;
    const url = inUrl.value.trim();
    const sitekey = inSitekey.value.trim();
    if (!kunci) { T.notice(box, T.esc('API key solver belum diisi.'), 'error'); return; }
    if (!/^https?:\/\//i.test(url)) { T.notice(box, T.esc('URL halaman harus diawali https://'), 'error'); return; }
    if (!sitekey) { T.notice(box, T.esc('sitekey belum diisi (bukan URL, bukan token).'), 'error'); return; }
    nyimpen();
    btn.disabled = true;
    T.hide(box);
    try {
      if (penyedia === '2captcha') {
        status.textContent = 'Mengirim ke 2captcha lewat relay…';
        const kirim = await lewatRelay('https://2captcha.com/in.php', {
          key: kunci, method: 'turnstile', sitekey, pageurl: url, json: 1,
        });
        const id = kirim.data && kirim.data.status === 1 ? kirim.data.request : null;
        if (!id) {
          T.notice(box, T.esc('2captcha menolak: ' + (kirim.data && kirim.data.request ? kirim.data.request : (kirim.pesan || 'tanpa jawaban'))), 'error');
          status.textContent = '';
          return;
        }
        status.textContent = 'ID tugas ' + id + ' — menunggu token…';
        for (let i = 0; i < 40; i++) {
          await tidur(3000);
          const cek = await lewatRelay('https://2captcha.com/res.php', { key: kunci, action: 'get', id, json: 1 });
          if (cek.data && cek.data.status === 1) { tampil(cek.data.request, '2captcha', i * 3); return; }
          status.textContent = 'Menunggu… ' + ((i + 1) * 3) + ' detik';
        }
        T.notice(box, T.esc('Token belum keluar setelah 120 detik. Coba lagi atau ganti penyedia.'), 'error');
        return;
      }

      const dasar = penyedia === 'yescaptcha' ? 'https://api.yescaptcha.com' : 'https://api.capsolver.com';
      const badan = {
        clientKey: kunci,
        task: {
          type: jenis,
          websiteURL: url,
          websiteKey: sitekey,
          ...(inAksi.value.trim() ? { pageAction: inAksi.value.trim() } : {}),
        },
      };
      status.textContent = 'Membuat tugas di ' + penyedia + '…';
      const buat = await kirimJson(dasar + '/createTask', badan);
      if (!buat.data || buat.data.errorId) {
        T.notice(box, T.esc(penyedia + ' menolak: ' + (buat.data && (buat.data.errorDescription || buat.data.errorCode) || buat.pesan || 'tanpa jawaban')), 'error');
        status.textContent = '';
        return;
      }
      const id = buat.data.taskId;
      status.textContent = 'Tugas ' + id + ' dibuat — menunggu token…';
      for (let i = 0; i < 40; i++) {
        await tidur(3000);
        const cek = await kirimJson(dasar + '/getTaskResult', { clientKey: kunci, taskId: id });
        const d = cek.data || {};
        if (d.status === 'ready') {
          const tok = d.solution && (d.solution.token || d.solution.gRecaptchaResponse || d.solution.text);
          if (tok) { tampil(tok, penyedia, (i + 1) * 3); return; }
        }
        if (d.errorId) {
          T.notice(box, T.esc('Gagal: ' + (d.errorDescription || d.errorCode)), 'error');
          return;
        }
        status.textContent = 'Menunggu… ' + ((i + 1) * 3) + ' detik';
      }
      T.notice(box, T.esc('Token belum keluar setelah 120 detik.'), 'error');
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
      status.textContent = '';
    } finally {
      btn.disabled = false;
    }
  }

  function tampil(token, penyedia, detik) {
    status.textContent = 'Selesai dalam ' + detik + ' detik lewat ' + penyedia + '.';
    T.show(box, '');
    box.appendChild(T.calcResult({
      big: String(token).slice(0, 24) + '…',
      label: 'Token captcha dari ' + penyedia,
      rows: [
        ['Panjang token', String(token).length + ' karakter'],
        ['Jenis', inJenis.value],
        ['Halaman', inUrl.value.slice(0, 60)],
      ],
      explain: 'Token ini punya masa berlaku singkat (biasanya ±120 detik) dan terikat pada sitekey + halaman. Tempel ke field yang diminta form target.',
      note: 'Tool ini tidak mengirim token ke mana pun. Untuk halaman bicolink/safelink yang memakai Turnstile, token dipakai halaman itu sendiri — jadi cara pakainya lewat browser, bukan di sini.',
    }));
    box.appendChild(T.el('<pre class="pre" style="white-space:pre-wrap;word-break:break-all;font-size:12px;margin-top:10px">' + T.esc(token) + '</pre>'));
    box.appendChild(T.row(T.copyBtn(() => token, 'Salin token')));
  }

  root.appendChild(T.row(btn));
  root.appendChild(status);
  root.appendChild(T.field('Penyedia', inPenyedia, 'Capsolver & YesCaptcha bisa langsung dari browser. 2captcha butuh relay.'));
  root.appendChild(T.field('API key', inKunci, 'Key berbayar milikmu. Kalau tidak dicentang, hanya dipakai di sesi ini.'));
  root.appendChild(T.field('Jenis captcha', inJenis, 'Turnstile untuk bicolink/safelink; reCAPTCHA untuk banyak situs lain.'));
  root.appendChild(T.field('URL halaman', inUrl, 'Halaman yang menampilkan captcha — bukan URL API.'));
  root.appendChild(T.field('sitekey', inSitekey, 'Ambil dari atribut data-sitekey di HTML halaman target.'));
  root.appendChild(T.field('action (v3)', inAksi, 'Opsional. Beberapa situs memakai pageAction khusus.'));
  root.appendChild(T.field('Relay', inRelay, 'Hanya dipakai jalur 2captcha.'));
  root.appendChild(cekIngat);
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Batas jujur: solver menyelesaikan captcha di sisi mereka, tapi halaman target tetap harus dijalankan di browser lu untuk memakai tokennya. Tool ini memberi token, bukan menembus halaman.</p>'));
}
