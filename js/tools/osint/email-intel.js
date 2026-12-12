import { h as T } from '../../core.js';
import { mxDomain, DOMAIN_SEKALI_PAKAI } from '../../osint-net.js';

export const meta = {
  id: 'email-intel',
  name: 'Email Intel',
  cat: 'osint',
  icon: '✉️',
  desc: 'Bedah satu alamat email: penyedia, alias, MX domain, dan avatar Gravatar.',
  keywords: 'email,osint,gravatar,mx,domain,alias,disposable,cek email,penyedia',
  since: '6.23.0',
};

const PENYEDIA = {
  'gmail.com': 'Google Gmail', 'googlemail.com': 'Google Gmail',
  'yahoo.com': 'Yahoo', 'yahoo.co.id': 'Yahoo', 'ymail.com': 'Yahoo',
  'outlook.com': 'Microsoft', 'hotmail.com': 'Microsoft', 'live.com': 'Microsoft', 'msn.com': 'Microsoft',
  'icloud.com': 'Apple iCloud', 'me.com': 'Apple iCloud',
  'proton.me': 'Proton', 'protonmail.com': 'Proton',
  'aol.com': 'AOL', 'zoho.com': 'Zoho', 'gmx.com': 'GMX', 'mail.com': 'Mail.com',
  'yandex.com': 'Yandex', 'tutanota.com': 'Tutanota', 'mail.ru': 'Mail.ru',
};

/* Salah ketik domain yang paling sering: dicek lokal, tanpa jaringan. */
const TYPO = {
  'gmial.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmail.co': 'gmail.com',
  'gnail.com': 'gmail.com', 'gmaill.com': 'gmail.com', 'gmail.con': 'gmail.com',
  'yaho.com': 'yahoo.com', 'yahoo.co': 'yahoo.com', 'hotmial.com': 'hotmail.com',
  'hotmai.com': 'hotmail.com', 'outlok.com': 'outlook.com', 'icloud.co': 'icloud.com',
};

/* MD5 dipakai karena Gravatar menurunkannya dari email; ini BUKAN fungsi
   keamanan, cuma hash alamat agar tidak dikirim apa adanya ke Gravatar. */
function md5(str) {
  const utf8 = new TextEncoder().encode(str);
  const s = [];
  for (let i = 0; i < utf8.length; i++) s.push(String.fromCharCode(utf8[i]));
  const ascii = s.join('');
  function cmn(q, a, b, x, s2, t) {
    a = (((a + q) & 0xffffffff) + ((x + t) & 0xffffffff)) & 0xffffffff;
    return (((a << s2) | (a >>> (32 - s2))) + b) & 0xffffffff;
  }
  function ff(a, b, c, d, x, s2, t) { return cmn((b & c) | (~b & d), a, b, x, s2, t); }
  function gg(a, b, c, d, x, s2, t) { return cmn((b & d) | (c & ~d), a, b, x, s2, t); }
  function hh(a, b, c, d, x, s2, t) { return cmn(b ^ c ^ d, a, b, x, s2, t); }
  function ii(a, b, c, d, x, s2, t) { return cmn(c ^ (b | ~d), a, b, x, s2, t); }
  const blk = [];
  for (let i = 0; i < ascii.length * 8; i += 8) blk[i >> 5] = (blk[i >> 5] | ((ascii.charCodeAt(i / 8) & 0xff) << (i % 32))) | 0;
  blk[ascii.length * 8 >> 5] |= 0x80 << ((ascii.length * 8) % 32);
  blk[(((ascii.length * 8 + 64) >>> 9) << 4) + 14] = ascii.length * 8;
  let a = 1732584193, b = -271733879, c = -1732584194, d = 271733878;
  for (let i = 0; i < blk.length; i += 16) {
    const olda = a, oldb = b, oldc = c, oldd = d;
    a = ff(a, b, c, d, blk[i] | 0, 7, -680876936); d = ff(d, a, b, c, blk[i + 1] | 0, 12, -389564586);
    c = ff(c, d, a, b, blk[i + 2] | 0, 17, 606105819); b = ff(b, c, d, a, blk[i + 3] | 0, 22, -1044525330);
    a = ff(a, b, c, d, blk[i + 4] | 0, 7, -176418897); d = ff(d, a, b, c, blk[i + 5] | 0, 12, 1200080426);
    c = ff(c, d, a, b, blk[i + 6] | 0, 17, -1473231341); b = ff(b, c, d, a, blk[i + 7] | 0, 22, -45705983);
    a = ff(a, b, c, d, blk[i + 8] | 0, 7, 1770035416); d = ff(d, a, b, c, blk[i + 9] | 0, 12, -1958414417);
    c = ff(c, d, a, b, blk[i + 10] | 0, 17, -42063); b = ff(b, c, d, a, blk[i + 11] | 0, 22, -1990404162);
    a = ff(a, b, c, d, blk[i + 12] | 0, 7, 1804603682); d = ff(d, a, b, c, blk[i + 13] | 0, 12, -40341101);
    c = ff(c, d, a, b, blk[i + 14] | 0, 17, -1502002290); b = ff(b, c, d, a, blk[i + 15] | 0, 22, 1236535329);
    a = gg(a, b, c, d, blk[i + 1] | 0, 5, -165796510); d = gg(d, a, b, c, blk[i + 6] | 0, 9, -1069501632);
    c = gg(c, d, a, b, blk[i + 11] | 0, 14, 643717713); b = gg(b, c, d, a, blk[i] | 0, 20, -373897302);
    a = gg(a, b, c, d, blk[i + 5] | 0, 5, -701558691); d = gg(d, a, b, c, blk[i + 10] | 0, 9, 38016083);
    c = gg(c, d, a, b, blk[i + 15] | 0, 14, -660478335); b = gg(b, c, d, a, blk[i + 4] | 0, 20, -405537848);
    a = gg(a, b, c, d, blk[i + 9] | 0, 5, 568446438); d = gg(d, a, b, c, blk[i + 14] | 0, 9, -1019803690);
    c = gg(c, d, a, b, blk[i + 3] | 0, 14, -187363961); b = gg(b, c, d, a, blk[i + 8] | 0, 20, 1163531501);
    a = gg(a, b, c, d, blk[i + 13] | 0, 5, -1444681467); d = gg(d, a, b, c, blk[i + 2] | 0, 9, -51403784);
    c = gg(c, d, a, b, blk[i + 7] | 0, 14, 1735328473); b = gg(b, c, d, a, blk[i + 12] | 0, 20, -1926607734);
    a = hh(a, b, c, d, blk[i + 5] | 0, 4, -378558); d = hh(d, a, b, c, blk[i + 8] | 0, 11, -2022574463);
    c = hh(c, d, a, b, blk[i + 11] | 0, 16, 1839030562); b = hh(b, c, d, a, blk[i + 14] | 0, 23, -35309556);
    a = hh(a, b, c, d, blk[i + 1] | 0, 4, -1530992060); d = hh(d, a, b, c, blk[i + 4] | 0, 11, 1272893353);
    c = hh(c, d, a, b, blk[i + 7] | 0, 16, -155497632); b = hh(b, c, d, a, blk[i + 10] | 0, 23, -1094730640);
    a = hh(a, b, c, d, blk[i + 13] | 0, 4, 681279174); d = hh(d, a, b, c, blk[i] | 0, 11, -358537222);
    c = hh(c, d, a, b, blk[i + 3] | 0, 16, -722521979); b = hh(b, c, d, a, blk[i + 6] | 0, 23, 76029189);
    a = hh(a, b, c, d, blk[i + 9] | 0, 4, -640364487); d = hh(d, a, b, c, blk[i + 12] | 0, 11, -421815835);
    c = hh(c, d, a, b, blk[i + 15] | 0, 16, 530742520); b = hh(b, c, d, a, blk[i + 2] | 0, 23, -995338651);
    a = ii(a, b, c, d, blk[i] | 0, 6, -198630844); d = ii(d, a, b, c, blk[i + 7] | 0, 10, 1126891415);
    c = ii(c, d, a, b, blk[i + 14] | 0, 15, -1416354905); b = ii(b, c, d, a, blk[i + 5] | 0, 21, -57434055);
    a = ii(a, b, c, d, blk[i + 12] | 0, 6, 1700485571); d = ii(d, a, b, c, blk[i + 3] | 0, 10, -1894986606);
    c = ii(c, d, a, b, blk[i + 10] | 0, 15, -1051523); b = ii(b, c, d, a, blk[i + 1] | 0, 21, -2054922799);
    a = ii(a, b, c, d, blk[i + 8] | 0, 6, 1873313359); d = ii(d, a, b, c, blk[i + 15] | 0, 10, -30611744);
    c = ii(c, d, a, b, blk[i + 6] | 0, 15, -1560198380); b = ii(b, c, d, a, blk[i + 13] | 0, 21, 1309151649);
    a = ii(a, b, c, d, blk[i + 4] | 0, 6, -145523070); d = ii(d, a, b, c, blk[i + 11] | 0, 10, -1120210379);
    c = ii(c, d, a, b, blk[i + 2] | 0, 15, 718787259); b = ii(b, c, d, a, blk[i + 9] | 0, 21, -343485551);
    a = (a + olda) | 0; b = (b + oldb) | 0; c = (c + oldc) | 0; d = (d + oldd) | 0;
  }
  const hex = (n) => {
    let s2 = '';
    for (let i = 0; i < 4; i++) s2 += ('0' + ((n >> (i * 8)) & 0xff).toString(16)).slice(-2);
    return s2;
  };
  return hex(a) + hex(b) + hex(c) + hex(d);
}

export function render(root) {
  const inp = T.input('email', 'alamat@contoh.com');
  const btn = T.btn('Bedah email', jalan, true);
  const btnMx = T.btn('Cek MX domain', () => cekMx(), false);
  const box = T.out();
  let terakhir = '';
  let domainTerakhir = '';

  function jalan() {
    const asli = inp.value.trim();
    const m = /^([^@\s]+)@([^@\s]+\.[^@\s]+)$/.exec(asli);
    if (!m) {
      T.notice(box, T.esc('Bentuk email belum benar. Contoh yang benar: nama@contoh.com'), 'error');
      terakhir = '';
      return;
    }
    const lokal = m[1];
    const domain = m[2].toLowerCase();
    domainTerakhir = domain;
    const penyedia = PENYEDIA[domain] || (DOMAIN_SEKALI_PAKAI.has(domain) ? 'Domain email sekali pakai' : null);
    const typo = TYPO[domain] || null;
    const alias = lokal.includes('+');
    const dasar = alias ? lokal.split('+')[0] : lokal;
    const titikGmail = /^(gmail|googlemail)\.com$/.test(domain) && dasar.includes('.');
    const hash = md5(asli.toLowerCase());
    const avatar = 'https://gravatar.com/avatar/' + hash + '?s=160&d=404';

    terakhir = asli.toLowerCase() + ' | domain ' + domain + (penyedia ? ' (' + penyedia + ')' : '');
    T.show(box, '');
    box.appendChild(T.calcResult({
      big: domain,
      label: penyedia || 'Penyedia tidak dikenali (domain sendiri atau layanan lain)',
      rows: [
        ['Bagian nama (lokal)', lokal],
        ['Nama dasar tanpa alias', dasar],
        ['Alias +tag', alias ? 'ya — semua surat masuk ke kotak yang sama' : 'tidak'],
        ['Titik Gmail', titikGmail ? 'diabaikan Gmail: nama.a.b = namaab' : 'tidak berlaku'],
        ['Domain sekali pakai', DOMAIN_SEKALI_PAKAI.has(domain) ? 'ya, rawan hilang' : 'tidak terdeteksi di daftar lokal'],
        ['Salah ketik umum', typo ? 'mungkin maksudnya ' + typo : 'tidak ada'],
        ['Hash MD5 (Gravatar)', hash],
      ],
      explain: 'Hash MD5 di atas adalah cara Gravatar menebak email. Sifatnya satu arah, tapi kalau alamatnya pernah bocor, hash ini bisa dicocokkan. Tool ini tidak mengirim email ke Gravatar: gambarnya cuma dimuat kalau kamu klik tombol di bawah.',
      note: 'Daftar domain sekali pakai disimpan lokal dan pendek (~20 domain) — bukan daftar lengkap. MX tidak dicek otomatis supaya tool tetap ringan dan tidak menyentuh jaringan tanpa kamu minta.',
    }));

    const av = T.el('<div style="margin-top:10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"></div>');
    av.innerHTML = '<button type="button" class="btn" id="gravBtn">Muat gambar Gravatar</button><span class="hint">Gambar 404 berarti tidak ada avatar publik.</span>';
    av.querySelector('#gravBtn').addEventListener('click', () => {
      const img = new Image();
      img.alt = 'Avatar Gravatar';
      img.width = 80;
      img.height = 80;
      img.style.borderRadius = '10px';
      img.onload = () => av.appendChild(img);
      img.onerror = () => av.appendChild(T.el('<span class="hint" style="color:var(--err)">Tidak ada avatar publik untuk hash ini.</span>'));
      img.src = avatar;
    });
    box.appendChild(av);
    box.appendChild(T.row(T.copyBtn(() => terakhir, 'Salin ringkasan')));
    box.appendChild(T.nextSteps([
      { id: 'cek-email-bocor', icon: '🕳️', name: 'Cek Email Bocor', desc: 'Lihat apakah email pernah bocor' },
      { id: 'username-laporan', icon: '🧾', name: 'Laporan Username', desc: 'Lacak nama pengguna' },
    ]));
  }

  async function cekMx() {
    if (!domainTerakhir) {
      T.notice(box, T.esc('Bedah email dulu supaya domainnya diketahui.'), 'info');
      return;
    }
    btnMx.disabled = true;
    const hasil = await mxDomain(domainTerakhir);
    btnMx.disabled = false;
    if (!hasil.ok) {
      T.notice(box, T.esc('MX gagal dicek: ' + (hasil.pesan || 'tidak diketahui')), 'error');
      return;
    }
    if (hasil.kosong) {
      T.notice(box, T.esc('Domain ' + domainTerakhir + ' tidak punya catatan MX — biasanya berarti domain itu tidak menerima email.'), 'info');
      return;
    }
    const baris = (hasil.jawaban || []).map((a) => String(a.data || '').replace(/^\d+\s+/, '')).filter(Boolean);
    T.notice(box, '<b>MX ' + T.esc(domainTerakhir) + '</b><br>' + T.esc(baris.join(', ') || 'kosong'), 'ok');
  }

  inp.addEventListener('input', () => { if (terakhir) jalan(); });
  root.appendChild(T.row(btn, btnMx));
  root.appendChild(T.field('Alamat email', inp, 'Dipakai lokal saja untuk memecah bagian-bagiannya.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Email tidak disimpan, tidak dikirim ke server tool ini. Yang keluar dari HP cuma saat kamu klik "Cek MX" (query DNS publik) atau "Muat gambar Gravatar".</p>'));

  T.onLeave(() => {
    inp.value = '';
  });
}
