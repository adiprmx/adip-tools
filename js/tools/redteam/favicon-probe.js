import { h as T } from '../../core.js';

export const meta = {
  id: 'favicon-probe',
  name: 'Favicon Probe',
  cat: 'redteam',
  icon: '🎯',
  desc: 'Tebak situs yang pernah dibuka di perangkat ini lewat cache favicon, tanpa izin storage.',
  keywords: 'favicon,cache,visited,deteksi,privasi,fingerprint,side channel,redteam',
  since: '6.23.0',
  online: true,
};

/* Teknik: gambar yang sudah ada di cache browser dimuat hampir instan dan
   tidak memicu permintaan jaringan. Yang belum pernah dibuka harus diunduh
   (atau gagal). Selisih waktu itu jadi sinyal "pernah dikunjungi".

   Batasnya nyata: hasil palsu muncul dari CDN bersama, favicon default yang
   sama, atau cache yang sudah dibersihkan. Karena itu hasil selalu ditandai
   "kemungkinan", bukan "pasti". */

const DAFTAR = [
  ['GitHub', 'https://github.com/favicon.ico'],
  ['GitLab', 'https://gitlab.com/favicon.ico'],
  ['YouTube', 'https://www.youtube.com/favicon.ico'],
  ['Google', 'https://www.google.com/favicon.ico'],
  ['Gmail', 'https://mail.google.com/favicon.ico'],
  ['Drive', 'https://drive.google.com/favicon.ico'],
  ['Facebook', 'https://www.facebook.com/favicon.ico'],
  ['Instagram', 'https://www.instagram.com/favicon.ico'],
  ['TikTok', 'https://www.tiktok.com/favicon.ico'],
  ['X', 'https://x.com/favicon.ico'],
  ['Reddit', 'https://www.reddit.com/favicon.ico'],
  ['Shopee', 'https://shopee.co.id/favicon.ico'],
  ['Tokopedia', 'https://www.tokopedia.com/favicon.ico'],
  ['Bukalapak', 'https://www.bukalapak.com/favicon.ico'],
  ['Traveloka', 'https://www.traveloka.com/favicon.ico'],
  ['Gojek', 'https://www.gojek.com/favicon.ico'],
  ['Grab', 'https://www.grab.com/favicon.ico'],
  ['Bank BCA', 'https://www.bca.co.id/favicon.ico'],
  ['Mandiri', 'https://www.bankmandiri.co.id/favicon.ico'],
  ['BRI', 'https://bri.co.id/favicon.ico'],
  ['BNI', 'https://www.bni.co.id/favicon.ico'],
  ['Netflix', 'https://www.netflix.com/favicon.ico'],
  ['Spotify', 'https://open.spotify.com/favicon.ico'],
  ['Discord', 'https://discord.com/favicon.ico'],
  ['Telegram', 'https://web.telegram.org/favicon.ico'],
  ['WhatsApp Web', 'https://web.whatsapp.com/favicon.ico'],
  ['Notion', 'https://www.notion.so/favicon.ico'],
  ['Figma', 'https://www.figma.com/favicon.ico'],
  ['Vercel', 'https://vercel.com/favicon.ico'],
  ['Cloudflare', 'https://dash.cloudflare.com/favicon.ico'],
];

const AMBANG_CEPAT = 40; // ms: di bawah ini dianggap dari cache

function ujiSatu(nama, url) {
  return new Promise((resolve) => {
    const img = new Image();
    const t0 = performance.now();
    let selesai = false;
    const beres = (ok) => {
      if (selesai) return;
      selesai = true;
      resolve({ nama, ms: performance.now() - t0, ok });
    };
    img.onload = () => beres(true);
    img.onerror = () => beres(false);
    setTimeout(() => beres(false), 3000);
    /* Tanpa cache-buster: kita justru ingin tahu apakah berkasnya sudah ada. */
    img.src = url;
  });
}

export function render(root) {
  const box = T.out();
  const status = T.el('<div class="hint" style="margin:6px 0 0"></div>');
  const btn = T.btn('Probe', jalan, true);
  let hasil = null;

  async function jalan() {
    btn.disabled = true;
    T.hide(box);
    hasil = [];
    try {
      for (let i = 0; i < DAFTAR.length; i++) {
        const [nama, url] = DAFTAR[i];
        status.textContent = 'Uji ' + (i + 1) + '/' + DAFTAR.length + ': ' + nama;
        const r = await ujiSatu(nama, url);
        hasil.push(r);
      }
      const cepat = hasil.filter((r) => r.ok && r.ms < AMBANG_CEPAT);
      const lama = hasil.filter((r) => r.ok && r.ms >= AMBANG_CEPAT);
      const gagal = hasil.filter((r) => !r.ok);

      T.show(box, '');
      box.appendChild(T.calcResult({
        big: cepat.length + ' situs',
        label: 'Kemungkinan pernah dibuka (favicon dari cache)',
        rows: [
          ['Cepat (<40 ms)', String(cepat.length)],
          ['Terunduh (>=40 ms)', String(lama.length)],
          ['Gagal / diblokir', String(gagal.length)],
        ],
        explain: 'Di bawah 40 ms berarti gambar sudah ada di cache perangkat — ciri situs pernah dikunjungi. Yang terunduh normal berarti belum pernah (atau cache dibersihkan).',
        note: 'Bukan bukti mutlak. Favicon default yang sama, CDN bersama, atau mode incognito bisa membuat hasil meleset. Anggap ini indikasi, bukan dakwaan.',
      }));

      if (cepat.length) {
        const d = T.el('<div style="margin-top:12px"></div>');
        d.innerHTML = '<div style="font-weight:700;font-size:13px;margin-bottom:6px">Dari cache</div>'
          + cepat.map((r) => '<div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid var(--line);font-size:12.5px">'
            + '<span>' + T.esc(r.nama) + '</span><span class="hint">' + r.ms.toFixed(1) + ' ms</span></div>').join('');
        box.appendChild(d);
      }
      status.textContent = 'Selesai. Coba jalankan dua kali: putaran kedua lebih akurat karena cache sudah terisi.';
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
      status.textContent = '';
    } finally {
      btn.disabled = false;
    }
  }

  root.appendChild(T.row(btn));
  root.appendChild(status);
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Ini demonstrasi side-channel cache: situs yang pernah kamu buka bisa ditebak tanpa membaca history. Mitigasinya: mode incognito, atau matikan cache lintas-situs di browser.</p>'));
  void hasil;
}
