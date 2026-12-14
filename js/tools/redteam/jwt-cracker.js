import { h as T } from '../../core.js';

export const meta = {
  id: 'jwt-cracker',
  name: 'JWT Cracker',
  cat: 'redteam',
  icon: '🔨',
  desc: 'Tebak secret HMAC JWT pakai wordlist sendiri, langsung di HP. Kalau ketemu, token bisa dipalsukan.',
  keywords: 'jwt,crack,brute,hmac,secret,hs256,token,steal,bobol,redteam',
  since: '6.23.0',
};

const enc = new TextEncoder();

function b64url(bytes) {
  let s = '';
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hmac(alg, kunci, isi) {
  const hash = { HS256: 'SHA-256', HS384: 'SHA-384', HS512: 'SHA-512' }[alg];
  const k = await crypto.subtle.importKey('raw', enc.encode(kunci), { name: 'HMAC', hash }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, enc.encode(isi));
  return b64url(new Uint8Array(sig));
}

export function render(root) {
  const taToken = T.ta(3, 'tempel JWT target (boleh kedaluwarsa — yang dicek tanda tangannya, bukan isinya)');
  const taKata = T.ta(5, 'kamus tebakan, satu per baris (secret, password, nama app, dsb)');
  const inAlg = T.select([['auto', 'deteksi dari token'], ['HS256', 'HS256'], ['HS384', 'HS384'], ['HS512', 'HS512']], 'auto');
  const status = T.el('<div class="hint" style="margin:6px 0 0;white-space:pre-line" aria-live="polite"></div>');
  const box = T.out();
  const btn = T.btn('Crack', jalan, true);
  let hasil = null;

  function bacaAlg(token) {
    try {
      const h = JSON.parse(atob(token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')));
      return h && h.alg ? h.alg : null;
    } catch (e) { return null; }
  }

  async function jalan() {
    const token = taToken.value.trim();
    const bagian = token.split('.');
    if (bagian.length !== 3) { T.notice(box, T.esc('JWT harus punya 3 bagian (header.payload.signature).'), 'error'); return; }
    const alg = inAlg.value === 'auto' ? (bacaAlg(token) || 'HS256') : inAlg.value;
    if (!/^HS(256|384|512)$/.test(alg)) {
      T.notice(box, T.esc('Token memakai ' + alg + ' — bukan HMAC, jadi tidak bisa ditebak dengan kata sandi. Ambil token HS* untuk uji ini.'), 'info');
      return;
    }
    const kata = [...new Set(taKata.value.split(/\n+/).map((s) => s.trim()).filter(Boolean))];
    if (!kata.length) { T.notice(box, T.esc('Isi kamus tebakan dulu.'), 'info'); return; }

    /* tambahan otomatis: teks header/payload + variasi umum */
    const isiTanda = bagian[0] + '.' + bagian[1];
    const tebakan = [...kata];
    try {
      const h = JSON.parse(atob(bagian[0].replace(/-/g, '+').replace(/_/g, '/')));
      const p = JSON.parse(atob(bagian[1].replace(/-/g, '+').replace(/_/g, '/')));
      [h.kid, h.iss, p.iss, p.aud, p.sub].forEach((v) => { if (v && typeof v === 'string') tebakan.push(v); });
    } catch (e) { /* token tak terbaca */ }
    ['secret', 'password', 'changeme', 'jwt', 'supersecret', 'secretkey', 'mysecret', 'admin', 'test', '123456', 'key', 'token'].forEach((k) => tebakan.push(k));

    btn.disabled = true;
    T.hide(box);
    let ketemu = null;
    let dicoba = 0;
    try {
      for (const k of tebakan) {
        dicoba++;
        if (dicoba % 25 === 0 || dicoba === tebakan.length) status.textContent = 'Mencoba ' + dicoba + '/' + tebakan.length + '…';
        const sig = await hmac(alg, k, isiTanda);
        if (sig === bagian[2]) { ketemu = k; break; }
      }
      hasil = { alg, dicoba, total: tebakan.length, ketemu, isiTanda };

      T.show(box, '');
      box.appendChild(T.calcResult({
        big: ketemu ? 'TEMBUS' : 'Belum ketemu',
        label: ketemu ? 'Secret ditemukan: ' + ketemu : 'Dicoba ' + dicoba + ' dari ' + tebakan.length + ' tebakan',
        rows: [
          ['Algoritma', alg],
          ['Tebakan dicoba', String(dicoba)],
          ['Secret', ketemu || '—'],
          ['Panjang secret', ketemu ? ketemu.length + ' karakter' : '—'],
        ],
        explain: ketemu
          ? 'Dengan secret ini lu bisa membuat token sah milik siapa pun di layanan itu — termasuk role admin, tanpa menyentuh server.'
          : 'Secret tidak ada di kamus. Tambah kata yang relevan: nama aplikasi, tahun, nama domain, atau secret yang bocor di repo publik.',
        note: 'HMAC dihitung lokal di HP. Token tidak dikirim ke mana pun. Yang diuji hanya kecocokan tanda tangan, bukan masa berlaku token.',
      }));
      if (ketemu) {
        box.appendChild(T.el('<pre class="pre" style="white-space:pre-wrap;word-break:break-all;font-size:13px;margin-top:10px">' + T.esc(ketemu) + '</pre>'));
        box.appendChild(T.row(T.copyBtn(() => ketemu, 'Salin secret')));
        box.appendChild(T.el('<p class="hint" style="margin-top:8px;line-height:1.6">Lanjut ke tool JWT Forge untuk membuat token baru dengan secret ini.</p>'));
      }
      status.textContent = 'Selesai. ' + (ketemu ? 'Secret ketemu!' : 'Tidak ada di kamus.');
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
      status.textContent = '';
    } finally {
      btn.disabled = false;
    }
  }

  root.appendChild(T.row(btn));
  root.appendChild(status);
  root.appendChild(T.field('Token JWT', taToken, 'Ambil dari header Authorization/cookie target uji.'));
  root.appendChild(T.field('Kamus tebakan', taKata, 'Satu per baris. Tool menambah variasi otomatis (kid/iss/aud + daftar secret umum).'));
  root.appendChild(T.field('Algoritma', inAlg, 'Auto akan membaca dari header token.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Batas: hanya HMAC (HS256/384/512). RS/ES butuh kunci privat, bukan tebakan.</p>'));
  void hasil;
}
