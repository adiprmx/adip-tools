import { h as T } from '../../core.js';

/* ============================================================
   web-cloner — kloning situs + profiling stack.

   Prinsip kejujuran yang dipegang:
   - Semua pengambilan lewat relay milik pengguna sendiri (CORS).
   - Header asli dibaca dari relay (X-Relay-Info), bukan ditebak.
   - Dua tingkat keyakinan: "pasti" (header/DNS/file nyata) dan
     "petunjuk" (pola di HTML/CSS). Keduanya ditampilkan berbeda.
   - Aset yang gagal dicatat lengkap dengan alasannya, bukan disembunyikan.
   - Tidak ada klaim "100%" tanpa bukti per aset.

   Batas nyata: HTML diambil mentah dari server, jadi SPA yang render
   di klien hanya memberi shell + bundle, bukan DOM hasil render.
   ============================================================ */

export const meta = {
  id: 'web-cloner',
  name: 'Web Cloner',
  cat: 'redteam',
  icon: '🧬',
  desc: 'Kloning situs lewat relay + baca stack, framework, CDN, dan pembayaran yang dipakai.',
  keywords: 'clone,kloning,mirror,scrape,stack,fingerprint,framework,relay,redteam',
  since: '6.23.0',
  online: true,
};

const RELAY_KEY = 'osint.relay';
const BATAS_ASET = 160;
const PARALEL = 5;
const TEKS = /\.(html?|css|js|mjs|json|svg|txt|xml|map)$/i;
const LEWATI = /^(data:|blob:|javascript:|mailto:|tel:|#)/i;

function absolut(dasar, href) {
  try { return new URL(href, dasar).toString(); } catch (e) { return null; }
}

function namaAman(url, dasar) {
  let u;
  try { u = new URL(url); } catch (e) { return null; }
  let host = u.hostname;
  const samaHost = dasar && u.hostname === new URL(dasar).hostname;
  let path = decodeURIComponent(u.pathname);
  if (path.endsWith('/') || path === '') path += 'index.html';
  path = path.replace(/^\/+/, '');
  if (!/\.[a-z0-9]{1,5}$/i.test(path)) path += '.bin';
  const pre = samaHost ? '' : '_ext/' + host.replace(/[^a-z0-9.-]/gi, '') + '/';
  return pre + path.replace(/[^A-Za-z0-9._/-]/g, '_').slice(0, 180);
}

export function render(root) {
  const inUrl = T.input('url', 'https://contoh.com');
  const inRelay = T.input('url', 'https://osint-relay.nama.workers.dev');
  const cek = {};
  const wadahCek = T.el('<div style="display:flex;flex-wrap:wrap;gap:10px;margin:6px 0"></div>');
  [['css', 'ikut CSS (@import, font)', true], ['js', 'unduh JS', true], ['img', 'gambar & ikon', true], ['font', 'font', true], ['single', 'mode satu file (inline base64)', false]].forEach(([k, label, awal]) => {
    cek[k] = awal;
    const l = T.el('<label style="display:flex;gap:6px;align-items:center;font-size:12.5px"><input type="checkbox"' + (awal ? ' checked' : '') + '> ' + label + '</label>');
    l.querySelector('input').addEventListener('change', (e) => { cek[k] = e.target.checked; });
    wadahCek.appendChild(l);
  });
  const inBatas = T.input('number', '60');
  inBatas.value = '60';
  const status = T.el('<div class="hint" style="margin:6px 0 0;white-space:pre-line" aria-live="polite"></div>');
  const box = T.out();
  const btn = T.btn('Kloning + profil', jalan, true);
  let berkas = [];
  let laporan = null;

  function relay() {
    const v = inRelay.value.trim() || (localStorage.getItem(RELAY_KEY) || '');
    return v ? v.replace(/\/+$/, '') : null;
  }

  async function ambilAset(url) {
    const r = relay();
    if (!r) return { ok: false, pesan: 'relay kosong' };
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 15000);
    try {
      const kerja = (async () => {
        const res = await fetch(r + '?url=' + encodeURIComponent(url), { signal: c.signal });
        const buf = new Uint8Array(await res.arrayBuffer());
        return { res, buf };
      })();
      const res = await Promise.race([
        kerja,
        new Promise((_, tolak) => setTimeout(() => tolak(Object.assign(new Error('timeout'), { nama: 'timeout' })), 14000)),
      ]).catch((e) => { c.abort(); throw e; });
      const buf = res.buf;
      const info = res.res.headers.get('X-Relay-Info') || '';
      let header = null;
      if (info) { try { header = JSON.parse(decodeURIComponent(info)); } catch (e) { header = null; } }
      clearTimeout(t);
      return { ok: res.res.ok, status: res.res.status, buf, header, ctype: res.res.headers.get('content-type') || '' };
    } catch (e) {
      clearTimeout(t);
      return { ok: false, status: 0, pesan: (e && (e.name === 'AbortError' || e.nama === 'timeout')) ? 'timeout' : 'gagal konek' };
    }
  }

  /* ---------------- deteksi stack ---------------- */

  function profil(html, hdr, url) {
    const pasti = [];
    const petunjuk = [];
    const H = (k) => (hdr && (hdr[k] || hdr[k.toLowerCase()])) || '';
    const server = H('server');
    const powered = H('x-powered-by');
    if (server) pasti.push(['Server', server]);
    if (powered) pasti.push(['X-Powered-By', powered]);
    if (H('x-vercel-id') || H('x-vercel-cache')) pasti.push(['Hosting', 'Vercel']);
    if (H('cf-ray') || /cloudflare/i.test(server)) pasti.push(['CDN / WAF', 'Cloudflare']);
    if (H('x-azure-ref')) pasti.push(['Hosting', 'Azure']);
    if (H('x-amz-cf-id')) pasti.push(['CDN', 'AWS CloudFront']);
    if (H('x-fastly-request-id')) pasti.push(['CDN', 'Fastly']);
    if (H('x-github-request-id')) pasti.push(['Hosting', 'GitHub']);
    if (H('x-nf-request-id')) pasti.push(['Hosting', 'Netlify']);
    if (H('x-render-origin-server')) pasti.push(['Hosting', 'Render']);
    if (H('x-railway-request-id')) pasti.push(['Hosting', 'Railway']);
    if (/netlify/i.test(server)) pasti.push(['Hosting', 'Netlify']);
    if (/nginx/i.test(server)) pasti.push(['Web server', 'nginx' + (/([\d.]+)/.test(server) ? ' ' + server.match(/([\d.]+)/)[1] : '')]);
    if (/apache/i.test(server)) pasti.push(['Web server', 'Apache']);
    if (/envoy/i.test(server)) pasti.push(['Proxy', 'Envoy']);
    if (/gunicorn|uvicorn|werkzeug/i.test(server)) pasti.push(['App server', server]);
    if (H('x-drupal-cache') || H('x-drupal-dynamic-cache')) pasti.push(['CMS', 'Drupal']);
    if (H('x-laravel-cache') || H('x-powered-by') === 'PHP') pasti.push(['Backend', 'PHP']);
    if (H('x-shopify-stage')) pasti.push(['CMS', 'Shopify']);
    if (H('x-wix-request-id')) pasti.push(['CMS', 'Wix']);
    if (H('x-sucuri-id')) pasti.push(['WAF', 'Sucuri']);
    if (H('x-cache') && /cloudfront/i.test(H('x-cache'))) pasti.push(['CDN', 'CloudFront']);

    const gen = /<meta[^>]+name=["']generator["'][^>]+content=["']([^"']+)/i.exec(html);
    if (gen) pasti.push(['Generator', gen[1].slice(0, 80)]);

    const pola = [
      [/\/_next\/static\//i, 'Next.js', 'bundel /_next/static/'],
      [/__NEXT_DATA__/i, 'Next.js (pages/app router)', 'blob __NEXT_DATA__'],
      [/\/_nuxt\/|__NUXT__/i, 'Nuxt', 'bundel /_nuxt/'],
      [/data-v-[0-9a-f]{8}|vue\.runtime|__VUE__/i, 'Vue', 'atribut data-v-*'],
      [/__SVELTEKIT|svelte-[0-9a-z]+\.js|data-svelte-h/i, 'SvelteKit', 'penanda svelte'],
      [/astro-island|astro\.config|data-astro/i, 'Astro', 'astro-island'],
      [/_app-[a-f0-9]+\.js|__GATSBY/i, 'Gatsby', 'bundel _app-'],
      [/ng-version=["']([\d.]+)|angular\.min\.js/i, 'Angular', 'atribut ng-version'],
      [/react-dom|data-reactroot|__REACT_DEVTOOLS/i, 'React', 'react-dom'],
      [/wp-content|wp-includes|\?ver=[\d.]+/i, 'WordPress', 'wp-content / ?ver='],
      [/\/sites\/default\/files|Drupal\.settings/i, 'Drupal', 'sites/default/files'],
      [/cdn\.shopify\.com|Shopify\.theme/i, 'Shopify', 'cdn.shopify.com'],
      [/static\.parastorage\.com/i, 'Wix', 'parastorage'],
      [/squarespace\.com|static1\.squarespace/i, 'Squarespace', 'squarespace CDN'],
      [/webflow\.(js|css)|w-nav|w-container/i, 'Webflow', 'kelas w-nav/w-container'],
      [/laravel|csrf-token.*content=["'][A-Za-z0-9]{40}/i, 'Laravel', 'csrf-token 40 char'],
      [/__django|csrfmiddlewaretoken/i, 'Django', 'csrfmiddlewaretoken'],
      [/action_dispatch|rails-ujs|csrf-token/i, 'Ruby on Rails', 'rails-ujs / csrf-token'],
      [/phoenix|_csrf_token.*phoenix/i, 'Phoenix', 'phoenix token'],
      [/tailwind|class="[^"]*\b(flex|grid|items-center|justify-between|px-\d|mt-\d|text-\d?xl)\b[^"]*"/i, 'Tailwind CSS', 'kelas utilitas Tailwind'],
      [/bootstrap(\.min)?\.css|class="[^"]*\b(container|row|col-(sm|md|lg)-\d+)\b/i, 'Bootstrap', 'kelas grid Bootstrap'],
      [/mui-|MuiBox-root|emotion-/i, 'MUI / Emotion', 'kelas mui-/emotion-'],
      [/chakra-|--chakra-/i, 'Chakra UI', 'kelas chakra-'],
      [/ant-btn|ant-layout|antd/i, 'Ant Design', 'kelas ant-*'],
      [/cdn\.jsdelivr\.net|unpkg\.com/i, 'CDN JS publik', 'jsdelivr/unpkg'],
      [/googletagmanager\.com\/gtm\.js|GTM-[A-Z0-9]{6,}/i, 'Google Tag Manager', 'GTM-'],
      [/gtag\('config'|googletagmanager\.com\/gtag/i, 'Google Analytics 4', 'gtag'],
      [/connect\.facebook\.net|fbq\('init'/i, 'Meta Pixel', 'fbq'],
      [/static\.hotjar\.com|hj\(/i, 'Hotjar', 'hj'],
      [/sentry\.io|Sentry\.init/i, 'Sentry', 'Sentry.init'],
      [/recaptcha\/api|grecaptcha/i, 'reCAPTCHA', 'grecaptcha'],
      [/hcaptcha\.com/i, 'hCaptcha', 'hcaptcha'],
      [/turnstile|challenges\.cloudflare\.com/i, 'Cloudflare Turnstile', 'turnstile'],
      [/js\.stripe\.com|Stripe\(/i, 'Stripe', 'js.stripe.com'],
      [/app\.midtrans\.com|snap\.js|midtrans/i, 'Midtrans', 'snap.js'],
      [/xendit\.co|checkout\.xendit/i, 'Xendit', 'xendit'],
      [/duitku|i\.duitku/i, 'Duitku', 'duitku'],
      [/supabase\.co|supabase-js/i, 'Supabase', 'supabase'],
      [/firebase(app)?\.js|firebaseio\.com/i, 'Firebase', 'firebase'],
      [/algolia|docsearch/i, 'Algolia', 'algolia'],
      [/jquery[.-]?([\d.]+)?(\.min)?\.js/i, 'jQuery', 'jquery*.js'],
      [/\/assets\/index-[A-Za-z0-9_-]{8}\.js/i, 'Vite (build)', 'assets/index-<hash>.js'],
      [/\/static\/js\/main\.[a-f0-9]{8}\.js/i, 'Create React App', 'static/js/main.<hash>.js'],
      [/webpackChunk|webpackJsonp|__webpack_require__/i, 'Webpack', 'webpack runtime'],
      [/\/assets\/(index|vendor)-[A-Za-z0-9_-]{6,}\.(js|css)/i, 'Vite/Rollup', 'chunk ber-hash'],
    ];
    pola.forEach(([re, nama, alasan]) => {
      if (re.test(html) && !pasti.some(([, n]) => n === nama) && !petunjuk.some(([, n]) => n === nama)) {
        petunjuk.push([nama, alasan]);
      }
    });
    return { pasti, petunjuk };
  }

  /* ---------------- kloning ---------------- */

  async function jalan() {
    const url = inUrl.value.trim();
    if (!/^https?:\/\//i.test(url)) { T.notice(box, T.esc('URL harus diawali https://'), 'error'); return; }
    if (!relay()) { T.notice(box, T.esc('Isi alamat relay dulu — tanpa relay, CORS memblokir semua aset.'), 'error'); return; }
    try { localStorage.setItem(RELAY_KEY, inRelay.value.trim()); } catch (e) { /* penuh */ }

    btn.disabled = true;
    berkas = [];
    T.hide(box);
    const batasAset = Math.max(5, Math.min(200, Number(inBatas.value) || 60));
    const gagal = [];
    try {
      status.textContent = 'Mengambil dokumen utama…';
      const utama = await ambilAset(url);
      if (!utama.ok) {
        T.notice(box, T.esc('Gagal mengambil halaman: ' + (utama.pesan || ('HTTP ' + utama.status)) + '. Pastikan relay hidup dan situs membalas.'), 'error');
        status.textContent = '';
        return;
      }
      const html = new TextDecoder().decode(utama.buf);
      const prof = profil(html, utama.header, url);

      status.textContent = 'Membaca struktur halaman…';
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const peta = new Map(); // url absolut -> nama lokal
      const daftar = [];      // semua yang dikenali (untuk laporan)
      const antre = [];       // yang masih perlu diunduh
      const sudah = new Set();// yang SUDAH diambil — kunci anti-antrean-menggandakan

      const tambah = (abs, jenis) => {
        if (!abs || LEWATI.test(abs)) return;
        if (peta.has(abs)) return;
        if (daftar.length >= batasAset * 2) return;
        const nama = namaAman(abs, url);
        if (!nama) return;
        peta.set(abs, nama);
        const item = { url: abs, nama, jenis };
        daftar.push(item);
        antre.push(item);
      };

      if (cek.css) {
        doc.querySelectorAll('link[rel~="stylesheet"][href]').forEach((el) => tambah(absolut(url, el.getAttribute('href')), 'css'));
      }
      if (cek.js) {
        doc.querySelectorAll('script[src]').forEach((el) => tambah(absolut(url, el.getAttribute('src')), 'js'));
      }
      if (cek.img) {
        doc.querySelectorAll('img[src]').forEach((el) => tambah(absolut(url, el.getAttribute('src')), 'img'));
        doc.querySelectorAll('img[srcset],source[srcset]').forEach((el) => {
          String(el.getAttribute('srcset') || '').split(',').forEach((bag) => tambah(absolut(url, bag.trim().split(/\s+/)[0]), 'img'));
        });
        doc.querySelectorAll('video[src],audio[src],source[src]').forEach((el) => tambah(absolut(url, el.getAttribute('src')), 'media'));
        doc.querySelectorAll('link[rel~="icon"][href],link[rel="apple-touch-icon"][href],link[rel="manifest"][href]').forEach((el) => tambah(absolut(url, el.getAttribute('href')), 'ikon'));
      }
      if (cek.font) {
        doc.querySelectorAll('link[rel="preload"][as="font"][href]').forEach((el) => tambah(absolut(url, el.getAttribute('href')), 'font'));
      }

      let selesai = 0;
      let totalDiambil = 0;
      const isiAset = [];

      const kerja = async () => {
        while (antre.length) {
          if (totalDiambil >= batasAset) break;
          const a = antre.shift();
          if (sudah.has(a.url)) continue;
          sudah.add(a.url);
          totalDiambil++;
          status.textContent = 'Mengunduh ' + (++selesai) + '/' + Math.min(antre.length + selesai, daftar.length) + ': ' + a.nama.split('/').pop();
          const r = await ambilAset(a.url);
          if (!r.ok) { gagal.push({ url: a.url, alasan: r.pesan || ('HTTP ' + r.status) }); continue; }
          isiAset.push({ ...a, buf: r.buf, ctype: r.ctype });
          if (a.jenis === 'css' && cek.css) {
            const teks = new TextDecoder().decode(r.buf);
            const dasarCss = a.url;
            const urls = [];
            teks.replace(/@import\s+(?:url\()?["']?([^"')\s]+)/gi, (m, u) => { urls.push(u); return m; });
            teks.replace(/url\(\s*["']?([^"')]+)["']?\s*\)/gi, (m, u) => { urls.push(u); return m; });
            urls.forEach((u) => {
              /* Fragment (#filter, #gradient) dan data: bukan berkas —
                 jangan diunduh, jangan dihitung gagal. */
              if (!u || LEWATI.test(u) || u.startsWith('#')) return;
              const abs = absolut(dasarCss, u);
              if (!abs || LEWATI.test(abs)) return;
              const jenis = /\.(woff2?|ttf|otf|eot)(\?|$)/i.test(abs) ? 'font' : 'img';
              if (jenis === 'font' && !cek.font) return;
              tambah(abs, jenis);
            });
          }
        }
      };
      await Promise.all(Array.from({ length: PARALEL }, kerja));

      /* ---- tulis ulang URL di HTML ---- */
      const gantiPeta = (nilai) => {
        let keluar = String(nilai);
        peta.forEach((lokal, abs) => { if (keluar.includes(abs)) keluar = keluar.split(abs).join(lokal); });
        return keluar;
      };
      doc.querySelectorAll('[href]').forEach((el) => el.setAttribute('href', gantiPeta(el.getAttribute('href'))));
      doc.querySelectorAll('[src]').forEach((el) => el.setAttribute('src', gantiPeta(el.getAttribute('src'))));
      doc.querySelectorAll('[srcset]').forEach((el) => el.setAttribute('srcset', gantiPeta(el.getAttribute('srcset'))));
      let htmlKeluar = '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;

      /* ---- mode satu file ---- */
      if (cek.single) {
        const dataUri = (buf, ctype) => {
          let s = '';
          for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
          return 'data:' + (ctype || 'application/octet-stream') + ';base64,' + btoa(s);
        };
        isiAset.forEach((a) => {
          if (a.jenis === 'css') {
            let css = new TextDecoder().decode(a.buf);
            isiAset.forEach((b) => { if (b.jenis !== 'css') css = css.split(b.nama).join(dataUri(b.buf, b.ctype)); });
            const style = doc.createElement('style');
            style.textContent = css;
            const lama = doc.querySelector('link[href="' + a.nama + '"]');
            if (lama) lama.replaceWith(style); else doc.head.appendChild(style);
          }
        });
        doc.querySelectorAll('[src],[href]').forEach((el) => {
          const v = el.getAttribute('src') || el.getAttribute('href') || '';
          const d = isiAset.find((x) => x.nama === v);
          if (d) el.setAttribute(el.hasAttribute('src') ? 'src' : 'href', dataUri(d.buf, d.ctype));
        });
        htmlKeluar = '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;
        berkas = [{ name: 'index.html', data: htmlKeluar }];
      } else {
        berkas = [{ name: 'index.html', data: htmlKeluar }];
        isiAset.forEach((a) => berkas.push({ name: a.nama, data: a.buf }));
      }

      /* ---- laporan ---- */
      laporan = { url, waktu: new Date().toISOString(), profil: prof, jumlahAset: berkas.length, gagal };
      T.show(box, '');

      const ringkas = (arr) => arr.map(([n, v]) => [n, v]);
      box.appendChild(T.calcResult({
        big: prof.pasti[0] ? prof.pasti[0][1] : (prof.petunjuk[0] ? prof.petunjuk[0][0] : 'tidak diketahui'),
        label: 'Stack utama menurut bukti terkuat',
        rows: ringkas(prof.pasti),
        explain: prof.petunjuk.length
          ? 'Petunjuk tambahan (bisa salah, dari pola HTML): ' + prof.petunjuk.slice(0, 6).map(([n]) => n).join(', ') + '.'
          : 'Tidak ada pola HTML yang menambah dugaan lain.',
        note: 'Baris di atas hanya berisi bukti kuat: header HTTP asli dari server, atau meta generator. Dugaan dari pola HTML ditampilkan terpisah supaya tidak dicampur.',
      }));

      const grid = T.el('<div style="margin-top:12px"></div>');
      grid.innerHTML = '<div style="font-weight:700;font-size:13px;margin-bottom:6px">Petunjuk (tingkat keyakinan lebih rendah)</div>'
        + (prof.petunjuk.length
          ? prof.petunjuk.map(([n, a]) => '<div style="display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px solid var(--line);font-size:12px">'
            + '<span>' + T.esc(n) + '</span><span class="hint" style="flex:none;max-width:50%;text-align:right">' + T.esc(a) + '</span></div>').join('')
          : '<div class="hint">tidak ada</div>');
      box.appendChild(grid);

      box.appendChild(T.el('<p class="hint" style="margin-top:10px;line-height:1.6">Aset: ' + isiAset.length + ' berhasil, ' + gagal.length + ' gagal'
        + (daftar.length > batasAset ? ' (dibatasi ' + batasAset + ' dari ' + daftar.length + ' yang ditemukan)' : '') + '.'));

      if (gagal.length) {
        const g = T.el('<details style="margin-top:8px"><summary style="cursor:pointer;font-size:12.5px;font-weight:650">Aset gagal (' + gagal.length + ')</summary></details>');
        const isi = T.el('<div style="padding-top:6px"></div>');
        isi.innerHTML = gagal.slice(0, 30).map((x) => '<div class="hint" style="padding:3px 0;word-break:break-all">' + T.esc(x.url) + ' — ' + T.esc(x.alasan) + '</div>').join('');
        g.appendChild(isi);
        box.appendChild(g);
      }

      box.appendChild(T.row(
        T.zipBtn('kloning-' + new URL(url).hostname + '.zip', () => berkas, 'Unduh ZIP'),
        T.btn('JSON profil', () => {
          const blob = new Blob([JSON.stringify(laporan, null, 2)], { type: 'application/json' });
          const u = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = u; a.download = 'profil-' + new URL(url).hostname + '.json';
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(u), 3000);
        }),
      ));
      status.textContent = 'Selesai. ' + (cek.single ? 'Mode satu file: semuanya di index.html.' : 'ZIP berisi index.html + aset dengan struktur folder asli.');
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
      status.textContent = '';
    } finally {
      btn.disabled = false;
    }
  }

  let r = '';
  try { r = localStorage.getItem(RELAY_KEY) || ''; } catch (e) { r = ''; }
  inRelay.value = r;
  inUrl.addEventListener('keydown', (e) => { if (e.key === 'Enter') jalan(); });

  root.appendChild(T.row(btn));
  root.appendChild(status);
  root.appendChild(T.field('URL situs', inUrl, 'Harus https:// dan boleh diakses publik.'));
  root.appendChild(T.field('Batas aset', inBatas, 'Makin banyak makin lama. Situs berat (nextjs/wordpress) punya 200+ aset.'));
  root.appendChild(T.field('Relay', inRelay, 'Worker milikmu. Wajib: tanpa ini semua aset diblokir CORS.'));
  root.appendChild(wadahCek);
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Yang diambil: HTML, CSS, gambar, font, dan JS. Path ditulis ulang ke folder lokal. SPA yang render di klien hanya memberi shell + bundel — itu batas teknis, bukan kelalaian tool.</p>'));
}
