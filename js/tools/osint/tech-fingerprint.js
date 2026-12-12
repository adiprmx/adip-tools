import { h as T } from '../../core.js';
import { dnsQuery, ambil, ambilTeks, setRelay, relaySekarang, rdap } from '../../osint-net.js';

export const meta = {
  id: 'tech-fingerprint',
  name: 'Fingerprint Stack',
  cat: 'osint',
  icon: '🔬',
  desc: 'Tebak server, CDN, framework, dan WAF dari DNS, sertifikat, dan isi halaman.',
  keywords: 'fingerprint,tech stack,waf,cdn,server,framework,recon,osint',
  since: '6.23.0',
  online: true,
};

/* Dua tingkat keyakinan, ditampilkan berbeda:
   - "pasti"   : dari DNS/sertifikat/ASN (data publik, tidak bisa ditipu isi halaman)
   - "petunjuk": dari pola di HTML — bisa dipalsukan atau berubah kapan saja */

const POLA = [
  [/__NEXT_DATA__|_next\/static/i, 'Next.js', 'petunjuk'],
  [/window\.__NUXT__|\/_nuxt\//i, 'Nuxt', 'petunjuk'],
  [/data-reactroot|react-dom/i, 'React', 'petunjuk'],
  [/\bng-version=|ng-app=/i, 'Angular', 'petunjuk'],
  [/wp-content|wp-includes/i, 'WordPress', 'petunjuk'],
  [/\/sites\/default\/files|Drupal\.settings/i, 'Drupal', 'petunjuk'],
  [/cdn\.shopify\.com|Shopify\.theme/i, 'Shopify', 'petunjuk'],
  [/static\.parastorage\.com|wix\.com/i, 'Wix', 'petunjuk'],
  [/squarespace\.com/i, 'Squarespace', 'petunjuk'],
  [/laravel_session|XSRF-TOKEN/i, 'Laravel', 'petunjuk'],
  [/__cf_bm|cf_chl_|cloudflare/i, 'Cloudflare (challenge/WAF)', 'petunjuk'],
  [/Attention Required|Just a moment\.\.\./i, 'Cloudflare challenge aktif', 'petunjuk'],
  [/incapsula|_Incapsula_Resource/i, 'Imperva Incapsula', 'petunjuk'],
  [/akamai|_abck|ak_bmsc/i, 'Akamai', 'petunjuk'],
  [/datadome|dd_cookie_test/i, 'DataDome', 'petunjuk'],
  [/sucuri|X-Sucuri-ID/i, 'Sucuri', 'petunjuk'],
  [/Vercel|vercel-dns/i, 'Vercel', 'petunjuk'],
  [/netlify/i, 'Netlify', 'petunjuk'],
  [/github\.io|pages\.github/i, 'GitHub Pages', 'petunjuk'],
  [/firebase|firebaseapp/i, 'Firebase', 'petunjuk'],
  [/sentry\.io|Sentry\.init/i, 'Sentry (logging klien)', 'petunjuk'],
  [/google-analytics|googletagmanager/i, 'Google Analytics/GTM', 'petunjuk'],
  [/fonts\.googleapis\.com/i, 'Google Fonts', 'petunjuk'],
  [/graphql/i, 'Endpoint GraphQL disebut', 'petunjuk'],
];

export function render(root) {
  const inDomain = T.input('text', 'contoh.com');
  const inRelay = T.input('url', 'https://osint-relay.nama.workers.dev (opsional, untuk baca HTML)');
  const status = T.el('<div class="hint" style="margin:6px 0 0;white-space:pre-line" aria-live="polite"></div>');
  const box = T.out();
  const btn = T.btn('Deteksi', jalan, true);
  let data = null;

  function muatRelay() {
    let v = '';
    try { v = localStorage.getItem('osint.relay') || ''; } catch (e) { v = ''; }
    inRelay.value = v;
    setRelay(v || null);
  }
  inRelay.addEventListener('change', () => {
    const v = inRelay.value.trim();
    setRelay(v || null);
    try { localStorage.setItem('osint.relay', v || ''); } catch (e) { /* penyimpanan penuh */ }
    status.textContent = v ? 'Relay aktif: HTML halaman akan dibaca.' : 'Relay kosong: deteksi hanya dari DNS + sertifikat.';
  });

  function bersih(v) {
    const s = String(v).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/?#].*$/, '');
    return /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/.test(s) ? s : null;
  }

  async function jalan() {
    const d = bersih(inDomain.value);
    if (!d) { T.notice(box, T.esc('Domain tidak valid.'), 'error'); return; }
    btn.disabled = true;
    T.hide(box);
    const temuan = [];
    try {
      status.textContent = 'DNS: NS / A / MX…';
      const [ns, a, mx] = await Promise.all([dnsQuery(d, 'NS'), dnsQuery(d, 'A'), dnsQuery(d, 'MX')]);
      const nsNama = ns.ok ? (ns.jawaban || []).map((x) => String(x.data || '')).filter(Boolean) : [];
      const aIp = a.ok ? (a.jawaban || []).map((x) => String(x.data || '')).filter(Boolean) : [];
      const mxNama = mx.ok ? (mx.jawaban || []).map((x) => String(x.data || '')).filter(Boolean) : [];

      if (nsNama.some((n) => /cloudflare/i.test(n))) temuan.push(['pasti', 'Cloudflare (nameserver)', nsNama.join(', ')]);
      if (nsNama.some((n) => /vercel/i.test(n))) temuan.push(['pasti', 'Vercel (nameserver)', 'vercel-dns']);
      if (nsNama.some((n) => /awsdns|route53/i.test(n))) temuan.push(['pasti', 'AWS Route 53', nsNama.join(', ')]);
      if (nsNama.some((n) => /digitalocean/i.test(n))) temuan.push(['pasti', 'DigitalOcean', nsNama.join(', ')]);
      if (mxNama.some((m) => /google|gmail/i.test(m))) temuan.push(['pasti', 'Email: Google Workspace', mxNama.join(', ')]);
      if (mxNama.some((m) => /outlook|protection\.outlook/i.test(m))) temuan.push(['pasti', 'Email: Microsoft 365', mxNama.join(', ')]);
      if (mxNama.some((m) => /zoho/i.test(m))) temuan.push(['pasti', 'Email: Zoho', mxNama.join(', ')]);
      if (mxNama.some((m) => /cloudflare/i.test(m))) temuan.push(['pasti', 'Email routing Cloudflare', mxNama.join(', ')]);

      if (aIp.length) {
        status.textContent = 'ASN pemilik IP…';
        const r = await ambil('https://ipwho.is/' + encodeURIComponent(aIp[0]));
        if (r.ok && r.data && r.data.success !== false) {
          temuan.push(['pasti', 'Hosting / ASN', (r.data.connection && (r.data.connection.isp || r.data.connection.org) || r.data.isp || '-')
            + (r.data.connection && r.data.connection.asn ? ' (AS' + r.data.connection.asn + ')' : '')]);
          if (r.data.country) temuan.push(['pasti', 'Lokasi IP', r.data.country + (r.data.city ? ', ' + r.data.city : '')]);
        }
      }

      status.textContent = 'Sertifikat (CT)…';
      const ct = await ambil('https://crt.sh/?q=' + encodeURIComponent('%25.' + d) + '&output=json');
      if (ct.ok) {
        try {
          const arr = JSON.parse(ct.teks || '[]');
          if (Array.isArray(arr) && arr.length) {
            const issuer = arr.find((x) => x.issuer_name)?.issuer_name || '';
            if (issuer) temuan.push(['pasti', 'Penerbit sertifikat', String(issuer).replace(/^C\s*=\s*\w+,\s*/i, '').slice(0, 90)]);
          }
        } catch (e) { /* crt.sh kadang balas HTML 502 */ }
      }

      status.textContent = 'Mencari jejak di DNS saja…';
      const sub = await dnsQuery('www.' + d, 'CNAME');
      if (sub.ok && !sub.kosong) {
        const cn = (sub.jawaban || []).map((x) => String(x.data || '')).join(', ');
        if (cn) temuan.push(['pasti', 'www → CNAME', cn]);
      }

      let html = '';
      if (relaySekarang()) {
        status.textContent = 'Membaca HTML lewat relay…';
        const h = await ambilTeks('https://' + d + '/');
        if (h.ok) html = h.teks || '';
        else temuan.push(['petunjuk', 'Relay gagal', h.pesan || ('HTTP ' + h.status)]);
      }

      if (html) {
        POLA.forEach(([re, nama]) => { if (re.test(html)) temuan.push(['petunjuk', nama, 'pola di HTML']); });
      }

      data = { domain: d, waktu: new Date().toISOString(), relay: Boolean(relaySekarang()), temuan, ns: nsNama, a: aIp, mx: mxNama };
      if (!temuan.length) {
        T.notice(box, T.esc('Tidak ada jejak yang dikenali. Kalau tanpa relay, isi HTML memang tidak bisa dibaca — itu batas CORS, bukan berarti situsnya kosong.'), 'info');
      } else {
        T.show(box, '');
        box.appendChild(T.calcResult({
          big: String(temuan.length) + ' jejak',
          label: 'Yang bisa dipastikan tentang ' + d,
          rows: temuan.slice(0, 9).map(([tingkat, nama, detail]) => [nama, (tingkat === 'pasti' ? '✓ ' : '~ ') + String(detail).slice(0, 70)]),
          explain: 'Tanda ✓ berasal dari DNS/sertifikat/ASN — publik dan sulit dipalsukan. Tanda ~ berasal dari pola HTML: bisa salah karena template atau challenge WAF.',
          note: 'Tanpa relay, isi HTML tidak dibaca (CORS), jadi framework di halaman tidak bisa dipastikan — hanya infrastruktur yang kelihatan dari DNS.',
        }));
        box.appendChild(T.el('<p class="hint" style="margin-top:8px;line-height:1.6">Relay: ' + (data.relay ? 'aktif' : 'tidak aktif') + ' · sumber: dns.google, crt.sh, ipwho.is' + (data.relay ? ', Worker kamu' : '') + '.</p>'));
      }
      status.textContent = 'Selesai.';
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
      status.textContent = '';
    } finally {
      btn.disabled = false;
    }
  }

  muatRelay();
  inDomain.addEventListener('keydown', (e) => { if (e.key === 'Enter') jalan(); });
  root.appendChild(T.row(btn));
  root.appendChild(status);
  root.appendChild(T.field('Domain', inDomain, 'Contoh: adipmusic.my.id'));
  root.appendChild(T.field('Relay (opsional)', inRelay, 'Dipakai hanya untuk membaca HTML. Alamat disimpan di perangkat.'));
  root.appendChild(box);
}
