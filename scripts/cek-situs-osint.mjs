#!/usr/bin/env node
/* ============================================================
   cek-situs-osint.mjs — uji ulang SELURUH aturan di js/osint-situs.js.

   Kenapa ada: dataset yang tidak pernah diuji akan menua diam-diam.
   Skrip ini memeriksa dua arah untuk tiap entri:
     - nama uji "seed"   → aturan HARUS bilang ada
     - nama acak         → aturan HARUS bilang tidak ada
   Entri yang gagal salah satunya ditandai, dan skrip keluar dengan
   kode 1 supaya bisa dipakai di CI.

   Jalankan: node scripts/cek-situs-osint.mjs
   Tanpa dependensi. Tanpa menulis file. Hanya membaca.
   ============================================================ */

import { SITUS, VERIFIKASI_TERAKHIR } from '../js/osint-situs.js';
import { UA_POOL } from '../js/osint-net.js';

let uaIndex = 0;
const uaBerikutnya = () => UA_POOL[uaIndex++ % UA_POOL.length];
const ACAK = 'zzq9x7k2v8m3';
const BATAS_MS = 12000;
const CONC = 4;

async function ambil(url) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), BATAS_MS);
  try {
    const r = await fetch(url, { signal: c.signal, headers: { 'User-Agent': uaBerikutnya(), Accept: '*/*', 'Accept-Language': 'id,en;q=0.8' }, redirect: 'follow' });
    const teks = await r.text();
    let data = null;
    try { data = JSON.parse(teks); } catch (e) { data = null; }
    return { status: r.status, ok: r.ok, data, teks };
  } catch (e) {
    return { status: 0, ok: false, data: null, galat: (e && e.name) || 'error' };
  } finally {
    clearTimeout(t);
  }
}

function nilainya(situs, r) {
  if (r.status === 0) return 'ragu';
  if (r.status === 403 || r.status === 429) return 'terhalang';
  if (situs.mode === 'status') {
    if ((situs.kodeAda || [200]).includes(r.status)) return 'ada';
    if (r.status === 404) return 'tidak ada';
    return 'ragu';
  }
  if (situs.mode === 'marker') {
    if (r.status === 403 || r.status === 429) return 'terhalang';
    const teks = String(r.teks || '');
    if (!teks) return 'ragu';
    return teks.includes(situs.penanda) ? 'ada' : 'tidak ada';
  }
  if (situs.mode === 'json') {
    if (r.status === 400 || r.status === 404) return 'tidak ada';
    if (!r.ok && r.status !== 200) return 'ragu';
    return situs.uji(r.data) ? 'ada' : 'tidak ada';
  }
  return 'manual';
}

async function uji(situs) {
  if (situs.mode === 'manual') return { situs, status: 'SKIP', alasan: 'mode manual' };
  if (!situs.seed) return { situs, status: 'TANPA SEED', alasan: 'entri tidak punya nama uji' };
  const a = await ambil(situs.url(situs.seed));
  const b = await ambil(situs.url(ACAK));
  const na = nilainya(situs, a);
  const nb = nilainya(situs, b);
  if (na === 'terhalang' || nb === 'terhalang') {
    return { situs, status: 'TERHALANG', alasan: `seed=${na} (HTTP ${a.status}) · acak=${nb} (HTTP ${b.status}) — situs membalas 403/429, aturan tidak bisa diuji sekarang` };
  }
  const lulus = na === 'ada' && nb === 'tidak ada';
  return {
    situs,
    status: lulus ? 'LULUS' : 'GAGAL',
    alasan: `seed=${na} (HTTP ${a.status}) · acak=${nb} (HTTP ${b.status})`,
  };
}

async function jalankan() {
  console.log(`Aturan diverifikasi terakhir: ${VERIFIKASI_TERAKHIR}`);
  console.log(`Menguji ${SITUS.length} entri, ${CONC} sekaligus…\n`);
  const hasil = [];
  let i = 0;
  const pekerja = async () => {
    while (i < SITUS.length) {
      const s = SITUS[i++];
      hasil.push(await uji(s));
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONC, SITUS.length) }, pekerja));

  const urut = hasil.sort((x, y) => (x.situs.id < y.situs.id ? -1 : 1));
  for (const h of urut) {
    const tanda = h.status === 'LULUS' ? '✓' : (h.status === 'SKIP' || h.status === 'TERHALANG') ? '·' : '✗';
    console.log(`${tanda} ${h.situs.id.padEnd(14)} ${h.status.padEnd(10)} ${h.alasan}`);
  }

  const gagal = hasil.filter((h) => h.status !== 'LULUS' && h.status !== 'SKIP' && h.status !== 'TERHALANG');
  console.log(`\nRingkas: ${hasil.filter((h) => h.status === 'LULUS').length} lulus, ${gagal.length} gagal, ${hasil.filter((h) => h.status === 'SKIP').length} manual, ${hasil.filter((h) => h.status === 'TERHALANG').length} terhalang bot-protection.`);
  if (gagal.length) {
    console.log('\nEntri yang gagal WAJIB diperbaiki atau diturunkan jadi manual:');
    gagal.forEach((g) => console.log(` - ${g.situs.id}: ${g.alasan}`));
    process.exitCode = 1;
  }
}

jalankan();
