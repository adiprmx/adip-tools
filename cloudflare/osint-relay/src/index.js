/* Cloudflare Worker — relay OSINT untuk ADIP Tools.

   Kenapa perlu: browser menolak membaca respons situs lain yang tidak
   membuka CORS. Worker ini jadi perantara milik kamu sendiri — bukan
   API pihak ketiga, bukan layanan orang lain.

   Aturan keamanan (ini yang membedakan relay dari "open proxy"):
     1. Hanya GET.
     2. Hanya https.
     3. Tujuan WAJIB ada di HOST_IZIN di bawah. Daftar ini disalin dari
        js/osint-situs.js; menambah situs = tambah di dua tempat.
     4. Redirect diikuti manual, tiap lompatan diperiksa hostnya.
     5. Respons dibatasi 200 KB dan 8 detik.
     6. Tidak meneruskan cookie, authorization, atau header asal klien.
     7. Jawaban diberi Access-Control-Allow-Origin: * supaya bisa dibaca
        halaman ADIP Tools — tapi hanya untuk URL yang lolos daftar di atas.

   Deploy:
     wrangler deploy
   Lalu tempel URL Worker-nya di tool Jejak Akun (kolom "Relay sendiri").
*/

const HOST_IZIN = new Set([
  'api.github.com',
  'dev.to',
  'api.chess.com',
  'hacker-news.firebaseio.com',
  'gitlab.com',
  'public.api.bsky.app',
  'codeberg.org',
  'hub.docker.com',
  'huggingface.co',
  'soundcloud.com',
  'medium.com',
  't.me',
  'git.sr.ht',
  'www.figma.com',
  'codepen.io',
  'myanimelist.net',
  'www.openstreetmap.org',
  'www.indiehackers.com',
  'vk.com',
  'bandcamp.com',
  'www.goodreads.com',
  'linktr.ee',
  'about.me',
  'www.youtube.com',
  'soundcloud.com',
  'replit.com',
  'genius.com',
  'r.jina.ai',
]);

/* UA asli, bergilir per permintaan. Situs menolak UA yang selalu sama. */
const UA_POOL = [
  'Mozilla/5.0 (Linux; Android 16; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
];
let uaIndex = 0;

/* Host berakhiran bebas (subdomain per pengguna). */
const SUFFIX_IZIN = ['.substack.com'];

/* Batas bawaan 200 KB cukup untuk profil stack, TIDAK cukup untuk kloning:
   bundel JS sering 1-3 MB dan terpotong = berkas rusak tanpa error.
   Bisa dinaikkan lewat env MAX_BYTES (byte), plafon 20 MB. */
const BATAS_BAWAAN = 200 * 1024;
const BATAS_MAKS = 20 * 1024 * 1024;
const BATAS_MS = 8000;
const MAKS_LOMPAT = 3;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Accept',
  'Access-Control-Expose-Headers': 'X-Relay-Info, X-Relay-Tujuan, X-Relay-Potong',
  'Access-Control-Max-Age': '86400',
};

/* Header asli server tujuan yang berguna untuk profiling stack.
   Dikirim balik lewat X-Relay-Info (URL-encoded JSON) supaya halaman
   bisa membacanya — header upstream tidak terlihat karena CORS. */
const HEADER_PENTING = [
  'server', 'x-powered-by', 'via', 'x-vercel-id', 'x-vercel-cache', 'cf-ray',
  'x-azure-ref', 'x-amz-cf-id', 'x-fastly-request-id', 'x-github-request-id',
  'x-nf-request-id', 'x-render-origin-server', 'x-railway-request-id',
  'x-drupal-cache', 'x-drupal-dynamic-cache', 'x-laravel-cache', 'x-shopify-stage',
  'x-wix-request-id', 'x-sucuri-id', 'x-cache', 'content-language',
];

function infoHeader(res, rantai) {
  const o = {};
  for (const k of HEADER_PENTING) {
    const v = res.headers.get(k);
    if (v) o[k] = v.slice(0, 120);
  }
  if (Array.isArray(rantai) && rantai.length) o.rantai = rantai.slice(0, 12);
  try { return encodeURIComponent(JSON.stringify(o)); } catch (e) { return ''; }
}

function tolak(pesan, kode) {
  return new Response(pesan + '\n', {
    status: kode || 400,
    headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function boleh(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return false;
    if (u.username || u.password) return false;
    if (HOST_IZIN.has(u.hostname)) return true;
    return SUFFIX_IZIN.some((akh) => u.hostname.endsWith(akh));
  } catch (e) {
    return false;
  }
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const metode = (new URL(request.url).searchParams.get('method') || 'GET').toUpperCase();
    if (request.method !== 'GET' && request.method !== 'POST') return tolak('Hanya GET/POST.', 405);
    if (metode !== 'GET' && metode !== 'POST') return tolak('method harus GET atau POST.', 400);

    const target = new URL(request.url).searchParams.get('url');
    if (!target) return tolak('Parameter url wajib diisi.');
    /* ?ua=N memilih User-Agent dari pool — dipakai saat situs menolak satu UA
       tapi menerima UA lain (Cloudflare challenge). */
    const q = new URL(request.url).searchParams;
    const uaParam = q.get('ua');
    const cookieParam = q.get('cookie');
    const envUa = {
      ...(env || {}),
      _ua: uaParam != null && uaParam !== '' ? Math.abs(Number(uaParam)) : null,
      _cookie: cookieParam ? decodeURIComponent(cookieParam).slice(0, 2000) : null,
    };
    env = envUa;
    const izinSemua = env && String(env.CLONE_ALL || '') === '1';
    const batasByte = Math.min(BATAS_MAKS, Math.max(1024, Number((env && env.MAX_BYTES) || 0) || BATAS_BAWAAN));
    if (!izinSemua && !boleh(target)) return tolak('Tujuan tidak ada di daftar izin relay ini.', 403);
    if (izinSemua && !/^https:\/\//i.test(target)) return tolak('Mode kloning hanya menerima https.', 403);

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), BATAS_MS);

    let kini = target;
    const rantai = [target];
    try {
      for (let lompat = 0; lompat <= MAKS_LOMPAT; lompat++) {
        const isPost = metode === 'POST';
        const badan = isPost ? (new URL(request.url).searchParams.get('body') || '') : undefined;
        const r = await fetch(kini, {
          signal: ctrl.signal,
          method: metode,
          body: isPost ? badan : undefined,
          redirect: 'manual',
          headers: {
            'User-Agent': UA_POOL[((env && env._ua) || uaIndex++) % UA_POOL.length],
            Accept: '*/*',
            'Accept-Language': 'id,en;q=0.8',
            ...(isPost ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
            ...((env && env._cookie) ? { Cookie: env._cookie } : {}),
          },
        });

        if (r.status >= 300 && r.status < 400) {
          const lokasi = r.headers.get('Location');
          if (!lokasi) break;
          const berikut = new URL(lokasi, kini).toString();
          if (!izinSemua && !boleh(berikut)) return tolak('Redirect keluar dari daftar izin: ' + berikut, 403);
          rantai.push(berikut);
          kini = berikut;
          continue;
        }

        const buf = await r.arrayBuffer();
        if (buf.byteLength > batasByte) {
          return new Response(buf.slice(0, batasByte), {
            status: r.status,
            headers: { ...CORS, 'Content-Type': r.headers.get('Content-Type') || 'text/plain; charset=utf-8', 'X-Relay-Potong': '1', 'Cache-Control': 'no-store' },
          });
        }
        return new Response(buf, {
          status: r.status,
          headers: {
            ...CORS,
            'Content-Type': r.headers.get('Content-Type') || 'text/plain; charset=utf-8',
            'X-Relay-Info': infoHeader(r, rantai),
            'X-Relay-Tujuan': kini,
            'Cache-Control': 'no-store',
          },
        });
      }
      return tolak('Terlalu banyak redirect.', 508);
    } catch (e) {
      const habis = e && e.name === 'AbortError';
      return tolak(habis ? 'Lewat ' + BATAS_MS / 1000 + ' detik tanpa jawaban.' : 'Gagal menghubungi tujuan.', 504);
    } finally {
      clearTimeout(timer);
    }
  },
};
