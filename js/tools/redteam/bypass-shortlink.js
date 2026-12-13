import { h as T } from '../../core.js';
import { laporanMarkdown, unduh } from '../../osint-net.js';
import { kenali, KELAS_INFO, JUMLAH as JUMLAH_SHORTLINK } from '../../shortlink-situs.js';

/* ============================================================
   bypass-shortlink — bongkar tautan pendek berlapis.

   Empat lapis teknik, dicoba berurutan dan hasilnya dilaporkan jujur:
   1. Redirect HTTP   — relay mengikuti 301/302 dan mengirim rantainya.
   2. Meta refresh    — <meta http-equiv="refresh" content="0;url=...">
   3. Script redirect — location.href/assign/replace di JS inline.
   4. Dekoder khusus  — base64 (?s=), ysmm (adf.ly), JSON target, form /go/.
   Kalau semuanya gagal, halaman butuh JS penuh atau captcha — itu
   dinyatakan sebagai "perlu buka manual", bukan dipaksa jadi berhasil.
   ============================================================ */

export const meta = {
  id: 'bypass-shortlink',
  name: 'Bongkar Shortlink',
  cat: 'redteam',
  icon: '🔓',
  desc: 'Buka tautan pendek berlapis: redirect, meta, script, base64, ysmm — dengan rantai hop.',
  keywords: 'shortlink,bypass,pemendek,redirect,ouo,adfly,linkvertise,unshorten,redteam',
  since: '6.23.0',
  online: true,
};

const RELAY_KEY = 'osint.relay';
const MAKS_PUTARAN = 8;
const POLA_SCRIPT = [
  /(?:window\.)?location\.(?:href|replace|assign)\s*[=(]\s*["']([^"']{8,500})["']/i,
  /(?:window\.)?location\s*=\s*["']([^"']{8,500})["']/i,
  /(?:window\.)?open\(\s*["']([^"']{8,500})["']/i,
];
const POLA_JSON = [
  /"(?:url|target|link|destination|redirect)"\s*:\s*"([^"]{8,500})"/i,
  /data-(?:url|href|target)\s*=\s*["']([^"']{8,500})["']/i,
];

function absolut(dasar, u) {
  try { return new URL(u, dasar).toString(); } catch (e) { return null; }
}

function b64(t) {
  try {
    let s = String(t).replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    return atob(s);
  } catch (e) { return null; }
}

/* ysmm milik adf.ly: ambil huruf indeks genap ke depan, ganjil ke belakang,
   base64 decode, lalu XOR 5 per karakter. */
export function dekodeYsmm(ysmm) {
  if (!ysmm || ysmm.length < 20) return null;
  let a = '', b = '';
  for (let i = 0; i < ysmm.length; i++) {
    if (i % 2 === 0) a += ysmm[i];
    else b = ysmm[i] + b;
  }
  const mentah = b64(a + b);
  if (!mentah) return null;
  let hasil = '';
  for (let i = 0; i < mentah.length; i++) hasil += String.fromCharCode(mentah.charCodeAt(i) ^ 5);
  return /^https?:\/\//.test(hasil) ? hasil : null;
}

function dariHtml(html, dasar) {
  const kandidat = [];

  const meta = /<meta[^>]+http-equiv=["']refresh["'][^>]+content=["'][^"']*url=([^"'>\s]+)/i.exec(html);
  if (meta) kandidat.push({ url: absolut(dasar, meta[1]), cara: 'meta refresh' });

  for (const re of POLA_SCRIPT) {
    const m = re.exec(html);
    if (m) { kandidat.push({ url: absolut(dasar, m[1]), cara: 'script location' }); break; }
  }

  const ysmm = /var\s+ysmm\s*=\s*['"]([A-Za-z0-9+/=_-]{20,})['"]/i.exec(html);
  if (ysmm) {
    const u = dekodeYsmm(ysmm[1]);
    if (u) kandidat.push({ url: u, cara: 'adf.ly ysmm' });
  }

  const formGo = /<form[^>]+action=["']([^"']+)["'][^>]*>[\s\S]{0,400}?name=["'](?:id|link|url|v|data)["'][^>]+value=["']([^"']{8,500})["']/i.exec(html);
  if (formGo) kandidat.push({ url: absolut(dasar, formGo[2].startsWith('http') ? formGo[2] : formGo[1] + '?' + formGo[2]), cara: 'form /go/' });

  for (const re of POLA_JSON) {
    const m = re.exec(html);
    if (m) { kandidat.push({ url: absolut(dasar, m[1].replace(/\\\//g, '/')), cara: 'JSON/data-attr' }); break; }
  }

  /* ouo.io menyisipkan target sebagai base64 di parameter s= */
  try {
    const u = new URL(dasar);
    const s = u.searchParams.get('s');
    if (s) {
      const d = b64(s);
      if (d && /^https?:\/\//.test(d)) kandidat.push({ url: d, cara: 'base64 ?s=' });
    }
  } catch (e) { /* bukan URL sah */ }

  /* Banyak pemendek memakai halaman perantara: "link asli ada di bawah".
     Ambil anchor eksternal, beri skor dari kelas/atribut/teks — bukan asal
     tautan pertama, karena halaman itu juga penuh iklan dan menu. */
  const hostDasar = (() => { try { return new URL(dasar).hostname; } catch (e) { return ''; } })();
  const jangkar = [];
  const reA = /<a\b([^>]*)>([\s\S]{0,160}?)<\/a>/gi;
  let ma;
  while ((ma = reA.exec(html)) !== null) {
    const atr = ma[1] || '';
    const isi = (ma[2] || '').replace(/<[^>]+>/g, '').trim();
    const href = /href\s*=\s*["']([^"']+)["']/i.exec(atr);
    if (!href) continue;
    const abs = absolut(dasar, href[1]);
    if (!abs || !/^https?:\/\//i.test(abs)) continue;
    let host = '';
    try { host = new URL(abs).hostname; } catch (e) { continue; }
    if (host === hostDasar) continue;
    let skor = 0;
    if (/biglink|redirect|continue|lanjut|go-link|btn-go|external/i.test(atr)) skor += 3;
    if (isi && isi.replace(/\s+/g, '') === abs.replace(/\s+/g, '')) skor += 2;
    if (/^example\./i.test(host)) skor += 0;
    if (skor > 0) jangkar.push({ url: abs, cara: 'tautan perantara', skor });
  }
  if (jangkar.length) {
    jangkar.sort((a, b) => b.skor - a.skor);
    kandidat.push(jangkar[0]);
  }

  const bersih = kandidat.filter((k) => k.url && /^https?:\/\//i.test(k.url));
  const unik = [];
  const lihat = new Set();
  bersih.forEach((k) => { if (!lihat.has(k.url)) { lihat.add(k.url); unik.push(k); } });
  return unik;
}

export function render(root) {
  const inUrl = T.input('url', 'https://s.id/xxxxx atau tautan pendek lain');
  const inRelay = T.input('url', 'https://osint-relay.nama.workers.dev');
  const status = T.el('<div class="hint" style="margin:6px 0 0;white-space:pre-line" aria-live="polite"></div>');
  const box = T.out();
  const btn = T.btn('Bongkar', jalan, true);
  let hasil = null;

  function relay() {
    const v = inRelay.value.trim() || (localStorage.getItem(RELAY_KEY) || '');
    return v ? v.replace(/\/+$/, '') : null;
  }

  async function ambil(url) {
    const r = relay();
    if (!r) return { ok: false, pesan: 'relay kosong' };
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 20000);
    try {
      const res = await fetch(r + '?url=' + encodeURIComponent(url), { signal: c.signal });
      const teks = await res.text();
      const info = res.headers.get('X-Relay-Info') || '';
      let hdr = null;
      if (info) { try { hdr = JSON.parse(decodeURIComponent(info)); } catch (e) { hdr = null; } }
      clearTimeout(t);
      return { ok: res.ok, status: res.status, teks, hdr };
    } catch (e) {
      clearTimeout(t);
      return { ok: false, pesan: e && e.name === 'AbortError' ? 'timeout' : 'gagal konek' };
    }
  }

  async function jalan() {
    const awal = inUrl.value.trim();
    if (!/^https?:\/\//i.test(awal)) { T.notice(box, T.esc('URL harus diawali https://'), 'error'); return; }
    if (!relay()) { T.notice(box, T.esc('Isi relay dulu. Tanpa relay, CORS memblokir semua.'), 'error'); return; }
    try { localStorage.setItem(RELAY_KEY, inRelay.value.trim()); } catch (e) { /* penuh */ }

    btn.disabled = true;
    T.hide(box);
    const host = (() => { try { return new URL(awal).hostname; } catch (e) { return ''; } })();
    const info = kenali(host);
    const hop = [];
    let kini = awal;
    let selesai = false;
    try {
      for (let putaran = 0; putaran < MAKS_PUTARAN; putaran++) {
        status.textContent = 'Putaran ' + (putaran + 1) + ': ' + kini.slice(0, 60);
        const r = await ambil(kini);
        /* 403/503 bukan alasan menyerah: dicoba lewat render server-side dulu
           di bawah. Baru dinyatakan gagal kalau jalur kedua juga kosong. */
        const bolehJina = !r.ok;

        const rantai = (r.hdr && Array.isArray(r.hdr.rantai)) ? r.hdr.rantai : [];
        rantai.forEach((u) => {
          if (u && u !== kini && !hop.some((x) => x.ke === u)) hop.push({ dari: hop.length ? hop[hop.length - 1].ke : kini, ke: u, cara: 'redirect HTTP', status: 301 });
        });
        const sesudahRedirect = rantai.length ? rantai[rantai.length - 1] : kini;
        if (sesudahRedirect !== kini) { kini = sesudahRedirect; hop.push({ dari: kini, ke: kini, cara: 'redirect HTML', status: 200 }); }

        let html = r.teks || '';
        let caraHop = '';

        /* Jalur kedua: kalau relay dihentikan Cloudflare/403, kirim lewat
           r.jina.ai (render server-side milik pihak lain). Dia membuka
           halaman itu dari IP-nya sendiri dan menuliskan URL akhirnya. */
        const kenaChallenge = bolehJina || /Just a moment|challenge-platform|cf-browser-verification/i.test(html);
        if (kenaChallenge) {
          status.textContent = 'Cloudflare di jalur langsung — coba render server-side…';
          const j = await ambil('https://r.jina.ai/' + kini);
          if (j.ok && j.teks) {
            const mFinal = /^Final URL:\s*(\S+)/im.exec(j.teks) || /^URL Source:\s*(\S+)/im.exec(j.teks);
            const target = mFinal ? mFinal[1].trim() : null;
            if (target && target !== kini) {
              hop.push({ dari: kini, ke: target, cara: 'render server-side', status: 200 });
              kini = target;
              caraHop = 'render server-side';
              if (!/short|ouo|adf|linkvertise|shrink|exe\.io|tl\.|clk|sfl|mboost|bit\.ly|tinyurl|is\.gd|s\.id/i.test(target)) { selesai = true; break; }
              continue;
            }
            html = j.teks;
          } else if (!r.ok) {
            hop.push({ dari: kini, ke: null, cara: 'gagal', status: r.status || 0, pesan: r.pesan || (j.pesan || 'jalur kedua gagal') });
            break;
          }
        }

        if (!r.ok && !html) { hop.push({ dari: kini, ke: null, cara: 'gagal', status: 0, pesan: r.pesan }); break; }

        const kandidat = dariHtml(html, kini);
        if (!kandidat.length) { selesai = true; break; }

        const target = kandidat[0];
        hop.push({ dari: kini, ke: target.url, cara: caraHop || target.cara, status: 200 });
        kini = target.url;

        /* kalau target sudah bukan halaman pembuka, berhenti setelah satu cek */
        if (!/short|ouo|adf|linkvertise|shrink|exe\.io|tl\.|clk|sfl|mboost|bit\.ly|tinyurl|is\.gd|s\.id/i.test(target.url)) { selesai = true; break; }
      }

      const akhir = kini;
      const asli = akhir !== awal;
      hasil = { awal, akhir, hop, waktu: new Date().toISOString() };

      T.show(box, '');
      box.appendChild(T.calcResult({
        big: asli ? 'Terbongkar' : 'Tidak berubah',
        label: asli ? 'Tujuan akhir ditemukan' : 'Tidak ada lapisan yang bisa dibuka otomatis',
        rows: [
          ['Asal', awal.slice(0, 70)],
          ['Akhir', akhir.slice(0, 70)],
          ['Jumlah lapisan', String(hop.filter((x) => x.ke && x.ke !== x.dari).length)],
          ['Metode terakhir', hop.length ? (hop[hop.length - 1].cara || '-') : '-'],
          ['Dikenali', info ? (info.nama + ' · kelas ' + info.kelas) : 'domain tidak ada di basis data'],
          ['Peluang', info ? (KELAS_INFO[info.kelas].peluang + ' — ' + KELAS_INFO[info.kelas].cara) : '-'],
        ],
        explain: asli ? 'Rantai dibuka berlapis: redirect HTTP dulu, lalu meta/script/dekoder kalau halaman memakai JS.' : 'Halaman mungkin butuh JS penuh, timer, atau captcha. Itu batas nyata tool di browser.',
        note: 'Kalau berhenti di halaman dengan hitungan detik atau captcha, buka manual dan tempel URL tujuannya ke sini lagi untuk lanjut membongkar.',
      }));

      const rantaiEl = T.el('<div style="margin-top:12px"></div>');
      rantaiEl.innerHTML = '<div style="font-weight:700;font-size:13px;margin-bottom:6px">Rantai (' + hop.length + ')</div>'
        + hop.map((x, i) => '<div style="padding:6px 0;border-bottom:1px solid var(--line);font-size:12px;line-height:1.5">'
          + '<b>' + (i + 1) + '.</b> <span class="hint">' + T.esc(x.cara || '-') + '</span>'
          + '<div style="word-break:break-all">' + T.esc(x.ke || x.pesan || '-') + '</div></div>').join('');
      box.appendChild(rantaiEl);

      box.appendChild(T.row(
        T.copyBtn(() => akhir, 'Salin tujuan akhir'),
        T.el('<a class="btn" href="' + T.esc(akhir) + '" target="_blank" rel="noopener">Buka tujuan ↗</a>'),
      ));
      status.textContent = selesai ? 'Selesai.' : 'Berhenti setelah ' + MAKS_PUTARAN + ' putaran (batas keamanan).';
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
  root.appendChild(T.field('Tautan pendek', inUrl, 'Tempel apa adanya, termasuk https://.'));
  root.appendChild(T.field('Relay', inRelay, 'Worker sendiri. Aktifkan CLONE_ALL=1 supaya bisa mengikuti redirect ke domain mana pun.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Basis data: ' + JUMLAH_SHORTLINK + ' domain (global, Indonesia, keluarga, wrapper). Urutan teknik: redirect HTTP → meta refresh → script location → ysmm adf.ly → form /go/ → JSON/data-attr → base64 ?s=. Yang gagal tetap dicatat sebagai lapisan yang dilewati.</p>'));
}
