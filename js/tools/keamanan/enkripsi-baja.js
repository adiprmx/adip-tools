import { h as T, loadScript } from '../../core.js';

/* ============================================================
   Enkripsi Baja — Argon2id (memory-hard) + AES-256-GCM
   ------------------------------------------------------------
   Kenapa tool ini ada padahal sudah ada enkripsi-teks /
   enkripsi-file / webencryption (AES-256-GCM + PBKDF2 600k):
   yang lemah di sana BUKAN cipher-nya, tapi derivasi kunci.
   PBKDF2 itu murah di GPU; Argon2id (RFC 9106, pemenang
   Password Hashing Competition) memaksa penyerang menyediakan
   RAM, bukan cuma siklus CPU.

   Kontainer AT3 (byte):
     0..2   'AT3'          magic
     3      kdfId          1 = Argon2id, 2 = PBKDF2-SHA512
     4..7   mKib   (u32)   Argon2id: biaya memori (KiB) | PBKDF2: jumlah iterasi
     8..11  t      (u32)   Argon2id: jumlah putaran     | PBKDF2: 0
     12     p      (u8)    Argon2id: paralelisme        | PBKDF2: 0
     13..15 reserved (0)
     16..31 salt 16 byte
     32..43 iv   12 byte
     44..   ciphertext + tag GCM (16 byte)

   SELURUH header 44 byte dipakai sebagai additionalData (AAD)
   AES-GCM. Konsekuensinya: mengubah mKib/t/p/salt/iv di header
   membuat tag gagal — parameter tidak bisa diturunkan diam-diam
   oleh penyerang supaya tebakan password jadi lebih murah.

   Jujur soal batasnya: tool ini tidak menambah keamanan kalau
   password-nya lemah, dan tidak menangkal keylogger atau HP yang
   sudah dijangkiti. Itu di luar wilayah kriptografi.
   ============================================================ */

export const meta = {
  id: 'enkripsi-baja',
  name: 'Enkripsi Baja',
  cat: 'keamanan',
  icon: '🔐',
  desc: 'Enkripsi teks pakai Argon2id + AES-256-GCM, plus pembuka sandi lama dan analis sandi.',
  keywords: 'enkripsi,dekripsi,decrypt,encrypt,argon2id,aes,gcm,sandi,password,kripto,rahasia',
  since: '6.23.0',
};

const ARGON_URL = 'https://cdn.jsdelivr.net/npm/hash-wasm@4.11.0/dist/argon2.umd.min.js';
const PREFIX = 'AT3-';
const KDF_ARGON = 1;
const KDF_PBKDF2 = 2;
const ARGON_M_KIB = 65536;
const ARGON_T = 3;
const ARGON_P = 1;
const PBKDF2_ITER = 1200000;
const HEADER_LEN = 44;
const MAX_TEKS = 200000;

// Batas kewarasan parameter dari header: mencegah kontainer jahat
// memaksa HP menghitung 4 GiB Argon2 (DoS lewat file yang dikirim orang).
const BATAS = { mKibMin: 8192, mKibMax: 1048576, tMax: 10, pMax: 4, iterMin: 100000, iterMax: 5000000 };

const enc = new TextEncoder();
const dec = new TextDecoder();

/* ---------------- utilitas byte ---------------- */

function b64encode(bytes) {
  let s = '';
  const potong = 0x8000;
  for (let i = 0; i < bytes.length; i += potong) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + potong));
  }
  return btoa(s);
}

function b64decode(str) {
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesSama(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let beda = 0;
  for (let i = 0; i < a.length; i++) beda |= a[i] ^ b[i];
  return beda === 0;
}

function hexKeBytes(hex) {
  const bersih = hex.replace(/\s+/g, '');
  if (bersih.length % 2) return null;
  const out = new Uint8Array(bersih.length / 2);
  for (let i = 0; i < out.length; i++) {
    const v = parseInt(bersih.substr(i * 2, 2), 16);
    if (Number.isNaN(v)) return null;
    out[i] = v;
  }
  return out;
}

const teksTercetak = (s) => s.length > 0 && [...s].every((c) => {
  // U+FFFD = byte yang bukan UTF-8 sah. Tanpa penolakan ini, Base64 dari
  // data biner tampil sebagai gerombolan karakter pengganti dan dikira
  // "teks yang berhasil didekode" — pembaca jadi disesatkan.
  if (c === '\uFFFD') return false;
  const k = c.codePointAt(0);
  return k === 9 || k === 10 || k === 13 || (k >= 32 && k !== 127);
});

/* ---------------- KDF ---------------- */

async function muatArgon() {
  if (typeof window !== 'undefined' && window.hashwasm && typeof window.hashwasm.argon2id === 'function') {
    return window.hashwasm;
  }
  const ok = await loadScript(ARGON_URL);
  if (!ok) return null;
  return (window.hashwasm && typeof window.hashwasm.argon2id === 'function') ? window.hashwasm : null;
}

async function argonid(hw, kataKunci, salt, mKib, t, p) {
  const hasil = await hw.argon2id({
    password: kataKunci,
    salt,
    parallelism: p,
    iterations: t,
    memorySize: mKib,
    hashLength: 32,
    outputType: 'binary',
  });
  return hasil instanceof Uint8Array ? hasil : new Uint8Array(hasil);
}

async function pbkdf2(kataKunci, salt, iterasi) {
  const dasar = await crypto.subtle.importKey('raw', kataKunci, 'PBKDF2', false, ['deriveBits']);
  const bit = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: iterasi, hash: 'SHA-512' }, dasar, 256);
  return new Uint8Array(bit);
}

/* Password + keyfile digabung jadi satu bahan kunci. Keyfile opsional:
   kalau ada, penyerang butuh password DAN isi file itu. */
function bahanKunci(pw, keyBytes) {
  const pwBytes = enc.encode(pw);
  if (!keyBytes || !keyBytes.length) return pwBytes;
  const gabung = new Uint8Array(pwBytes.length + 1 + keyBytes.length);
  gabung.set(pwBytes, 0);
  gabung[pwBytes.length] = 0;
  gabung.set(keyBytes, pwBytes.length + 1);
  return gabung;
}

/* ---------------- bungkus / buka ---------------- */

async function bungkus(teks, pw, keyBytes) {
  if (teks.length > MAX_TEKS) throw new Error('Teks kepanjangan buat diproses di HP (batas ' + MAX_TEKS.toLocaleString('id-ID') + ' karakter).');
  const hw = await muatArgon();
  const kdfId = hw ? KDF_ARGON : KDF_PBKDF2;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const header = new Uint8Array(HEADER_LEN);
  header.set([0x41, 0x54, 0x33], 0);
  header[3] = kdfId;
  const dv = new DataView(header.buffer);
  dv.setUint32(4, kdfId === KDF_ARGON ? ARGON_M_KIB : PBKDF2_ITER, false);
  dv.setUint32(8, kdfId === KDF_ARGON ? ARGON_T : 0, false);
  header[12] = kdfId === KDF_ARGON ? ARGON_P : 0;
  header.set(salt, 16);
  header.set(iv, 32);

  const bahan = bahanKunci(pw, keyBytes);
  const kunci = kdfId === KDF_ARGON
    ? await argonid(hw, bahan, salt, ARGON_M_KIB, ARGON_T, ARGON_P)
    : await pbkdf2(bahan, salt, PBKDF2_ITER);
  const aes = await crypto.subtle.importKey('raw', kunci, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: header }, aes, enc.encode(teks)));
  kunci.fill(0);
  bahan.fill(0);

  const blob = new Uint8Array(HEADER_LEN + ct.length);
  blob.set(header, 0);
  blob.set(ct, HEADER_LEN);
  return { sandi: PREFIX + b64encode(blob), kdfId };
}

async function buka(armor, pw, keyBytes) {
  const bersih = String(armor).replace(/\s+/g, '');
  if (!bersih.startsWith(PREFIX)) {
    throw new Error('Bukan sandi Enkripsi Baja. Sandi dari tool ini selalu diawali "AT3-".');
  }
  let blob;
  try {
    blob = b64decode(bersih.slice(PREFIX.length));
  } catch (e) {
    throw new Error('Isi sandi rusak (bukan Base64 yang sah). Mungkin terpotong saat disalin.');
  }
  if (blob.length < HEADER_LEN + 16) throw new Error('Sandi kepotong: panjangnya kurang dari satu blok utuh.');
  if (blob[0] !== 0x41 || blob[1] !== 0x54 || blob[2] !== 0x33) throw new Error('Header bukan "AT3" — ini bukan sandi dari tool ini.');

  const kdfId = blob[3];
  if (kdfId !== KDF_ARGON && kdfId !== KDF_PBKDF2) throw new Error('Jenis kunci di sandi tidak dikenal (versi tool berbeda).');
  const dv = new DataView(blob.buffer, blob.byteOffset, HEADER_LEN);
  const paramA = dv.getUint32(4, false);
  const paramB = dv.getUint32(8, false);
  const p = blob[12];
  if (kdfId === KDF_ARGON) {
    if (paramA < BATAS.mKibMin || paramA > BATAS.mKibMax) throw new Error('Parameter memori di sandi di luar batas wajar.');
    if (paramB < 1 || paramB > BATAS.tMax || p < 1 || p > BATAS.pMax) throw new Error('Parameter putaran di sandi di luar batas wajar.');
  } else if (paramA < BATAS.iterMin || paramA > BATAS.iterMax) {
    throw new Error('Jumlah iterasi di sandi di luar batas wajar.');
  }

  const header = blob.slice(0, HEADER_LEN);
  const salt = blob.slice(16, 32);
  const iv = blob.slice(32, 44);
  const ct = blob.slice(HEADER_LEN);
  const bahan = bahanKunci(pw, keyBytes);

  let kunci;
  if (kdfId === KDF_ARGON) {
    const hw = await muatArgon();
    if (!hw) {
      kunci = null;
      bahan.fill(0);
      throw new Error('Sandi ini butuh Argon2id, tapi pustakanya belum bisa dimuat (butuh internet sekali). Coba lagi saat online.');
    }
    kunci = await argonid(hw, bahan, salt, paramA, paramB, p);
  } else {
    kunci = await pbkdf2(bahan, salt, paramA);
  }
  bahan.fill(0);

  const aes = await crypto.subtle.importKey('raw', kunci, 'AES-GCM', false, ['decrypt']);
  let pt;
  try {
    pt = new Uint8Array(await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: header }, aes, ct));
  } catch (e) {
    kunci.fill(0);
    throw new Error('Gagal buka: password salah, keyfile beda, atau sandinya sudah diubah orang lain. Ketiganya terlihat sama persis dari sini — itu memang disengaja.');
  }
  kunci.fill(0);
  return dec.decode(pt);
}

/* ---------------- analis sandi ---------------- */

function tebakTeks(s) {
  const t = s.trim();
  const hasil = [];
  if (!t) return hasil;

  if (t.startsWith(PREFIX)) {
    hasil.push(['Kontainer Enkripsi Baja', 'Sandi buatan tool ini. Buka pakai password-nya di tombol Buka.']);
    return hasil;
  }
  if (/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/.test(t) && t.split('.').length === 3) {
    hasil.push(['JWT', 'Token tiga bagian. Isinya bisa dibaca siapa saja — tanda tangannya yang perlu diverifikasi, bukan dienkripsi.']);
    try {
      const kepala = JSON.parse(dec.decode(b64decode(t.split('.')[0].replace(/-/g, '+').replace(/_/g, '/') + '==')));
      if (kepala && kepala.alg) hasil.push(['JWT — algoritma', String(kepala.alg)]);
    } catch (e) { /* kepala bukan JSON yang sah: bukan temuan, lewati */ }
  }
  if (t.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(t.replace(/\s+/g, ''))) {
    try {
      const bytes = b64decode(t.replace(/\s+/g, ''));
      const isi = dec.decode(bytes);
      hasil.push(teksTercetak(isi)
        ? ['Base64', isi.length > 400 ? isi.slice(0, 400) + ' …' : isi]
        : ['Base64', bytes.length + ' byte biner — bukan teks yang bisa dibaca']);
    } catch (e) { /* bukan Base64 yang sah */ }
  }
  if (/^(?:[0-9a-fA-F]{2}\s*)+$/.test(t.replace(/\s+/g, ''))) {
    const b = hexKeBytes(t);
    if (b) {
      const isi = dec.decode(b);
      if (teksTercetak(isi)) hasil.push(['Hex', isi.length > 400 ? isi.slice(0, 400) + ' …' : isi]);
      else hasil.push(['Hex', b.length + ' byte biner (bukan teks yang bisa dibaca)']);
    }
  }
  if (/%[0-9A-Fa-f]{2}/.test(t)) {
    try {
      const isi = decodeURIComponent(t);
      if (isi !== t) hasil.push(['URL encoding', isi.length > 400 ? isi.slice(0, 400) + ' …' : isi]);
    } catch (e) { /* % rusak */ }
  }
  if (/^[A-Za-z][A-Za-z\s,.'-]{9,}$/.test(t)) {
    /* Skor geseran BUKAN dari rasio huruf vokal: teks acak pun bisa
       kelihatan "banyak vokal" dan menghasilkan tebakan palsu. Yang
       dipakai: kata umum bahasa Indonesia + bigram yang sering muncul
       (ng, an, ke, di, ...), karena keduanya jarang muncul kebetulan
       di teks hasil geseran yang salah. */
    const KATA_UMUM = ['yang', 'dan', 'dengan', 'untuk', 'tidak', 'ini', 'itu', 'saya', 'kamu',
      'aku', 'kita', 'dari', 'akan', 'bisa', 'juga', 'sudah', 'belum', 'ada', 'pada', 'dalam',
      'karena', 'kalau', 'biar', 'pakai', 'jangan', 'rahasia', 'kode', 'pesan', 'sandi', 'kunci'];
    const BIGRAM = ['ng', 'an', 'ke', 'di', 'me', 'sa', 'at', 'in', 'er', 'ar', 'la', 'ni', 'tu', 'se', 'ka'];
    let terbaik = null;
    for (let g = 1; g < 26; g++) {
      const coba = t.replace(/[a-zA-Z]/g, (c) => {
        const dasar = c <= 'Z' ? 65 : 97;
        return String.fromCharCode((c.charCodeAt(0) - dasar + g + 26) % 26 + dasar);
      });
      const kecil = coba.toLowerCase();
      const kata = KATA_UMUM.reduce((n, w) => n + (kecil.includes(w) ? 1 : 0), 0);
      const bigram = BIGRAM.reduce((n, b) => n + kecil.split(b).length - 1, 0);
      const skor = kata * 5 + bigram * 0.5;
      if (!terbaik || skor > terbaik.skor) terbaik = { geser: g, teks: coba, skor, kata };
    }
    if (terbaik && terbaik.kata >= 1 && terbaik.skor >= 5) {
      hasil.push(['Geser huruf (Caesar) — geseran ' + terbaik.geser, terbaik.teks.slice(0, 400)]);
    }
  }
  const berantai = [];
  let kini = t, langkah = 0;
  while (langkah < 5) {
    let lanjut = null;
    if (kini.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(kini)) {
      try {
        const isi = dec.decode(b64decode(kini));
        if (teksTercetak(isi) && isi !== kini) lanjut = { label: 'Base64', isi };
      } catch (e) { /* lewati */ }
    }
    if (!lanjut && /^(?:[0-9a-fA-F]{2})+$/.test(kini)) {
      const b = hexKeBytes(kini);
      if (b) {
        const isi = dec.decode(b);
        if (teksTercetak(isi) && isi !== kini) lanjut = { label: 'Hex', isi };
      }
    }
    if (!lanjut && /%[0-9A-Fa-f]{2}/.test(kini)) {
      try {
        const isi = decodeURIComponent(kini);
        if (isi !== kini) lanjut = { label: 'URL', isi };
      } catch (e) { /* lewati */ }
    }
    if (!lanjut) break;
    berantai.push(lanjut.label);
    kini = lanjut.isi;
    langkah++;
  }
  if (berantai.length > 1) hasil.push(['Lapis berantai (' + berantai.join(' → ') + ')', kini.slice(0, 400)]);
  return hasil;
}

/* ---------------- uji mandiri ---------------- */

async function ujiMandiri() {
  const baris = [];
  try {
    const kunci = crypto.getRandomValues(new Uint8Array(32));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const aes = await crypto.subtle.importKey('raw', kunci, 'AES-GCM', false, ['encrypt', 'decrypt']);
    const pesan = enc.encode('uji-putar-balik');
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, pesan));
    const pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aes, ct));
    baris.push(['AES-256-GCM putar-balik', bytesSama(pt, pesan) ? 'lulus' : 'GAGAL']);

    const rusak = ct.slice();
    rusak[0] ^= 1;
    let ditolak = false;
    try { await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aes, rusak); } catch (e) { ditolak = true; }
    baris.push(['Data diubah 1 bit harus ditolak', ditolak ? 'lulus' : 'GAGAL']);
    kunci.fill(0);

    const salt = crypto.getRandomValues(new Uint8Array(16));
    const hw = await muatArgon();
    if (hw) {
      const a = await argonid(hw, enc.encode('uji'), salt, 8192, 2, 1);
      const b = await argonid(hw, enc.encode('uji'), salt, 8192, 2, 1);
      baris.push(['Argon2id (WASM) deterministik, 32 byte', (bytesSama(a, b) && a.length === 32) ? 'lulus' : 'GAGAL']);
      a.fill(0); b.fill(0);
    } else {
      baris.push(['Argon2id (WASM)', 'belum bisa dimuat — sekarang jalan di PBKDF2-SHA512, bukan gagal']);
    }
    const p1 = await pbkdf2(enc.encode('uji'), salt, 10000);
    const p2 = await pbkdf2(enc.encode('uji'), salt, 10000);
    baris.push(['PBKDF2-SHA512 deterministik', bytesSama(p1, p2) ? 'lulus' : 'GAGAL']);
    p1.fill(0); p2.fill(0);
  } catch (e) {
    baris.push(['Uji mandiri', 'GAGAL: ' + (e && e.message ? e.message : 'tidak diketahui')]);
  }
  return baris;
}

/* ---------------- tampilan ---------------- */

export function render(root) {
  const taIn = T.ta(6, 'Tempel teks yang mau dienkripsi, atau sandi AT3- yang mau dibuka…');
  const pwIn = T.input('password', 'Password (minimal 12 karakter)');
  const pwUlang = T.input('password', 'Ulangi password (wajib saat enkripsi)');
  const fileIn = T.input('file', '');
  const box = T.out();
  let sibuk = false;

  const tombol = [
    T.btn('Enkripsi', () => jalankan('enkripsi'), true),
    T.btn('Buka', () => jalankan('buka')),
    T.btn('Analis sandi', () => jalankan('analis')),
    T.btn('Uji mandiri', () => jalankan('uji')),
  ];

  function kunciTombol(nilai) {
    sibuk = nilai;
    tombol.forEach((b) => { b.disabled = nilai; });
  }

  function pesan(html, jenis) {
    T.notice(box, html, jenis);
  }

  async function bacaKeyfile() {
    const f = fileIn.files && fileIn.files[0];
    if (!f) return null;
    if (f.size > 4 * 1024 * 1024) throw new Error('Keyfile kebesaran (batas 4 MB). Pakai file yang lebih kecil.');
    return new Uint8Array(await f.arrayBuffer());
  }

  async function jalankan(mode) {
    if (sibuk) return;
    kunciTombol(true);
    try {
      if (mode === 'uji') {
        const baris = await ujiMandiri();
        T.show(box, '');
        const tabel = T.el('<div></div>');
        tabel.innerHTML = baris.map((r) => {
          const lulus = r[1] === 'lulus';
          const warna = lulus ? 'var(--ok)' : (r[1] === 'GAGAL' ? 'var(--err)' : 'var(--mut)');
          return '<div style="display:flex;gap:10px;justify-content:space-between;align-items:baseline;padding:6px 0;border-bottom:1px solid var(--line)">'
            + '<span style="font-size:13px;line-height:1.5">' + T.esc(r[0]) + '</span>'
            + '<b style="color:' + warna + ';font-size:12.5px;white-space:nowrap">' + T.esc(r[1]) + '</b></div>';
        }).join('');
        box.appendChild(tabel);
        return;
      }

      if (mode === 'analis') {
        const teks = taIn.value.trim();
        if (!teks) { pesan('Isi dulu teks atau sandinya.', 'info'); return; }
        const temuan = tebakTeks(teks);
        T.show(box, '');
        if (!temuan.length) {
          box.appendChild(T.el('<p class="hint" style="margin:0">Tidak ada pola yang dikenali. Bisa jadi ini enkripsi sungguhan (tanpa kunci memang tidak bisa dibaca) atau teks biasa.</p>'));
          return;
        }
        const wrap = T.el('<div></div>');
        wrap.innerHTML = temuan.map((r) =>
          '<div style="padding:8px 0;border-bottom:1px solid var(--line)"><b style="font-size:13px;display:block;margin-bottom:4px">' + T.esc(r[0]) + '</b>'
          + '<pre class="pre" style="margin:0;white-space:pre-wrap;word-break:break-word;font-size:12.5px">' + T.esc(r[1]) + '</pre></div>').join('');
        box.appendChild(wrap);
        return;
      }

      const pw = pwIn.value;
      if (pw.length < 8) { pesan('Password minimal 8 karakter. Di bawah itu, Argon2id pun tidak menolong.', 'error'); return; }
      const keyBytes = await bacaKeyfile();

      if (mode === 'enkripsi') {
        const teks = taIn.value;
        if (!teks) { pesan('Belum ada teks yang mau dienkripsi.', 'info'); return; }
        if (pw.length < 12) { pesan('Pakai minimal 12 karakter buat enkripsi baru. Boleh lanjut, tapi ini peringatan serius — bukan hiasan.', 'info'); }
        if (pwUlang.value !== pw) { pesan('Dua kolom password tidak sama. Ulangi biar tidak terkunci di sandi sendiri.', 'error'); return; }
        pesan('Menghitung kunci… Argon2id memang lambat, itu tujuannya.', 'info');
        const hasil = await bungkus(teks, pw, keyBytes);
        if (keyBytes) keyBytes.fill(0);
        T.show(box, '');
        const judul = T.el('<div style="font-size:12.5px;color:var(--mut);margin-bottom:6px">Sandi siap dibagikan (' + (hasil.kdfId === KDF_ARGON ? 'Argon2id 64 MiB' : 'PBKDF2-SHA512 1,2 juta iterasi') + (keyBytes ? ' + keyfile' : '') + '):</div>');
        const pre = T.el('<pre class="pre" style="white-space:pre-wrap;word-break:break-all;font-size:12.5px;margin:0">' + T.esc(hasil.sandi) + '</pre>');
        box.appendChild(judul);
        box.appendChild(pre);
        box.appendChild(T.row(T.copyBtn(() => hasil.sandi, 'Salin sandi')));
        box.appendChild(T.el('<p class="hint" style="margin:12px 0 0;line-height:1.6">Simpan password-nya di tempat lain, bukan di HP yang sama dengan sandinya. Kalau password hilang, isinya benar-benar tidak bisa dibuka — tidak ada pintu belakang, memang begitu desainnya.</p>'));
        return;
      }

      if (mode === 'buka') {
        const armor = taIn.value.trim();
        if (!armor) { pesan('Tempel dulu sandi AT3- yang mau dibuka.', 'info'); return; }
        pesan('Menghitung kunci… bisa beberapa detik.', 'info');
        const teks = await buka(armor, pw, keyBytes);
        if (keyBytes) keyBytes.fill(0);
        T.show(box, '');
        box.appendChild(T.el('<div style="font-size:12.5px;color:var(--mut);margin-bottom:6px">Isi aslinya:</div>'));
        box.appendChild(T.el('<pre class="pre" style="white-space:pre-wrap;word-break:break-word;font-size:13.5px;margin:0">' + T.esc(teks) + '</pre>'));
        box.appendChild(T.row(T.copyBtn(() => teks, 'Salin isi')));
        return;
      }
    } catch (e) {
      pesan(T.esc(e && e.message ? e.message : 'Ada yang gagal, coba lagi.'), 'error');
    } finally {
      kunciTombol(false);
    }
  }

  root.appendChild(T.row(tombol[0], tombol[1], tombol[2]));
  root.appendChild(T.field('Teks atau sandi', taIn, 'Dua arah dalam satu kotak: tulis teks lalu Enkripsi, atau tempel sandi AT3- lalu Buka.'));
  root.appendChild(T.field('Password', pwIn, 'Boleh frasa panjang, malah lebih bagus. Jangan pakai yang sudah pernah bocor di situs lain.'));
  root.appendChild(T.field('Ulangi password', pwUlang, 'Cuma dipakai saat enkripsi, biar tidak salah ketik.'));
  root.appendChild(T.field('Keyfile (opsional)', fileIn, 'Kalau diisi, pembukaan wajib pakai file yang sama persis. Ini faktor kedua di luar password.'));
  root.appendChild(T.row(tombol[3]));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.65">Argon2id 64 MiB / 3 putaran + AES-256-GCM. Kalau pustaka Argon2id belum termuat (butuh internet sekali), tool otomatis turun ke PBKDF2-SHA512 1,2 juta iterasi dan bilang terus terang lewat hasil di atas. Tidak ada data yang dikirim ke server mana pun — semuanya dihitung di HP kamu.</p>'));

  T.onLeave(() => {
    pwIn.value = '';
    pwUlang.value = '';
    taIn.value = '';
  });
}
