/* ============================================================
   shortlink-situs.js — basis data pemendek tautan.

   BUKAN tool (tidak masuk manifest). Dipakai tool bypass-shortlink
   untuk mengenali domain dan memilih teknik.

   Kelas:
     A = redirect murni (301/302)          — paling mudah
     B = halaman perantara (anchor klik)   — mudah
     C = JS + timer / POST                 — sedang
     D = captcha / syarat sosial           — sulit (manual)

   Bentuk ringkas: 'domain': [kelas, nama, catatan]
   Domain tanpa subdomain berlaku untuk semua subdomainnya.
   ============================================================ */

export const SHORTLINK = {
  /* ---------------- A. redirect murni, global ---------------- */
  'bit.ly': ['A', 'Bitly', 'terukur 8/8 lulus'],
  'j.mp': ['A', 'Bitly (j.mp)'],
  'bitly.is': ['A', 'Bitly'],
  'bit.do': ['A', 'Bit.do'],
  't.co': ['A', 'X / Twitter', 'terukur 3/3 lulus'],
  'tinyurl.com': ['A', 'TinyURL', 'parsial: klien bot dapat /preview/deprecated'],
  'tiny.one': ['A', 'TinyURL'],
  'tiny.cc': ['A', 'Tiny.cc'],
  'is.gd': ['A', 'is.gd'],
  'v.gd': ['B', 'v.gd', 'halaman perantara anchor biglink'],
  'da.gd': ['A', 'da.gd'],
  'clck.ru': ['A', 'Yandex Clck'],
  'goo.gl': ['X', 'Google URL Shortener', 'ditutup 25 Agu 2025; sebagian link masih hidup'],
  'g.co': ['A', 'Google'],
  'ow.ly': ['A', 'Hootsuite'],
  'buff.ly': ['A', 'Buffer'],
  'dlvr.it': ['A', 'dlvr.it'],
  'lnkd.in': ['A', 'LinkedIn'],
  'wp.me': ['A', 'WordPress.com'],
  'fb.me': ['A', 'Facebook'],
  'youtu.be': ['A', 'YouTube'],
  'youtube.com/redirect': ['A', 'YouTube redirect'],
  'amzn.to': ['A', 'Amazon', 'terukur 3/3'],
  'a.co': ['A', 'Amazon'],
  't.ly': ['A', 'T.LY'],
  'rb.gy': ['A', 'Rebrandly'],
  'rebrand.ly': ['A', 'Rebrandly', 'terukur 2/2'],
  'cutt.ly': ['A', 'Cuttly', 'terukur 2/3'],
  'cutt.us': ['C', 'Cutt.us', 'kadang interstitial'],
  'short.io': ['A', 'Short.io'],
  'shrtco.de': ['A', 'shrtcode'],
  'spoo.me': ['A', 'Spoo.me'],
  'ulvis.net': ['A', 'Ulvis'],
  '1pt.co': ['A', '1pt'],
  'cleanuri.com': ['A', 'CleanURI'],
  'urlz.fr': ['A', 'urlz.fr'],
  'kutt.it': ['A', 'Kutt'],
  'shrturl.co': ['A', 'Shrturl'],
  'shorturl.at': ['A', 'ShortURL.at'],
  'shorturl.gg': ['A', 'ShortURL.gg'],
  'bl.ink': ['A', 'Bl.ink'],
  'snip.ly': ['B', 'Sniply', 'ada overlay'],
  'lnk.to': ['A', 'Linkfire'],
  'tr.ee': ['B', 'tr.ee', 'halaman perantara'],
  'u.to': ['A', 'u.to'],
  'x.co': ['A', 'GoDaddy x.co'],
  'zpr.io': ['A', 'zpr.io'],
  'vzt.link': ['B', 'VZT'],
  'urlgeni.us': ['A', 'URLgenius'],
  'sforce.co': ['A', 'Salesforce'],
  'msft.it': ['A', 'Microsoft'],
  'aka.ms': ['A', 'Microsoft'],
  'redir.ph': ['A', 'Redir.ph'],
  'qptr.ru': ['A', 'qptr'],
  'u.nu': ['A', 'u.nu'],
  'l8.nu': ['A', 'l8.nu'],
  'mzl.la': ['A', 'Mozilla'],
  'n.pr': ['A', 'NPR'],
  'nyp.st': ['A', 'New York Post'],
  'on.ft.com': ['A', 'Financial Times'],
  'onforb.es': ['A', 'Forbes'],
  'tcrn.ch': ['A', 'TechCrunch'],
  'ti.me': ['A', 'TIME'],
  'tnw.to': ['A', 'TNW'],
  'wapo.st': ['A', 'Washington Post'],
  'yhoo.it': ['A', 'Yahoo'],
  'spr.ly': ['A', 'Sprout Social'],
  'po.st': ['B', 'po.st'],
  'qr.ae': ['A', 'Quora'],
  'spoti.fi': ['A', 'Spotify'],
  'apple.co': ['A', 'Apple'],
  'ig.me': ['A', 'Instagram DM'],
  'vm.tiktok.com': ['A', 'TikTok'],
  'vt.tiktok.com': ['A', 'TikTok'],
  'discord.gg': ['A', 'Discord invite'],
  'wa.me': ['A', 'WhatsApp'],
  'chat.whatsapp.com': ['A', 'WhatsApp grup'],
  't.me': ['A', 'Telegram'],
  'redd.it': ['A', 'Reddit'],
  'b23.tv': ['A', 'Bilibili'],
  't.cn': ['A', 'Sina Weibo'],
  'dwz.cn': ['A', 'Baidu'],
  'url.cn': ['A', 'Tencent'],
  'm.tb.cn': ['A', 'Taobao'],
  'c.tb.cn': ['A', 'Taobao'],
  's.click.taobao.com': ['A', 'Taobao affiliate'],
  'u.jd.com': ['A', 'JD.com'],
  'url.kr': ['A', 'Korea'],
  'me2.do': ['B', 'me2.do'],
  'han.gl': ['A', 'han.gl'],
  'kko.to': ['A', 'Kakao'],
  'qrco.de': ['A', 'QR Code Generator'],
  'w.wiki': ['A', 'Wikimedia'],
  'dub.co': ['A', 'Dub', 'pendatang baru populer 2023+'],
  'dub.sh': ['A', 'Dub'],
  't2m.io': ['A', 'T2M'],
  'y.gy': ['A', 'y.gy'],
  'urlr.me': ['A', 'URLR (Eropa)'],
  'replug.io': ['B', 'Replug'],
  'polr.me': ['A', 'Polr (self-host)'],
  'yourls.org': ['A', 'YOURLS (self-host)'],
  'cli.gs': ['X', 'cli.gs', 'pernah diretas, tutup'],
  'tr.im': ['X', 'tr.im', 'tutup 2009'],
  'u.nu': ['X', 'u.nu', 'tutup 2010'],
  'bitly.me': ['A', 'Bitly (lama)'],

  /* ---------------- B. Indonesia ---------------- */
  's.id': ['B', 'S.id', 'interstitial; terukur: 1 tembus, 1 konfirmasi'],
  'surl.id': ['B', 'Surl.id'],
  'vlink.id': ['B', 'Vlink.id'],
  'link.id': ['B', 'Link.id'],
  'bicolink.com': ['D', 'Bicolink', 'safelink iklan + Cloudflare Turnstile (terdeteksi 13 Des); pakai Captcha Solver'],
  'bico.link': ['C', 'Bicolink'],
  'lynk.id': ['B', 'Lynk.id', 'bio link; terukur 1/3'],
  'idntimes.link': ['A', 'IDN Times'],
  'trib.al': ['A', 'Tribun/Storyful', 'terukur 1/1'],
  'detik.id': ['A', 'Detik'],
  'kompas.id': ['A', 'Kompas'],
  'klik.link': ['B', 'Klik.link'],
  'ringkas.id': ['B', 'Ringkas.id'],
  'pangkas.id': ['B', 'Pangkas.id'],
  'potong.link': ['B', 'Potong.link'],
  'pendek.id': ['B', 'Pendek.id'],
  'singkat.id': ['B', 'Singkat.id'],
  'snk.id': ['B', 'Snk.id'],
  'taplink.id': ['B', 'Taplink'],
  'kumpul.id': ['B', 'Kumpul.id'],
  'linktr.ee': ['B', 'Linktree', 'bio link; terukur 1/1'],
  'bio.link': ['B', 'Bio.link'],
  'beacons.ai': ['B', 'Beacons'],
  'carrd.co': ['B', 'Carrd'],
  'comunnity.id': ['B', 'Community.id'],
  's.wikimedia.id': ['A', 'Wikimedia ID'],

  /* ---------------- C. JS + timer (monetisasi) ---------------- */
  'ouo.io': ['C', 'ouo.io', 'base64 ?s= atau form /go/'],
  'ouo.press': ['C', 'ouo.press'],
  'ouo.today': ['C', 'ouo.today'],
  'adf.ly': ['C', 'AdFly', 'ysmm decoder'],
  'bc.vc': ['C', 'BC.VC'],
  'sh.st': ['C', 'Shorte.st'],
  'soo.gd': ['C', 'Soo.gd'],
  'shrinkme.io': ['C', 'ShrinkMe', 'terukur 0/3 (timer JS)'],
  'shrinke.me': ['C', 'ShrinkMe'],
  'shrinkearn.com': ['C', 'ShrinkEarn'],
  'exe.io': ['C', 'Exe.io'],
  'exee.io': ['C', 'Exee.io'],
  'exey.io': ['C', 'Exey.io'],
  'mboost.me': ['C', 'mBoost'],
  'clk.sh': ['C', 'Clk.sh'],
  'sfile.co': ['C', 'SFile', 'terukur 3/3'],
  'sfile.mobi': ['C', 'SFile'],
  'sfile.io': ['C', 'SFile'],
  'linkvertise.com': ['C', 'Linkvertise', 'ada API publik; terukur 1/3'],
  'linkvertise.net': ['C', 'Linkvertise'],
  'loot-link.com': ['C', 'Loot'],
  'lootlinks.com': ['C', 'Loot'],
  'lootdest.com': ['C', 'Loot'],
  'tei.ai': ['C', 'Tei.ai'],
  'za.gl': ['C', 'Za.gl'],
  'zagl.xyz': ['C', 'Za.gl'],
  'clicksfly.com': ['C', 'ClicksFly'],
  'shortwk.com': ['C', 'Shortwk'],
  'gplinks.in': ['C', 'GPLinks'],
  'gplinks.co': ['C', 'GPLinks'],
  'tnlink.in': ['C', 'TNLink'],
  'tnshort.net': ['C', 'TNShort'],
  'link1s.com': ['C', 'Link1s'],
  'oii.la': ['C', 'Oii.la'],
  'oii.io': ['C', 'Oii.io'],
  'tii.ai': ['C', 'Tii.ai'],
  'tii.la': ['C', 'Tii.la'],
  'tii.pw': ['C', 'Tii.pw'],
  'cuty.io': ['C', 'Cuty.io'],
  'ez4short.com': ['C', 'Ez4Short'],
  'cpmlink.net': ['C', 'CPMLink'],
  'indianshortner.in': ['C', 'IndianShortner'],
  'urlsopen.com': ['C', 'UrlsOpen'],
  'flyad.io': ['C', 'FlyAd'],
  'drivemedia.co': ['C', 'DriveMedia'],
  'boost.ink': ['D', 'Boost.ink', 'captcha'],

  /* keluarga gestyy — satu kode, banyak domain */
  'gestyy.com': ['C', 'Gestyy'],
  'festyy.com': ['C', 'Gestyy (festyy)'],
  'destyy.com': ['C', 'Gestyy (destyy)'],
  'cetyy.com': ['C', 'Gestyy (cetyy)'],
  'corneey.com': ['C', 'Gestyy (corneey)'],
  'ceesty.com': ['C', 'Gestyy (ceesty)'],

  /* ---------------- D. captcha / syarat sosial ---------------- */
  'sub2unlock.com': ['D', 'Sub2Unlock', 'wajib subscribe/join; terukur 0/1'],
  'sub2unlock.net': ['D', 'Sub2Unlock'],
  'sub2unlock.io': ['D', 'Sub2Unlock'],
  'droplink.co': ['D', 'DropLink'],
  'safelinku.com': ['D', 'SafeLinkU'],
  'safelinkme.com': ['D', 'SafeLinkMe'],
  'aylink.co': ['D', 'AYLink'],
  'upfiles.com': ['D', 'UpFiles'],
  'shrinkme.ink': ['D', 'ShrinkMe', 'kadang captcha'],

  /* ---------------- wrapper / safelink ---------------- */
  'href.li': ['A', 'Referrer hider'],
  'anonym.to': ['A', 'Anonym.to'],
  'nullrefer.com': ['A', 'NullRefer'],
  'dereferer.org': ['A', 'Dereferer'],
  'l.facebook.com': ['A', 'Facebook link shim'],
  'lm.facebook.com': ['A', 'Facebook link shim'],
  'l.instagram.com': ['A', 'Instagram link shim'],
  'nam11.safelinks.protection.outlook.com': ['A', 'Outlook SafeLinks'],
  'urldefense.proofpoint.com': ['B', 'Proofpoint URL Defense'],
  'linkprotect.cudasvc.com': ['B', 'Barracuda'],
  'protect.mimecast.com': ['B', 'Mimecast'],
  'www.google.com/url': ['A', 'Google redirect'],
};

/* Kelas → tingkat kesulitan yang bisa dijanjikan secara jujur. */
export const KELAS_INFO = {
  A: { nama: 'redirect murni', peluang: 'sangat tinggi', cara: 'ikuti 301/302' },
  B: { nama: 'halaman perantara', peluang: 'tinggi', cara: 'ambil anchor tujuan' },
  C: { nama: 'JS + timer', peluang: 'sedang', cara: 'meta/script/form/dekoder' },
  D: { nama: 'captcha / sosial', peluang: 'rendah', cara: 'buka manual' },
  X: { nama: 'sudah tutup', peluang: 'tergantung arsip', cara: 'sebagian link masih redirect' },
};

export function kenali(host) {
  if (!host) return null;
  const h = String(host).toLowerCase().replace(/^www\./, '');
  if (SHORTLINK[h]) return { domain: h, ...(Array.isArray(SHORTLINK[h]) ? { kelas: SHORTLINK[h][0], nama: SHORTLINK[h][1], catatan: SHORTLINK[h][2] || '' } : SHORTLINK[h]) };
  /* coba akhiran (mis. abc.sub2unlock.com) */
  const kunci = Object.keys(SHORTLINK).find((k) => h === k || h.endsWith('.' + k));
  if (kunci) {
    const v = SHORTLINK[kunci];
    return { domain: kunci, kelas: v[0], nama: v[1], catatan: v[2] || '' };
  }
  return null;
}

export const JUMLAH = Object.keys(SHORTLINK).length;


/* ============================================================
   POPULER — urutan prioritas. Ini yang paling sering ditemui
   di dunia nyata (medsos, marketplace, publisher Indonesia).
   Dipakai tool untuk menampilkan jalur cepat dan urutan uji.
   ============================================================ */
export const POPULER = [
  'bit.ly', 't.co', 'tinyurl.com', 'youtu.be', 's.id', 'bicolink.com',
  'rebrand.ly', 'cutt.ly', 'linktr.ee', 'lynk.id', 't.ly', 'is.gd',
  'v.gd', 'clck.ru', 'da.gd', 'shrinkme.io', 'ouo.io', 'adf.ly',
  'exe.io', 'sfile.co', 'linkvertise.com', 'sub2unlock.com',
  'trib.al', 'idntimes.link', 'amzn.to', 'wa.me', 't.me', 'discord.gg',
];

export function populerInfo() {
  return POPULER.map((d) => {
    const k = kenali(d);
    return k ? k : { domain: d, kelas: '?', nama: d, catatan: 'belum didata' };
  });
}
