/* ============================================================
   osint-net.js — mesin jaringan bersama untuk tool kategori OSINT.

   Modul ini BUKAN tool (tidak masuk manifest, tidak punya render),
   jadi boleh diimpor lebih dari satu tool — pola yang sama dengan
   js/cek-username-platforms.js.

   Aturan yang dipegang di sini, nyontek disiplin tool cek-username:
   - Host TUJUAN cuma boleh dari daftar putih di HOST_IZIN. Input
     pengguna hanya boleh mengisi bagian yang di-encode, tidak pernah
     menentukan host. Ini yang menutup SSRF lewat tool ini.
   - Setiap permintaan punya batas waktu sendiri (AbortController),
     tanpa retry diam-diam — gagal ya dilaporkan gagal.
   - Tidak ada token, tidak ada API key, tidak ada proxy.
   ============================================================ */

import { HOST_DIIZINKAN, HOST_TANPA_RELAY, SUFFIX_IZIN } from './osint-situs.js';

export const TIMEOUT_MS = 12000;

/* Kumpulan User-Agent ASLI — disalin dari string yang benar-benar dikirim
   browser populer, bukan "Mozilla/5.0 (compatible; Bot)". Dipakai bergilir
   per permintaan: beberapa situs menolak satu UA tertentu walau UA lain
   dari browser yang sama diterima. Bukan untuk menyamar jadi orang lain,
   hanya supaya permintaan kita tampak seperti browser biasa. */
export const UA_POOL = [
  'Mozilla/5.0 (Linux; Android 16; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0',
  'Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
];

let _uaIndex = 0;
/* Bergilir, bukan acak: urutannya bisa direproduksi saat menelusuri bug. */
export function uaBerikutnya() {
  const ua = UA_POOL[_uaIndex % UA_POOL.length];
  _uaIndex++;
  return ua;
}


/* Daftar putih host yang dikenal publik dan mengizinkan CORS.
   Menambah host = sadar risikonya, bukan asal tempel. */
export const HOST_IZIN = new Set([
  'api.github.com',
  'hacker-news.firebaseio.com',
  'dev.to',
  'codeberg.org',
  'registry.npmjs.org',
  'public.api.bsky.app',
  'gitlab.com',
  'dns.google',
  'cloudflare-dns.com',
  'rdap.org',
  'archive.org',
  'web.archive.org',
  'ipwho.is',
  'crt.sh',
  'www.emsifa.com',
]);

/* Relay milik sendiri (Cloudflare Worker). Tanpa relay, tool hanya bisa
   menghubungi API yang memang membuka CORS. Dengan relay, situs yang
   menolak CORS tetap bisa diperiksa — lewat infrastruktur pengguna
   sendiri, bukan lewat API pihak ketiga. */
let _relay = null;
export function setRelay(url) {
  _relay = url ? String(url).replace(/\/+$/, '') : null;
}
export function relaySekarang() {
  return _relay;
}

export function hostDiizinkan(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return false;
    if (u.username || u.password) return false;
    // Dua sumber: daftar umum (tool lain) + host yang sudah diukur
    // membuka CORS di dataset OSINT.
    if (HOST_IZIN.has(u.hostname) || HOST_TANPA_RELAY.has(u.hostname)) return true;
    return SUFFIX_IZIN.some((akh) => u.hostname.endsWith(akh));
  } catch (e) {
    return false;
  }
}

/* fetch dengan batas waktu + penolakan host di luar daftar putih.
   Mengembalikan { ok, status, data, teks, pesan }. Tidak pernah throw
   untuk kegagalan jaringan biasa. */
export async function ambil(url, { json = true, sinyalInduk = null } = {}) {
  const langsung = hostDiizinkan(url);
  let tujuan = url;
  let lewatRelay = false;
  if (!langsung) {
    if (!_relay) return { ok: false, status: 0, pesan: 'Situs ini menolak CORS dan relay belum diisi.' };
    const host = (() => { try { return new URL(url).hostname; } catch (e) { return null; } })();
    const cocokSuffix = host ? SUFFIX_IZIN.some((akh) => host.endsWith(akh)) : false;
    if (!host || (!HOST_DIIZINKAN.includes(host) && !cocokSuffix)) {
      return { ok: false, status: 0, pesan: 'Host tidak ada di dataset tool ini — relay menolak tujuan di luar daftar.' };
    }
    tujuan = _relay + '?url=' + encodeURIComponent(url);
    lewatRelay = true;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const batalkan = () => ctrl.abort();
  if (sinyalInduk) sinyalInduk.addEventListener('abort', batalkan, { once: true });
  try {
    const r = await fetch(tujuan, {
      signal: ctrl.signal,
      headers: {
        Accept: json ? 'application/json' : 'text/plain',
        'Accept-Language': 'id,en;q=0.8',
        'User-Agent': uaBerikutnya(),
      },
    });
    const teks = await r.text();
    let data = null;
    if (json) {
      try { data = JSON.parse(teks); } catch (e) { data = null; }
    }
    return { ok: r.ok, status: r.status, data, teks, lewatRelay };
  } catch (e) {
    const habis = e && e.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      lewatRelay,
      pesan: habis
        ? 'Lewat ' + Math.round(TIMEOUT_MS / 1000) + ' detik, tidak ada jawaban. Server mungkin memblokir atau lambat.'
        : (lewatRelay ? 'Relay tidak menjawab. Cek alamat Worker-nya masih hidup.' : 'Gagal menghubungi server (biasanya diblokir CORS atau tidak ada internet).'),
    };
  } finally {
    clearTimeout(timer);
    if (sinyalInduk) sinyalInduk.removeEventListener('abort', batalkan);
  }
}

/* Ambil teks mentah (HTML/CSV/JSON-string) dari host yang diizinkan. */
export async function ambilTeks(url, sinyalInduk) {
  const r = await ambil(url, { json: false, sinyalInduk });
  return { ok: r.ok, status: r.status, teks: r.teks || '', pesan: r.pesan, lewatRelay: r.lewatRelay };
}

/* Jalankan pekerjaan async dengan batas bersamaan. onProgress(done, total). */
export async function kolam(daftar, batas, kerja, onProgress) {
  const hasil = new Array(daftar.length);
  let i = 0;
  let selesai = 0;
  const pekerja = async () => {
    while (i < daftar.length) {
      const idx = i++;
      try {
        hasil[idx] = await kerja(daftar[idx], idx);
      } catch (e) {
        hasil[idx] = { ok: false, pesan: (e && e.message) || 'gagal' };
      }
      selesai++;
      if (onProgress) onProgress(selesai, daftar.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(batas, daftar.length) }, pekerja));
  return hasil;
}

/* ---------------- DNS lewat DoH (bukan DNS biasa: browser tidak bisa) ---------------- */

const TIPE_DNS = { A: 1, NS: 2, MX: 15, TXT: 16, AAAA: 28, CNAME: 5, SOA: 6 };

export async function dnsQuery(nama, tipe, sinyalInduk) {
  const t = TIPE_DNS[String(tipe).toUpperCase()];
  if (!t) return { ok: false, pesan: 'Tipe DNS tidak didukung tool ini.' };
  const url = 'https://dns.google/resolve?name=' + encodeURIComponent(nama) + '&type=' + t;
  let r = await ambil(url, { sinyalInduk });
  if (!r.ok || !r.data || !Array.isArray(r.data.Answer)) {
    const cadangan = 'https://cloudflare-dns.com/dns-query?name=' + encodeURIComponent(nama) + '&type=' + t;
    const r2 = await ambil(cadangan, { sinyalInduk });
    if (r2.ok && r2.data && Array.isArray(r2.data.Answer)) r = r2;
  }
  if (!r.ok || !r.data) return { ok: false, pesan: r.pesan || 'DNS tidak menjawab.' };
  if (r.data.Status !== 0) {
    return { ok: true, kosong: true, jawaban: [], pesan: 'Nama ini tidak punya jawaban untuk tipe ' + String(tipe).toUpperCase() + '.' };
  }
  return { ok: true, jawaban: r.data.Answer || [], otoritatif: r.data.AA === true };
}

/* ---------------- RDAP: data pendaftaran domain ---------------- */

export async function rdap(domain, sinyalInduk) {
  const r = await ambil('https://rdap.org/domain/' + encodeURIComponent(domain), { sinyalInduk });
  if (!r.ok || !r.data) {
    return { ok: false, status: r.status, pesan: r.pesan || ('RDAP balas ' + r.status + ' — domain ini mungkin tidak terdaftar di RDAP publik.') };
  }
  const ambilKejadian = (aksi) => (r.data.events || []).find((e) => e.eventAction === aksi);
  const ns = (r.data.nameservers || []).map((n) => n.ldhName).filter(Boolean);
  const entitas = (r.data.entities || []).map((e) => ({
    peran: e.roles || [],
    nama: (e.vcardArray && e.vcardArray[1] ? e.vcardArray[1].find((v) => v[0] === 'fn') : null)?.[3] || null,
  }));
  return {
    ok: true,
    domain: r.data.ldhName || domain,
    status: r.data.status || [],
    terdaftar: ambilKejadian('registration')?.eventDate || null,
    diubah: ambilKejadian('last changed')?.eventDate || null,
    kedaluwarsa: ambilKejadian('expiration')?.eventDate || null,
    nameserver: ns,
    entitas,
    registrar: (r.data.entities || [])
      .filter((e) => (e.roles || []).includes('registrar'))
      .map((e) => (e.vcardArray && e.vcardArray[1] ? e.vcardArray[1].find((v) => v[0] === 'fn') : null)?.[3] || e.handle || 'tidak disebut')
      .filter(Boolean),
  };
}

/* ---------------- Arsip Wayback ---------------- */

export async function arsipWayback(url, sinyalInduk) {
  const r = await ambil('https://archive.org/wayback/available?url=' + encodeURIComponent(url), { sinyalInduk });
  if (!r.ok || !r.data) return { ok: false, pesan: r.pesan || 'Arsip tidak menjawab.' };
  const snap = r.data.archived_snapshots && r.data.archived_snapshots.closest;
  if (!snap) return { ok: true, ada: false };
  return { ok: true, ada: true, terakhir: snap.timestamp, url: snap.url, status: snap.status };
}

/* ---------------- export ---------------- */

export function csvSederhana(header, baris) {
  const sel = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return [header.map(sel).join(','), ...baris.map((r) => r.map(sel).join(','))].join('\n');
}

export function unduh(teks, nama, mime = 'text/plain') {
  const blob = new Blob([teks], { type: mime + ';charset=utf-8' });
  const u = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = u;
  a.download = nama;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 4000);
}

/* Rapikan nilai tanggal ISO jadi teks pendek yang enak dibaca. */
export function tanggal(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toISOString().slice(0, 10);
}

/* ---------------- platform username (API-first, CORS-safe) ---------------- */

/* Semua endpoint di bawah sudah publik tanpa token. Status "tidak pasti"
   dipakai jujur saat CORS/limit/redirect menghalangi — bukan "tidak ada". */
export const PLATFORM_USERNAME = [
  { id: 'github', nama: 'GitHub', url: (u) => 'https://api.github.com/users/' + encodeURIComponent(u), ada: (r) => r.status === 200, tidak: (r) => r.status === 404 },
  { id: 'gitlab', nama: 'GitLab', url: (u) => 'https://gitlab.com/api/v4/users?username=' + encodeURIComponent(u), ada: (r) => r.status === 200 && Array.isArray(r.data) && r.data.length > 0, tidak: (r) => r.status === 200 && Array.isArray(r.data) && r.data.length === 0 },
  { id: 'hn', nama: 'Hacker News', url: (u) => 'https://hacker-news.firebaseio.com/v0/user/' + encodeURIComponent(u) + '.json', ada: (r) => r.status === 200 && r.data !== null, tidak: (r) => r.status === 200 && r.data === null },
  { id: 'devto', nama: 'Dev.to', url: (u) => 'https://dev.to/api/users/by_username?url=' + encodeURIComponent(u), ada: (r) => r.status === 200, tidak: (r) => r.status === 404 },
  { id: 'codeberg', nama: 'Codeberg', url: (u) => 'https://codeberg.org/api/v1/users/' + encodeURIComponent(u), ada: (r) => r.status === 200, tidak: (r) => r.status === 404 },
  { id: 'npm', nama: 'npm', url: (u) => 'https://registry.npmjs.org/-/user/org.couchdb.user:' + encodeURIComponent(u), ada: (r) => r.status === 200, tidak: (r) => r.status === 404 },
  { id: 'bluesky', nama: 'Bluesky', url: (u) => 'https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=' + encodeURIComponent(u) + '.bsky.social', ada: (r) => r.status === 200 && r.data && r.data.did, tidak: (r) => r.status === 400 },
];

export async function cekUsernameSatu(platform, username, sinyalInduk) {
  const url = platform.url(username);
  const r = await ambil(url, { sinyalInduk });
  let status = 'tidak pasti';
  if (r.status !== 0) {
    if (platform.ada(r)) status = 'ada';
    else if (platform.tidak(r)) status = 'tidak ada';
  }
  return {
    platform: platform.nama,
    id: platform.id,
    status,
    keterangan: r.status === 0 ? (r.pesan || 'tidak bisa dihubungi') : 'HTTP ' + r.status,
  };
}

export async function cekUsernameMatriks(username, opsi = {}) {
  const daftar = opsi.platform || PLATFORM_USERNAME;
  const batas = opsi.batasBersamaan || 4;
  return kolam(daftar, batas, (p) => cekUsernameSatu(p, username, opsi.sinyal), opsi.onProgress);
}

/* ---------------- email: mx + gravatar + domain sekali pakai ---------------- */

/* Domain email sekali pakai yang paling sering dipakai. Daftarnya sengaja
   pendek dan lokal: tidak ada permintaan jaringan untuk mengeceknya. */
export const DOMAIN_SEKALI_PAKAI = new Set([
  'mailinator.com', 'yopmail.com', 'guerrillamail.com', 'sharklasers.com', 'grr.la',
  '10minutemail.com', 'temp-mail.org', 'tempmail.com', 'throwawaymail.com',
  'discard.email', 'getnada.com', 'maildrop.cc', 'trashmail.com', 'fakeinbox.com',
  'mohmal.com', 'emailondeck.com', 'mailnesia.com', 'spam4.me', 'dispostable.com',
]);

export async function mxDomain(domain, sinyalInduk) {
  return dnsQuery(domain, 'MX', sinyalInduk);
}

/* ---------------- laporan ---------------- */

export function laporanMarkdown(judul, bagian) {
  const baris = ['# ' + judul, '', 'Dibuat: ' + new Date().toISOString().slice(0, 19).replace('T', ' ') + ' (waktu perangkat)', ''];
  bagian.forEach((b) => {
    baris.push('## ' + b.judul, '');
    if (b.tabel) {
      const [kepala, ...isi] = b.tabel;
      baris.push('| ' + kepala.join(' | ') + ' |');
      baris.push('| ' + kepala.map(() => '---').join(' | ') + ' |');
      isi.forEach((r) => baris.push('| ' + r.map((v) => String(v == null ? '' : v).replace(/\|/g, '\\|')).join(' | ') + ' |'));
    } else {
      (b.baris || []).forEach((r) => baris.push('- ' + r));
    }
    baris.push('');
  });
  return baris.join('\n');
}

/* ---------------- parser bersama: NIK + nomor HP ---------------- */

export const PROVINSI = {
  11: 'Aceh', 12: 'Sumatera Utara', 13: 'Sumatera Barat', 14: 'Riau', 15: 'Jambi',
  16: 'Sumatera Selatan', 17: 'Bengkulu', 18: 'Lampung', 19: 'Bangka Belitung', 21: 'Kepulauan Riau',
  31: 'DKI Jakarta', 32: 'Jawa Barat', 33: 'Jawa Tengah', 34: 'DI Yogyakarta', 35: 'Jawa Timur', 36: 'Banten',
  51: 'Bali', 52: 'Nusa Tenggara Barat', 53: 'Nusa Tenggara Timur',
  61: 'Kalimantan Barat', 62: 'Kalimantan Tengah', 63: 'Kalimantan Selatan', 64: 'Kalimantan Timur', 65: 'Kalimantan Utara',
  71: 'Sulawesi Utara', 72: 'Sulawesi Tengah', 73: 'Sulawesi Selatan', 74: 'Sulawesi Tenggara', 75: 'Gorontalo', 76: 'Sulawesi Barat',
  81: 'Maluku', 82: 'Maluku Utara',
  91: 'Papua', 92: 'Papua Barat', 93: 'Papua Selatan', 94: 'Papua Tengah', 95: 'Papua Pegunungan', 96: 'Papua Barat Daya',
};

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

export function uraiNik(nik) {
  const s = String(nik).replace(/\D/g, '');
  if (s.length !== 16) return { ok: false, pesan: 'NIK harus tepat 16 angka. Yang kamu masukkan ' + (s.length ? s.length + ' angka' : 'kosong') + '.' };

  const kodeProv = Number(s.slice(0, 2));
  let tgl = Number(s.slice(6, 8));
  const bulan = Number(s.slice(8, 10));
  const tahun2 = Number(s.slice(10, 12));
  if (!PROVINSI[kodeProv]) {
    return { ok: false, pesan: 'Kode provinsi "' + s.slice(0, 2) + '" tidak dikenal. NIK yang sah selalu diawali kode provinsi BPS.' };
  }
  const perempuan = tgl > 40;
  if (perempuan) tgl -= 40;
  if (tgl < 1 || tgl > 31) return { ok: false, pesan: 'Tanggal lahir di NIK tidak masuk akal (' + tgl + ').' };
  if (bulan < 1 || bulan > 12) return { ok: false, pesan: 'Bulan lahir di NIK tidak masuk akal (' + bulan + ').' };

  const sekarang = new Date();
  const tahunSekarang = sekarang.getFullYear();
  const abad = Math.floor(tahunSekarang / 100) * 100;
  let tahun = abad + tahun2;
  if (tahun > tahunSekarang) tahun -= 100;

  const lahir = new Date(Date.UTC(tahun, bulan - 1, tgl));
  if (lahir.getUTCDate() !== tgl || lahir.getUTCMonth() !== bulan - 1) {
    return { ok: false, pesan: 'Tanggal ' + tgl + '/' + bulan + '/' + tahun + ' tidak ada di kalender. NIK-nya kemungkinan salah ketik.' };
  }
  let umur = tahunSekarang - tahun;
  const sudah = sekarang.getMonth() + 1 > bulan || (sekarang.getMonth() + 1 === bulan && sekarang.getDate() >= tgl);
  if (!sudah) umur -= 1;

  return {
    ok: true,
    nik: s,
    provinsi: PROVINSI[kodeProv],
    kodeProvinsi: String(kodeProv),
    kodeKabupaten: s.slice(2, 4),
    kodeKecamatan: s.slice(4, 6),
    tanggalLahir: tgl + ' ' + BULAN[bulan - 1] + ' ' + tahun,
    umur,
    perempuan,
    nomorUrut: s.slice(12, 16),
    tahunTebakan: tahun,
  };
}

export const OPERATOR_SELULER = [
  ['Telkomsel', ['0811', '0812', '0813', '0821', '0822', '0823', '0851', '0852', '0853']],
  ['Indosat Ooredoo', ['0814', '0815', '0816', '0855', '0856', '0857', '0858']],
  ['XL Axiata', ['0817', '0818', '0819', '0859', '0877', '0878']],
  ['AXIS', ['0831', '0832', '0833', '0838']],
  ['Tri (3)', ['0895', '0896', '0897', '0898', '0899']],
  ['Smartfren', ['0881', '0882', '0883', '0884', '0885', '0886', '0887', '0888', '0889']],
];

export function uraiNomor(masukan) {
  let s = String(masukan).replace(/[^\d+]/g, '');
  if (s.startsWith('+')) s = s.slice(1);
  if (s.startsWith('62')) s = '0' + s.slice(2);
  if (s.startsWith('8')) s = '0' + s;
  if (!s.startsWith('08')) {
    return { ok: false, pesan: 'Nomor seluler Indonesia selalu diawali 08 (atau +62 8). Yang masuk: "' + String(masukan).slice(0, 20) + '".' };
  }
  if (s.length < 10 || s.length > 13) {
    return { ok: false, pesan: 'Panjang tidak lazim: ' + s.length + ' angka. Nomor seluler Indonesia biasanya 10 sampai 13 angka termasuk 0 di depan.' };
  }
  const prefix = s.slice(0, 4);
  const op = OPERATOR_SELULER.find(([, daftar]) => daftar.includes(prefix));
  const inti = s.slice(1);
  const pola = [];
  if (/^(\d)\1+$/.test(inti)) pola.push('semua angka sama');
  if (new Set(inti).size <= 3) pola.push('cuma ' + new Set(inti).size + ' angka berbeda');
  if (inti === [...inti].reverse().join('')) pola.push('palindrom');
  if (/0123|1234|2345|3456|4567|5678|6789/.test(inti)) pola.push('ada deret naik');
  if (/(\d{2,4})\1/.test(inti)) pola.push('ada blok berulang');
  return {
    ok: true,
    nasional: s,
    e164: '+62' + inti,
    internasional: '+62 ' + inti.slice(0, 3) + '-' + inti.slice(3, 7) + '-' + inti.slice(7),
    prefix,
    operator: op ? op[0] : null,
    panjang: s.length,
    inti,
    pola,
  };
}
