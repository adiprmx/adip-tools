import { h as T } from '../../core.js';
import { laporanMarkdown, unduh } from '../../osint-net.js';
import { kenali, KELAS_INFO, JUMLAH as JUMLAH_SHORTLINK, populerInfo } from '../../shortlink-situs.js';
import { deteksiCaptcha, mintaToken, PENYEDIA as PENYEDIA_CAPTCHA } from '../../osint-captcha.js';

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
  const inSolver = T.select([['', 'tanpa solver']].concat(PENYEDIA_CAPTCHA.map((p) => [p[0], p[1] + ' (solver)'])), '');
  const inKunciSolver = T.input('password', 'API key / URL FlareSolverr (opsional)');
  const inCookie = T.input('text', 'cookie cf_clearance=... (opsional, dari browser sendiri)');
  const status = T.el('<div class="hint" style="margin:6px 0 0;white-space:pre-line" aria-live="polite"></div>');
  const box = T.out();
  const btn = T.btn('Bongkar', jalan, true);
  const taMassal = T.ta(4, 'mode massal: tempel banyak tautan, satu per baris (maks 40)');
  const btnMassal = T.btn('Bongkar semua', massal, false);
  let hasil = null;

  function relay() {
    const v = inRelay.value.trim() || (localStorage.getItem(RELAY_KEY) || '');
    return v ? v.replace(/\/+$/, '') : null;
  }

  async function ambil(url, opsi) {
    const r = relay();
    if (!r) return { ok: false, pesan: 'relay kosong' };
    const ua = opsi && Number.isFinite(opsi.ua) ? '&ua=' + opsi.ua : '';
    const post = opsi && opsi.post ? '&method=POST&body=' + encodeURIComponent(opsi.post) : '';
    const ck = inCookie.value.trim() ? '&cookie=' + encodeURIComponent(inCookie.value.trim()) : '';
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 20000);
    try {
      const res = await fetch(r + '?url=' + encodeURIComponent(url) + ua + post + ck, { signal: c.signal });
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


  /* ---------------- ekstraktor universal ----------------
     Bukan cuma pola redirect: semua URL di teks, base64, dan hex ikut
     dikumpulkan lalu diberi skor. Tujuannya supaya halaman perantara
     yang "menyembunyikan" tujuan dalam bentuk aneh tetap terbaca. */
  function ekstrakUniversal(teks, dasar, hostDasar) {
    const kandidat = [];
    const push = (urlAsal, cara, bonus) => {
      /* Bersihkan ekor markdown/tanda baca: '](', ')', ']', ',', '.', ';'
         Sering muncul karena URL diambil dari teks ber-markdown. */
      let url = String(urlAsal || '');
      if (url.includes('](')) url = url.split('](')[0];
      url = url.replace(/[)\]\}>,.;:'"\s]+$/, '');
      if (!url || !/^https?:\/\//i.test(url)) return;
      let host = '';
      try { host = new URL(url).hostname; } catch (e) { return; }
      if (host === hostDasar) return;
      if (/\.(png|jpe?g|gif|svg|webp|css|js|woff2?|ttf|ico)(\?|$)/i.test(url)) return;
      let skor = bonus || 0;
      skor += 2;
      if (!/^\/$/.test(new URL(url).pathname)) skor += 1;
      if (/short|adf|ouo|shrink|linkvertise|sfile|mboost|clk\.sh|gestyy|gplinks|bini?link|s\.id/i.test(host)) skor -= 4;
      /* Host pengganggu: font/analytics/skema/embed — sering menang skor
         padahal bukan tujuan (kejadian nyata di bicolink: fonts.googleapis). */
      if (/^(fonts\.googleapis|fonts\.gstatic|gstatic|www\.googletagmanager|googletagmanager|google-analytics|www\.google-analytics|schema\.org|www\.youtube|youtube|youtube-nocookie|challenges\.cloudflare|www\.w3\.org|cdnjs\.cloudflare|unpkg|jsdelivr)/i.test(host)) skor -= 8;
      kandidat.push({ url, cara, skor });
    };

    /* a. semua URL mentah */
    (teks.match(/https?:\/\/[^\s"'<>)\\]+/g) || []).slice(0, 120).forEach((u) => push(u, 'URL di teks'));

    /* b. base64 yang berisi http */
    (teks.match(/[A-Za-z0-9+/=_-]{20,400}/g) || []).slice(0, 60).forEach((b) => {
      const d = b64(b);
      if (!d) return;
      const m = /https?:\/\/[^\s"'<>]+/.exec(d);
      if (m) push(m[0], 'base64 tersembunyi');
    });

    /* c. hex yang berisi http */
    (teks.match(/\b[0-9a-fA-F]{20,600}\b/g) || []).slice(0, 40).forEach((h) => {
      if (h.length % 2) return;
      let d = '';
      for (let i = 0; i < h.length; i += 2) d += String.fromCharCode(parseInt(h.substr(i, 2), 16));
      const m = /https?:\/\/[^\s"'<>]+/.exec(d);
      if (m) push(m[0], 'hex tersembunyi');
    });

    /* d. potongan JSON escape */
    (teks.match(/https?:\\\/\\\/[^\s"'<>]+/g) || []).slice(0, 40).forEach((u) => push(u.replace(/\\\//g, '/'), 'JSON escape'));

    const unik = new Map();
    kandidat.forEach((k) => { if (!unik.has(k.url) || unik.get(k.url).skor < k.skor) unik.set(k.url, k); });
    return [...unik.values()].sort((a, b) => b.skor - a.skor);
  }

  /* ---------------- captcha otomatis ----------------
     Deteksi sitekey di HTML yang sudah kita punya, minta token dari
     solver, lalu submit form /go/ dengan token itu. Kalau solver kosong
     atau gagal, alur lama tetap jalan (tidak memblokir). */
  async function cobaCaptcha(html, halaman) {
    if (!inSolver.value || !inKunciSolver.value.trim()) return null;
    const det = deteksiCaptcha(html);
    if (!det.ada || !det.sitekey) return null;
    status.textContent = 'Captcha terdeteksi (' + det.jenis + ') — minta token…';
    const r = await mintaToken({
      penyedia: inSolver.value, kunci: inKunciSolver.value.trim(),
      jenis: det.jenis, halaman, sitekey: det.sitekey, relay: relay(),
      batasDetik: 90,
    });
    if (!r.ok) return { gagal: r.pesan, jenis: det.jenis, sitekey: det.sitekey };
    hopKe.push({ cara: 'captcha ' + det.jenis, hasil: 'token ' + r.token.length + ' char (' + r.detik + 's)' });
    return { token: r.token, field: det.field, jenis: det.jenis, sitekey: det.sitekey };
  }

  /* ---------------- banyak rute ----------------
     Relay (3 UA) -> r.jina.ai (render) -> arsip Wayback.
     Yang mati dicatat, bukan disembunyikan. */
  async function cobaSemuaRute(url) {
    const hasil = [];
    for (let n = 0; n < 3; n++) {
      const r = await ambil(url, { ua: n });
      if (r.ok) { hasil.push({ cara: 'relay ua' + n, teks: r.teks || '', final: null }); break; }
      hasil.push({ cara: 'relay ua' + n + ' (gagal)', teks: r.teks || '', final: null, gagal: true });
    }
    const j = await ambil('https://r.jina.ai/' + url);
    if (j.ok) {
      const teks = j.teks || '';
      const mf = /^Final URL:\s*(\S+)/im.exec(teks) || /^URL Source:\s*(\S+)/im.exec(teks);
      hasil.push({ cara: 'r.jina.ai', teks, final: mf ? mf[1].trim() : null });
    } else {
      hasil.push({ cara: 'r.jina.ai (gagal)', teks: '', final: null, gagal: true });
    }
    const wb = await ambil('https://archive.org/wayback/available?url=' + encodeURIComponent(url));
    if (wb.ok && wb.teks) {
      try {
        const d = JSON.parse(wb.teks);
        const snap = d && d.archived_snapshots && d.archived_snapshots.closest && d.archived_snapshots.closest.url;
        if (snap) {
          const ar = await ambil(snap);
          if (ar.ok) hasil.push({ cara: 'arsip Wayback', teks: ar.teks || '', final: null });
        } else hasil.push({ cara: 'arsip Wayback (kosong)', teks: '', final: null, gagal: true });
      } catch (e) { hasil.push({ cara: 'arsip Wayback (gagal baca)', teks: '', final: null, gagal: true }); }
    }
    return hasil;
  }


  /* Satu tautan, tanpa UI: dipakai mode massal supaya logikanya sama persis
     dengan versi satuan (bukan jalur kedua yang beda perilaku). */
  async function bongkarSatu(awal) {
    let kini = awal;
    const hop = [];
    for (let putaran = 0; putaran < 4; putaran++) {
      const rute = await cobaSemuaRute(kini);
      const hostKini = (() => { try { return new URL(kini).hostname; } catch (e) { return ''; } })();
      const kumpulan = [];
      rute.forEach((r) => {
        if (r.final && r.final !== kini) kumpulan.push({ url: r.final, cara: r.cara, skor: 9 });
        if (r.teks) {
          dariHtml(r.teks, r.final || kini).forEach((k) => kumpulan.push({ url: k.url, cara: k.cara, skor: 6 }));
          ekstrakUniversal(r.teks, r.final || kini, hostKini).forEach((k) => kumpulan.push({ url: k.url, cara: k.cara, skor: k.skor }));
        }
      });
      const peta = new Map();
      kumpulan.forEach((k) => { if (k.url && k.url !== kini && (!peta.has(k.url) || peta.get(k.url).skor < k.skor)) peta.set(k.url, k); });
      const kandidat = [...peta.values()].sort((a, b) => b.skor - a.skor);
      if (!kandidat.length) break;

      let target = kandidat[0];
      if (target.post) {
        const p = await ambil(target.url, { post: target.post });
        if (p.ok && p.teks) {
          const lanjut = dariHtml(p.teks, target.url).concat(ekstrakUniversal(p.teks, target.url, hostKini));
          if (lanjut[0] && lanjut[0].url !== kini) target = { url: lanjut[0].url, cara: 'POST /go/' };
        }
      }
      hop.push({ ke: target.url, cara: target.cara });
      kini = target.url;
      const hostTarget = (() => { try { return new URL(kini).hostname; } catch (e) { return ''; } })();
      if (!/short|ouo|adf\.ly|linkvertise|shrink|exe\.io|mboost|bit\.ly|tinyurl|is\.gd|clck|da\.gd|v\.gd|s\.id|bicolink|gestyy|loot|gplinks|tnlink|tii\.|oii\.|sfile/i.test(hostTarget)) break;
    }
    return { awal, akhir: kini, hop, berubah: kini !== awal };
  }

  /* ---------------- mode massal ---------------- */
  async function massal() {
    const baris = taMassal.value.split(/[\s,]+/).map((x) => x.trim()).filter((x) => /^https?:\/\//i.test(x)).slice(0, 40);
    if (!baris.length) { T.notice(box, T.esc('Tempel minimal satu URL (http/https) di kotak massal.'), 'info'); return; }
    if (!relay()) { T.notice(box, T.esc('Isi relay dulu.'), 'error'); return; }
    btnMassal.disabled = true;
    T.hide(box);
    const hasil = [];
    let i = 0;
    const kerja = async () => {
      while (i < baris.length) {
        const u = baris[i++];
        status.textContent = 'Memproses ' + i + '/' + baris.length + ': ' + u.slice(0, 50);
        const r = await bongkarSatu(u);
        hasil.push(r);
      }
    };
    try {
      await Promise.all([kerja(), kerja()]);
      T.show(box, '');
      const lulus = hasil.filter((h) => h.berubah).length;
      box.appendChild(T.calcResult({
        big: lulus + '/' + hasil.length,
        label: 'Tautan berhasil dibongkar',
        rows: hasil.slice(0, 12).map((h) => [(h.awal.replace(/^https?:\/\//, '')).slice(0, 24), h.berubah ? '✅ ' + h.akhir.slice(0, 46) : '❌ tetap']),
        explain: 'Dijalankan dua sekaligus supaya cepat, tapi tetap menghormati server: tiap tautan hanya 4 putaran.',
        note: 'Hasil bisa disalin sebagai CSV. Yang gagal biasanya captcha/timer — bukan parser.',
      }));
      const t = T.el('<div style="margin-top:10px"></div>');
      t.innerHTML = hasil.map((h) => '<div style="padding:5px 0;border-bottom:1px solid var(--line);font-size:11.5px;word-break:break-all">'
        + '<span class="hint">' + T.esc(h.awal) + '</span><br>→ ' + T.esc(h.akhir) + '</div>').join('');
      box.appendChild(t);
      box.appendChild(T.row(T.copyBtn(() => hasil.map((h) => h.awal + ',' + h.akhir).join('\n'), 'Salin CSV')));
      status.textContent = 'Selesai. ' + lulus + ' berhasil dari ' + hasil.length + '.';
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
    } finally {
      btnMassal.disabled = false;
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
    const hopKe = [];
    let kini = awal;
    let selesai = false;
    try {
      for (let putaran = 0; putaran < MAKS_PUTARAN; putaran++) {
        status.textContent = 'Putaran ' + (putaran + 1) + ': ' + kini.slice(0, 60);
        /* Coba SEMUA rute sekaligus, lalu pilih kandidat terbaik dari
           gabungan hasilnya. Tidak ada rute yang dianggap penentu. */
        const rute = await cobaSemuaRute(kini);
        const hostKini = (() => { try { return new URL(kini).hostname; } catch (e) { return ''; } })();
        const kumpulan = [];
        rute.forEach((r) => {
          if (r.gagal) { hopKe.push({ cara: r.cara, hasil: 'kosong' }); return; }
          hopKe.push({ cara: r.cara, hasil: (r.final ? 'final: ' + r.final : 'teks ' + (r.teks || '').length + ' B') });
          if (r.final && r.final !== kini) kumpulan.push({ url: r.final, cara: r.cara + ' → final URL', skor: 9 });
          if (r.teks) {
            dariHtml(r.teks, r.final || kini).forEach((k) => kumpulan.push({ url: k.url, cara: k.cara, skor: 6 }));
            ekstrakUniversal(r.teks, r.final || kini, hostKini).forEach((k) => kumpulan.push({ url: k.url, cara: k.cara, skor: k.skor }));
          }
        });

        const petaK = new Map();
        kumpulan.forEach((k) => {
          if (!k.url || k.url === kini) return;
          const lamaK = petaK.get(k.url);
          if (!lamaK || lamaK.skor < k.skor) petaK.set(k.url, k);
        });
        const kandidat = [...petaK.values()].sort((a, b) => b.skor - a.skor);
        if (!kandidat.length) { selesai = true; break; }
        let target = kandidat[0];

        /* Kalau halaman punya captcha dan form POST, selesaikan dulu. */
        let tokenCaptcha = null;
        let fieldCaptcha = null;
        {
          const htmlUntukCaptcha = rute.map((x) => x.teks || '').join('\n');
          const cap = await cobaCaptcha(htmlUntukCaptcha, kini);
          if (cap && cap.token) { tokenCaptcha = cap.token; fieldCaptcha = cap.field; }
          else if (cap && cap.gagal) hopKe.push({ cara: 'captcha ' + (cap.jenis || '?'), hasil: 'gagal: ' + String(cap.gagal).slice(0, 50) });
        }
        if (false) {
          const htmlUntukCaptcha = rute.map((x) => x.teks || '').join('\n');
          const cap = await cobaCaptcha(htmlUntukCaptcha, kini);
          if (cap && cap.token) { tokenCaptcha = cap.token; fieldCaptcha = cap.field; }
          else if (cap && cap.gagal) hopKe.push({ cara: 'captcha gagal', hasil: String(cap.gagal).slice(0, 60) });
        }

        /* Kalau kandidat minta POST (form /go/), jalankan POST-nya dulu. */
        if (target.post) {
          status.textContent = 'Mengirim POST ke form /go/…';
          const badanPost = tokenCaptcha && fieldCaptcha
            ? target.post + '&' + fieldCaptcha + '=' + encodeURIComponent(tokenCaptcha)
            : target.post;
          const p = await ambil(target.url, { post: badanPost });
          if (p.ok && p.teks) {
            const lanjut = dariHtml(p.teks, target.url).concat(ekstrakUniversal(p.teks, target.url, hostKini));
            const akhirPost = (() => {
              const mf = /^Final URL:\s*(\S+)/im.exec(p.teks);
              return mf ? mf[1] : null;
            })();
            const pilih = akhirPost ? { url: akhirPost, cara: 'POST /go/ → final' } : lanjut[0];
            if (pilih && pilih.url && pilih.url !== kini) {
              target = { url: pilih.url, cara: 'POST /go/', skor: 10 };
            }
          }
        }
        hop.push({ dari: kini, ke: target.url, cara: target.cara, status: 200 });
        kini = target.url;

        /* kalau target sudah bukan halaman pembuka, berhenti setelah satu cek */
        /* Uji HOST-nya saja. Dulu path ikut diuji, sehingga target seperti
           example.com/uji-shortlink dianggap pemendek dan rantai berlanjut
           ke tautan di dalam halaman tujuan (over-reach). */
        const hostTarget = (() => { try { return new URL(target.url).hostname; } catch (e) { return ''; } })();
        if (!/short|ouo|adf\.ly|linkvertise|shrink|exe\.io|mboost|bit\.ly|tinyurl|is\.gd|clck|da\.gd|v\.gd|s\.id|bicolink|gestyy|loot|gplinks|tnlink|tii\.|oii\.|sfile/i.test(hostTarget)) { selesai = true; break; }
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

      const ruteEl = T.el('<details style="margin-top:8px"><summary style="cursor:pointer;font-size:12.5px;font-weight:650">Rute yang dicoba (' + hopKe.length + ')</summary></details>');
      const isiRute = T.el('<div style="padding-top:6px"></div>');
      isiRute.innerHTML = hopKe.map((h) => '<div class="hint" style="padding:3px 0;word-break:break-all">' + T.esc(h.cara) + ' — ' + T.esc(String(h.hasil).slice(0, 90)) + '</div>').join('');
      ruteEl.appendChild(isiRute);
      box.appendChild(ruteEl);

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
  try {
    r = localStorage.getItem(RELAY_KEY) || '';
    inCookie.value = localStorage.getItem('shortlink.cookie') || '';
  } catch (e) { r = ''; }
  inRelay.value = r;
  inCookie.addEventListener('change', () => {
    try { localStorage.setItem('shortlink.cookie', inCookie.value.trim()); } catch (e) { /* penuh */ }
  });
  inUrl.addEventListener('keydown', (e) => { if (e.key === 'Enter') jalan(); });

  /* Jalur cepat: daftar yang paling sering ditemui, lengkap kelasnya.
     Klik satu -> terisi ke kotak URL (tinggal tempel kode di belakangnya). */
  const populerEl = T.el('<div style="margin:6px 0 2px"></div>');
  const daftarPop = populerInfo();
  populerEl.innerHTML = '<div class="hint" style="margin-bottom:6px">Populer (' + daftarPop.length + ') — klik untuk mengisi:</div>'
    + '<div style="display:flex;flex-wrap:wrap;gap:6px">'
    + daftarPop.map((p, i) => '<button type="button" data-i="' + i + '" class="btn" style="font-size:11.5px;padding:5px 9px">' + T.esc(p.kelas) + ' · ' + T.esc(p.domain) + '</button>').join('')
    + '</div>';
  populerEl.querySelectorAll('button').forEach((b) => {
    b.addEventListener('click', () => {
      const p = daftarPop[Number(b.dataset.i)];
      inUrl.value = 'https://' + p.domain + '/';
      inUrl.focus();
      status.textContent = 'Terisi https://' + p.domain + '/ — tempel kode tautannya, lalu Bongkar.';
    });
  });

  root.appendChild(populerEl);
  root.appendChild(T.row(btn, btnMassal));
  root.appendChild(T.field('Massal', taMassal, 'Diproses dua sekaligus, maksimal 40 tautan sekali jalan.'));
  root.appendChild(status);
  root.appendChild(T.field('Tautan pendek', inUrl, 'Tempel apa adanya, termasuk https://.'));
  root.appendChild(T.field('Solver captcha', inSolver, 'Opsional. Kalau halaman memakai Turnstile/reCAPTCHA, token diminta otomatis lalu ikut dikirim.'));
  root.appendChild(T.field('API key / URL solver', inKunciSolver, 'CapSolver/YesCaptcha/2captcha: API key. FlareSolverr: URL servernya. NopeCHA: kosongkan (gratis, kuota IP).'));
  root.appendChild(T.field('Cookie manual', inCookie, 'Kalau lu sudah menyelesaikan captcha di browser, tempel cookie cf_clearance di sini — relay akan memakainya.'));
  root.appendChild(T.field('Relay', inRelay, 'Worker sendiri. Aktifkan CLONE_ALL=1 supaya bisa mengikuti redirect ke domain mana pun.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Basis data: ' + JUMLAH_SHORTLINK + ' domain (global, Indonesia, keluarga, wrapper). Urutan teknik: redirect HTTP → meta refresh → script location → ysmm adf.ly → form /go/ → JSON/data-attr → base64 ?s=. Yang gagal tetap dicatat sebagai lapisan yang dilewati.</p>'));
}
