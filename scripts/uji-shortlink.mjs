#!/usr/bin/env node
/* ============================================================
   uji-shortlink.mjs — ukur berapa layanan pemendek yang benar-benar
   bisa dibongkar, bukan dikira-kira.

   Cara kerja: untuk tiap layanan yang punya API pembuatan tautan,
   skrip membuat satu tautan uji ke example.com, lalu mencoba
   membongkarnya dengan logika yang sama seperti tool (redirect +
   meta refresh + script location + tautan perantara + base64).

   Hasil: tabel lulus/gagal + alasan. Keluar kode 1 kalau ada yang
   gagal, supaya bisa dipakai di CI.

   Jalankan: node scripts/uji-shortlink.mjs
   ============================================================ */

import https from 'node:https';

/* Node di Android kadang crash saat memakai global fetch (undici menyentuh
   TLS symbol di libc). Jadi ambil lewat https.request biasa — stabil. */
function get(url, maksLompat = 5) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 16; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
        Accept: '*/*',
      },
      timeout: 15000,
    }, (res) => {
      const { statusCode, headers } = res;
      if (statusCode >= 300 && statusCode < 400 && headers.location && maksLompat > 0) {
        res.resume();
        const next = new URL(headers.location, url).toString();
        resolve(get(next, maksLompat - 1));
        return;
      }
      const potong = [];
      res.on('data', (d) => potong.push(d));
      res.on('end', () => resolve({ status: statusCode, url, teks: Buffer.concat(potong).toString('utf8'), header: headers }));
    });
    req.on('timeout', () => { req.destroy(new Error('timeout')); });
    req.on('error', reject);
  });
}

const TARGET = 'https://example.com/uji-shortlink';
const UA = 'Mozilla/5.0 (Linux; Android 16; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const BATAS_MS = 15000;

/* Pembuat tautan uji. Kalau `buat` gagal, layanan dilewati (bukan dihitung gagal). */
const LAYANAN = [
  {
    nama: 'v.gd',
    buat: async () => {
      const r = await get('https://v.gd/create.php?format=simple&url=' + encodeURIComponent(TARGET));
      const t = String(r.teks).trim();
      return /^https?:\/\/v\.gd\//.test(t) ? t : null;
    },
  },
  {
    nama: 'is.gd',
    buat: async () => {
      const r = await get('https://is.gd/create.php?format=simple&url=' + encodeURIComponent(TARGET));
      const t = String(r.teks).trim();
      return /^https?:\/\/is\.gd\//.test(t) ? t : null;
    },
  },
  {
    nama: 'tinyurl.com',
    buat: async () => {
      const r = await get('https://tinyurl.com/api-create.php?url=' + encodeURIComponent(TARGET));
      const t = String(r.teks).trim();
      return /^https?:\/\/tinyurl\.com\//.test(t) ? t : null;
    },
  },
  {
    nama: 'clck.ru',
    buat: async () => {
      const r = await get('https://clck.ru/--?url=' + encodeURIComponent(TARGET));
      const t = String(r.teks).trim();
      return /^https?:\/\/clck\.ru\//.test(t) ? t : null;
    },
  },
  {
    nama: 'da.gd',
    buat: async () => {
      const r = await get('https://da.gd/shorten?url=' + encodeURIComponent(TARGET));
      const t = String(r.teks).trim();
      return /^https?:\/\/da\.gd\//.test(t) ? t : null;
    },
  },
  {
    nama: 'ulvis.net',
    buat: async () => {
      const r = await get('https://ulvis.net/api.php?url=' + encodeURIComponent(TARGET) + '&type=simple');
      const t = String(r.teks).trim();
      return /^https?:\/\/ulvis\.net\//.test(t) ? t : null;
    },
  },
];

function absolut(base, u) {
  try { return new URL(u, base).toString(); } catch (e) { return null; }
}

function b64(t) {
  try {
    let s = String(t).replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    return atob(s);
  } catch (e) { return null; }
}

/* Logika pembongkaran — cermin dari js/tools/redteam/bypass-shortlink.js */
function dariHtml(html, dasar) {
  const k = [];
  const meta = /<meta[^>]+http-equiv=["']refresh["'][^>]+content=["'][^"']*url=([^"'>\s]+)/i.exec(html);
  if (meta) k.push({ url: absolut(dasar, meta[1]), cara: 'meta refresh' });

  const pol = [
    /(?:window\.)?location\.(?:href|replace|assign)\s*[=(]\s*["']([^"']{8,500})["']/i,
    /(?:window\.)?location\s*=\s*["']([^"']{8,500})["']/i,
  ];
  for (const re of pol) {
    const m = re.exec(html);
    if (m) { k.push({ url: absolut(dasar, m[1]), cara: 'script' }); break; }
  }

  const ysmm = /var\s+ysmm\s*=\s*['"]([A-Za-z0-9+/=_-]{20,})['"]/i.exec(html);
  if (ysmm) {
    let a = '', b = '';
    const y = ysmm[1];
    for (let i = 0; i < y.length; i++) { if (i % 2 === 0) a += y[i]; else b = y[i] + b; }
    const mentah = b64(a + b);
    if (mentah) {
      let h = '';
      for (let i = 0; i < mentah.length; i++) h += String.fromCharCode(mentah.charCodeAt(i) ^ 5);
      if (/^https?:\/\//.test(h)) k.push({ url: h, cara: 'ysmm' });
    }
  }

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
    if (!abs) continue;
    let host = '';
    try { host = new URL(abs).hostname; } catch (e) { continue; }
    if (host === hostDasar) continue;
    let skor = 0;
    if (/biglink|redirect|continue|go-link|external/i.test(atr)) skor += 3;
    if (isi && isi.replace(/\s+/g, '') === abs.replace(/\s+/g, '')) skor += 2;
    if (skor > 0) jangkar.push({ url: abs, cara: 'tautan perantara', skor });
  }
  if (jangkar.length) { jangkar.sort((a, b) => b.skor - a.skor); k.push(jangkar[0]); }

  return k.filter((x) => x.url);
}

async function bongkar(url) {
  try {
    const r = await get(url);
    const html = r.teks;
    if (r.url && r.url !== url && r.url.includes('example.com')) {
      return { ok: true, cara: 'redirect HTTP', hasil: r.url };
    }
    const kandidat = dariHtml(html, r.url || url);
    const cocok = kandidat.find((x) => x.url.includes('example.com'));
    if (cocok) return { ok: true, cara: cocok.cara, hasil: cocok.url };
    if (kandidat.length) return { ok: false, cara: kandidat[0].cara, hasil: kandidat[0].url, catatan: 'menemukan tautan tapi bukan target' };
    if (/Just a moment|challenge-platform/i.test(html)) return { ok: false, cara: 'Cloudflare challenge', hasil: r.url };
    return { ok: false, cara: 'tidak ada penanda', hasil: r.url };
  } catch (e) {
    return { ok: false, cara: 'error', hasil: (e && (e.code || e.message)) || 'gagal' };
  }
}


/* Contoh tautan NYATA (publik, dari README repo) — supaya uji tidak cuma
   mengandalkan API pembuatan yang sering diblokir Cloudflare.
   Diperbarui 13 Des 2026 dari GitHub code search. */
import fs from 'node:fs';

let UJI_NYATA = [
  ['bit.ly', 'http://bit.ly/2b8AxhF'],
  ['bit.ly', 'http://bit.ly/2cmqAPy'],
  ['s.id', 'https://s.id/vftesseract'],
  ['s.id', 'https://s.id/cermindiskusi'],
];
try {
  const f = JSON.parse(fs.readFileSync(new URL('./fixtures-shortlink.json', import.meta.url), 'utf8'));
  if (Array.isArray(f.tautan) && f.tautan.length) {
    UJI_NYATA = f.tautan.map((t) => [t.layanan, t.url]);
  }
} catch (e) { /* pakai daftar bawaan kalau berkas tidak ada */ }

async function main() {
  console.log('Menguji pembongkaran shortlink, target = ' + TARGET + '\n');
  const hasil = [];
  for (const l of LAYANAN) {
    process.stdout.write(l.nama.padEnd(14) + ' buat… ');
    let tautan = null;
    try { tautan = await l.buat(); } catch (e) { tautan = null; }
    if (!tautan) { console.log('dilewati (API pembuatan gagal/diblokir)'); hasil.push({ nama: l.nama, status: 'SKIP' }); continue; }
    const b = await bongkar(tautan);
    console.log((b.ok ? 'LULUS' : 'GAGAL') + ' [' + b.cara + '] ' + tautan + ' -> ' + b.hasil);
    hasil.push({ nama: l.nama, status: b.ok ? 'LULUS' : 'GAGAL', cara: b.cara, tautan, hasil: b.hasil });
  }
  console.log('\n-- contoh tautan nyata --');
  for (const [nama, u] of UJI_NYATA) {
    const b = await bongkar(u);
    console.log(nama.padEnd(14) + (b.ok ? 'LULUS' : 'GAGAL') + ' [' + b.cara + '] ' + u + ' -> ' + String(b.hasil).slice(0, 60));
    hasil.push({ nama: nama + ' (nyata)', status: b.ok ? 'LULUS' : 'GAGAL', cara: b.cara, tautan: u, hasil: b.hasil });
  }

  const lulus = hasil.filter((h) => h.status === 'LULUS').length;
  const gagal = hasil.filter((h) => h.status === 'GAGAL').length;
  const skip = hasil.filter((h) => h.status === 'SKIP').length;
  console.log(`\nRingkas: ${lulus} lulus, ${gagal} gagal, ${skip} dilewati.`);
  if (gagal) process.exitCode = 1;
}

main();
