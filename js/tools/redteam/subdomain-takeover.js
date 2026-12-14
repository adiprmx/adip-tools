import { h as T } from '../../core.js';
import { dnsQuery, csvSederhana, unduh, laporanMarkdown } from '../../osint-net.js';

export const meta = {
  id: 'subdomain-takeover',
  name: 'Subdomain Takeover',
  cat: 'redteam',
  icon: '🪝',
  desc: 'Cari subdomain yang CNAME-nya menggantung ke layanan mati — bisa diklaim orang lain.',
  keywords: 'subdomain,takeover,cname,dangling,github pages,heroku,s3,netlify,redteam',
  since: '6.23.0',
  online: true,
};

/* Fingerprint: ciri halaman "layanan ini belum diklaim". Kalau CNAME
   menunjuk ke layanan itu DAN halamannya membalas salah satu ciri ini,
   subdomain tersebut bisa diambil alih. */
const LAYANAN = [
  { nama: 'GitHub Pages', pola: /There isn.t a GitHub Pages site here|404.*GitHub Pages/i, ciri: ['github.io'] },
  { nama: 'Heroku', pola: /No such app|heroku \| No such app|no-such-app/i, ciri: ['herokuapp.com', 'herokudns.com'] },
  { nama: 'AWS S3', pola: /NoSuchBucket|The specified bucket does not exist/i, ciri: ['s3.amazonaws.com', 's3-website', 'cloudfront.net'] },
  { nama: 'Netlify', pola: /Not Found - Request ID|site not found/i, ciri: ['netlify.app', 'netlify.com'] },
  { nama: 'Vercel', pola: /DEPLOYMENT_NOT_FOUND|The deployment could not be found/i, ciri: ['vercel.app', 'vercel-dns.com'] },
  { nama: 'Azure', pola: /404 Web Site not found|This web app is stopped/i, ciri: ['azurewebsites.net', 'cloudapp.azure.com', 'trafficmanager.net'] },
  { nama: 'Shopify', pola: /Sorry, this shop is currently unavailable|Only one step more/i, ciri: ['myshopify.com'] },
  { nama: 'Tumblr', pola: /Whatever you were looking for doesn.t currently exist at this address/i, ciri: ['tumblr.com'] },
  { nama: 'WordPress.com', pola: /doesn.t exist|Do you want to register/i, ciri: ['wordpress.com'] },
  { nama: 'Surge.sh', pola: /project not found/i, ciri: ['surge.sh'] },
  { nama: 'Bitbucket', pola: /Repository not found/i, ciri: ['bitbucket.io'] },
  { nama: 'Fastly', pola: /Fastly error: unknown domain/i, ciri: ['fastly.net', 'global.ssl.fastly.net'] },
  { nama: 'Pantheon', pola: /The gods are wise|404 unknown site/i, ciri: ['pantheonsite.io'] },
  { nama: 'Readme.io', pola: /Project doesnt exist|project not found/i, ciri: ['readme.io'] },
  { nama: 'Render', pola: /Service Suspended|no server is available|is currently unavailable/i, ciri: ['onrender.com'] },
  { nama: 'Railway', pola: /Application not found|railway app (is )?not/i, ciri: ['railway.app', 'up.railway.app'] },
  { nama: 'Fly.io', pola: /App not found|Could not find app/i, ciri: ['fly.dev'] },
  { nama: 'Webflow', pola: /This site was not found|Webflow/i, ciri: ['webflow.io'] },
  { nama: 'Ghost', pola: /Site not found|Ghost/i, ciri: ['ghost.io'] },
  { nama: 'Cargo', pola: /404|not found/i, ciri: ['cargo.site'] },
  { nama: 'Bubble', pola: /This app is not published|Bubble/i, ciri: ['bubbleapps.io'] },
  { nama: 'ReadTheDocs', pola: /not found|Read the Docs/i, ciri: ['readthedocs.io'] },
  { nama: 'Statuspage', pola: /page not found|Statuspage/i, ciri: ['statuspage.io'] },
];

export function render(root) {
  const inDomain = T.input('text', 'contoh.com (atau daftar subdomain, pisah koma)');
  const inRelay = T.input('url', 'relay (wajib untuk memeriksa halaman)');
  const status = T.el('<div class="hint" style="margin:6px 0 0;white-space:pre-line" aria-live="polite"></div>');
  const box = T.out();
  const btn = T.btn('Periksa', jalan, true);
  const btnExport = T.btn('Ekspor', () => ekspor(), false, true);
  let hasil = null;

  function relay() {
    const v = inRelay.value.trim() || (localStorage.getItem('osint.relay') || '');
    return v ? v.replace(/\/+$/, '') : null;
  }

  async function halaman(url) {
    const r = relay();
    if (!r) return null;
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 15000);
    /* Promise.race: fetch bisa selesai tapi body-nya menggantung (kejadian
       nyata: macet di item ke-2). Batas keras 12 detik di sini. */
    const kerja = (async () => {
      const res = await fetch(r + '?url=' + encodeURIComponent(url), { signal: c.signal });
      const teks = await res.text();
      return { status: res.status, teks };
    })();
    try {
      const hasil = await Promise.race([
        kerja,
        new Promise((_, tolak) => setTimeout(() => tolak(new Error('timeout')), 12000)),
      ]);
      clearTimeout(t);
      return hasil;
    } catch (e) {
      clearTimeout(t);
      try { c.abort(); } catch (x) { /* sudah */ }
      return null;
    }
  }

  async function periksa(nama) {
    const cn = await dnsQuery(nama, 'CNAME');
    const cnNama = cn.ok && !cn.kosong ? (cn.jawaban || []).map((x) => String(x.data || '')).filter(Boolean) : [];
    const a = cnNama.length ? [] : ((await dnsQuery(nama, 'A')).jawaban || []).map((x) => String(x.data || ''));
    const target = cnNama[0] || '';
    const layanan = LAYANAN.find((l) => l.ciri.some((c) => target.toLowerCase().includes(c)));
    const h = await halaman('https://' + nama + '/');
    const ciri = layanan && h ? layanan.pola.test(h.teks || '') : false;
    return {
      nama, cname: target || '-', ip: a.slice(0, 2).join(', ') || '-',
      layanan: layanan ? layanan.nama : 'domain sendiri / tak dikenal',
      status: h ? h.status : 0,
      rentan: Boolean(layanan && ciri),
      catatan: layanan && !ciri ? 'CNAME ke layanan, tapi halaman tidak menunjukkan ciri mati' : (layanan && ciri ? 'CIRI COCOK — kandidat takeover' : ''),
    };
  }

  async function jalan() {
    const mentah = inDomain.value.split(/[\s,]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (!mentah.length) { T.notice(box, T.esc('Isi minimal satu domain/subdomain.'), 'info'); return; }
    if (!relay()) { T.notice(box, T.esc('Isi relay dulu untuk memeriksa halaman.'), 'error'); return; }
    try { localStorage.setItem('osint.relay', inRelay.value.trim()); } catch (e) { /* penuh */ }

    btn.disabled = true;
    T.hide(box);
    hasil = [];
    try {
      for (let i = 0; i < mentah.length; i++) {
        status.textContent = 'Periksa ' + (i + 1) + '/' + mentah.length + ': ' + mentah[i];
        hasil.push(await periksa(mentah[i]));
      }
      const rentan = hasil.filter((h) => h.rentan);
      T.show(box, '');
      box.appendChild(T.calcResult({
        big: rentan.length + ' kandidat',
        label: 'Subdomain yang bisa diambil alih',
        rows: [
          ['Diperiksa', String(hasil.length)],
          ['CNAME ke layanan', String(hasil.filter((h) => h.layanan !== 'domain sendiri / tak dikenal').length)],
          ['Ciri halaman mati', String(rentan.length)],
        ],
        explain: rentan.length
          ? 'Prioritas: ' + rentan.map((h) => h.nama).join(', ') + '. CNAME menunjuk layanan dan halamannya membalas ciri "belum diklaim".'
          : 'Tidak ada kandidat dari daftar ciri ini. CNAME menggantung tetap bisa jadi peluang kalau layanannya tidak ada di daftar.',
        note: 'Kandidat ≠ berhasil diklaim. Klaim sebenarnya butuh akun di layanan itu dan nama yang sama — dan hanya sah kalau target mengizinkannya.',
      }));

      const t = T.el('<div style="margin-top:12px"></div>');
      t.innerHTML = hasil.map((h) => '<div style="padding:6px 0;border-bottom:1px solid var(--line);font-size:12px;line-height:1.5">'
        + '<b style="color:' + (h.rentan ? 'var(--err)' : 'inherit') + '">' + T.esc(h.nama) + (h.rentan ? ' ⚠️' : '') + '</b>'
        + '<div class="hint">' + T.esc(h.cname) + ' · ' + T.esc(h.layanan) + ' · HTTP ' + h.status + (h.catatan ? ' · ' + T.esc(h.catatan) : '') + '</div></div>').join('');
      box.appendChild(t);
      status.textContent = 'Selesai: ' + rentan.length + ' kandidat dari ' + hasil.length + '.';
      btnExport.disabled = false;
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
      status.textContent = '';
    } finally {
      btn.disabled = false;
    }
  }

  function ekspor() {
    if (!hasil) return;
    const baris = hasil.map((h) => [h.nama, h.cname, h.layanan, h.status, h.rentan ? 'KANDIDAT' : '']);
    unduh(csvSederhana(['subdomain', 'cname', 'layanan', 'http', 'status'], baris), 'takeover.csv', 'text/csv');
    unduh(laporanMarkdown('Kandidat subdomain takeover', [
      { judul: 'Ringkasan', baris: ['Diperiksa: ' + hasil.length, 'Kandidat: ' + hasil.filter((h) => h.rentan).length] },
      { judul: 'Detail', tabel: [['subdomain', 'cname', 'layanan', 'http', 'status'], ...baris] },
    ]), 'takeover.md', 'text/markdown');
    status.textContent = 'CSV + MD diunduh.';
  }

  let r = '';
  try { r = localStorage.getItem('osint.relay') || ''; } catch (e) { r = ''; }
  inRelay.value = r;

  root.appendChild(T.row(btn, btnExport));
  root.appendChild(status);
  root.appendChild(T.field('Target', inDomain, 'Domain atau daftar subdomain. Boleh target orang lain — probe hanya GET.'));
  root.appendChild(T.field('Relay', inRelay, 'Wajib. Butuh CLONE_ALL=1.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">24 layanan diperiksa (GitHub Pages, Heroku, S3, Netlify, Vercel, Azure, Shopify, Tumblr, WordPress, Surge, Bitbucket, Fastly, Pantheon, Readme). Ciri dicocokkan dengan isi halaman, bukan cuma DNS.</p>'));
}
