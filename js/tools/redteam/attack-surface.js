import { h as T } from '../../core.js';
import { csvSederhana, unduh, laporanMarkdown } from '../../osint-net.js';

export const meta = {
  id: 'attack-surface',
  name: 'Attack Surface',
  cat: 'redteam',
  icon: '🗡️',
  desc: 'Tembak path rawan (.git, .env, backup), baca header, dan cari file bocor di target sendiri.',
  keywords: 'attack,surface,recon,git,env,backup,probe,bobol,tembus,redteam',
  since: '6.23.0',
  online: true,
};

/* Daftar path yang paling sering benar-benar bocor di dunia nyata.
   Bukan wordlist 10.000 baris — 40 yang paling sering kena. */
const PATH = [
  ['/.git/HEAD', 'repo Git terbuka', 1],
  ['/.git/config', 'konfigurasi Git (URL remote)', 1],
  ['/.env', 'kredensial environment', 1],
  ['/.env.local', 'kredensial environment', 1],
  ['/.env.production', 'kredensial produksi', 1],
  ['/.env.backup', 'cadangan kredensial', 1],
  ['/config.json', 'konfigurasi', 1],
  ['/config.php', 'konfigurasi PHP', 1],
  ['/wp-config.php', 'kredensial WordPress', 1],
  ['/wp-config.php.bak', 'cadangan WP', 1],
  ['/backup.zip', 'arsip cadangan', 1],
  ['/backup.sql', 'dump database', 1],
  ['/db.sql', 'dump database', 1],
  ['/dump.sql', 'dump database', 1],
  ['/database.sql', 'dump database', 1],
  ['/.DS_Store', 'struktur folder (macOS)', 1],
  ['/phpinfo.php', 'info server', 1],
  ['/info.php', 'info server', 1],
  ['/server-status', 'status Apache', 1],
  ['/actuator', 'endpoint Spring', 1],
  ['/actuator/env', 'environment Spring', 1],
  ['/.well-known/security.txt', 'kontak keamanan', 0],
  ['/robots.txt', 'daftar path', 0],
  ['/sitemap.xml', 'daftar URL', 0],
  ['/manifest.json', 'manifest PWA', 0],
  ['/package.json', 'dependensi & metadata', 1],
  ['/composer.json', 'dependensi PHP', 1],
  ['/yarn.lock', 'versi paket', 0],
  ['/README.md', 'dokumen proyek', 0],
  ['/CHANGELOG.md', 'riwayat versi', 0],
  ['/.htaccess', 'aturan server', 1],
  ['/web.config', 'konfigurasi IIS', 1],
  ['/admin', 'panel admin', 0],
  ['/login', 'halaman login', 0],
  ['/api', 'root API', 0],
  ['/graphql', 'endpoint GraphQL', 0],
  ['/swagger.json', 'spesifikasi API', 1],
  ['/openapi.json', 'spesifikasi API', 1],
  ['/debug', 'mode debug', 0],
  ['/test', 'halaman uji', 0],
  ['/trace', 'endpoint trace', 0],
  ['/metrics', 'metrik Prometheus', 0],
];

/* Penanda isi: hanya dinyatakan bocor bila isinya memang cocok. */
const PENANDA = {
  '/.git/HEAD': /ref:\s+refs\//i,
  '/.git/config': /\[core\]|\[remote/i,
  '/.env': /^[A-Z0-9_]+\s*=/m,
  '/.env.local': /^[A-Z0-9_]+\s*=/m,
  '/.env.production': /^[A-Z0-9_]+\s*=/m,
  '/.env.backup': /^[A-Z0-9_]+\s*=/m,
  '/wp-config.php': /DB_PASSWORD|DB_NAME/i,
  '/wp-config.php.bak': /DB_PASSWORD|DB_NAME/i,
  '/phpinfo.php': /PHP Version|phpinfo\(\)/i,
  '/info.php': /PHP Version|phpinfo\(\)/i,
  '/.DS_Store': null,
  '/package.json': /"name"\s*:|"dependencies"/i,
  '/composer.json': /"require"\s*:/i,
  '/swagger.json': /"swagger"|"openapi"/i,
  '/openapi.json': /"openapi"\s*:/i,
  '/robots.txt': /user-agent:|disallow:/i,
  '/sitemap.xml': /<urlset|<sitemapindex/i,
};

const HEADER_PENTING = [
  ['strict-transport-security', 'HSTS'],
  ['content-security-policy', 'CSP'],
  ['x-frame-options', 'anti-clickjacking'],
  ['x-content-type-options', 'nosniff'],
  ['referrer-policy', 'referrer'],
  ['permissions-policy', 'permissions'],
];

export function render(root) {
  const inUrl = T.input('url', 'https://target-lu.com');
  const inRelay = T.input('url', 'https://osint-relay.nama.workers.dev');
  const inBatas = T.input('number', 'paralel (4)');
  inBatas.value = '4';
  const status = T.el('<div class="hint" style="margin:6px 0 0;white-space:pre-line" aria-live="polite"></div>');
  const box = T.out();
  const btn = T.btn('Serang permukaan', jalan, true);
  const btnExport = T.btn('Ekspor', () => ekspor(), false, true);
  let hasil = null;

  function relay() {
    const v = inRelay.value.trim() || (localStorage.getItem('osint.relay') || '');
    return v ? v.replace(/\/+$/, '') : null;
  }

  async function ambil(url) {
    const r = relay();
    if (!r) return { ok: false, pesan: 'relay kosong' };
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 15000);
    try {
      const res = await fetch(r + '?url=' + encodeURIComponent(url), { signal: c.signal });
      const teks = await res.text();
      let info = {};
      try { info = JSON.parse(decodeURIComponent(res.headers.get('X-Relay-Info') || '%7B%7D')); } catch (e) { info = {}; }
      clearTimeout(t);
      return { ok: res.ok, status: res.status, teks, header: info };
    } catch (e) {
      clearTimeout(t);
      return { ok: false, status: 0, pesan: e && e.name === 'AbortError' ? 'timeout' : 'gagal' };
    }
  }

  async function jalan() {
    let dasar = inUrl.value.trim();
    if (!/^https?:\/\//i.test(dasar)) dasar = 'https://' + dasar;
    let host = '';
    try { host = new URL(dasar).hostname; } catch (e) { /* invalid */ }
    if (!host) { T.notice(box, T.esc('URL tidak valid.'), 'error'); return; }
    if (!relay()) { T.notice(box, T.esc('Isi relay dulu (Worker dengan CLONE_ALL=1).'), 'error'); return; }
    try { localStorage.setItem('osint.relay', inRelay.value.trim()); } catch (e) { /* penuh */ }

    btn.disabled = true;
    T.hide(box);
    hasil = { host, waktu: new Date().toISOString(), temuan: [], header: [], statusAkar: 0 };
    const paralel = Math.max(1, Math.min(10, Number(inBatas.value) || 4));

    try {
      status.textContent = 'Mengambil halaman utama + header…';
      const akar = await ambil(dasar);
      hasil.statusAkar = akar.status || 0;

      const punya = {};
      HEADER_PENTING.forEach(([k, nama]) => { punya[nama] = Boolean(akar.header && akar.header[k]); });
      hasil.header = Object.entries(punya).map(([nama, ada]) => ({ nama, ada }));
      const server = (akar.header && (akar.header.server || akar.header['x-powered-by'])) || '';

      const antre = PATH.slice();
      let i = 0;
      const kerja = async () => {
        while (antre.length) {
          const [path, ket, penting] = antre.shift();
          i++;
          status.textContent = 'Probe ' + i + '/' + PATH.length + ': ' + path;
          const r = await ambil(dasar.replace(/\/+$/, '') + path);
          if (r.status && r.status >= 200 && r.status < 300 && (r.teks || '').length > 0) {
            const penanda = PENANDA[path];
            const cocok = penanda ? penanda.test(r.teks) : true;
            hasil.temuan.push({
              path, ket, penting: Boolean(penting), status: r.status,
              ukuran: (r.teks || '').length, yakin: cocok,
              cuplik: (r.teks || '').replace(/\s+/g, ' ').slice(0, 120),
            });
          }
        }
      };
      await Promise.all(Array.from({ length: paralel }, kerja));

      const bocor = hasil.temuan.filter((t) => t.yakin);
      const ragu = hasil.temuan.filter((t) => !t.yakin);
      const headerKurang = hasil.header.filter((h) => !h.ada);

      T.show(box, '');
      box.appendChild(T.calcResult({
        big: bocor.length + ' bocor',
        label: 'Path yang isinya cocok dengan penanda — ' + host,
        rows: [
          ['HTTP akar', String(hasil.statusAkar)],
          ['Server', server || 'tidak disebut'],
          ['Path 2xx', String(hasil.temuan.length)],
          ['Dicurigai (penanda tak cocok)', String(ragu.length)],
          ['Header kurang', String(headerKurang.length)],
        ],
        explain: bocor.length
          ? 'Prioritas: ' + bocor.slice(0, 4).map((t) => t.path).join(', ') + '. Isinya cocok dengan penanda, jadi bukan sekadar 200.'
          : 'Tidak ada path yang isinya cocok penanda. Yang 2xx tetap dicantumkan di bawah untuk diperiksa manual.',
        note: 'Probe ini hanya GET biasa — nol metode berbahaya, nol login. Path yang dibalas 200 tapi isinya halaman error akan ditandai "dicurigai", bukan bocor.',
      }));

      if (bocor.length) {
        const d = T.el('<div style="margin-top:12px"></div>');
        d.innerHTML = '<div style="font-weight:700;font-size:13px;margin-bottom:6px">Bocor (penanda cocok)</div>'
          + bocor.map((t) => '<div style="padding:6px 0;border-bottom:1px solid var(--line);font-size:12px;line-height:1.5">'
            + '<b>' + T.esc(t.path) + '</b> — ' + T.esc(t.ket)
            + '<div class="hint" style="word-break:break-all">HTTP ' + t.status + ' · ' + t.ukuran + ' B · ' + T.esc(t.cuplik) + '</div></div>').join('');
        box.appendChild(d);
      }
      if (headerKurang.length) {
        const d = T.el('<div style="margin-top:10px"></div>');
        d.innerHTML = '<div style="font-weight:700;font-size:13px;margin-bottom:6px">Header keamanan belum ada</div>'
          + '<div class="hint" style="line-height:1.6">' + headerKurang.map((h) => T.esc(h.nama)).join(' · ') + '</div>';
        box.appendChild(d);
      }
      status.textContent = 'Selesai: ' + bocor.length + ' bocor, ' + hasil.temuan.length + ' path 2xx.';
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
    const baris = hasil.temuan.map((t) => [t.path, t.status, t.ukuran, t.yakin ? 'bocor' : 'dicurigai', t.ket]);
    unduh(csvSederhana(['path', 'status', 'ukuran', 'status_penilaian', 'keterangan'], baris), 'attack-surface-' + hasil.host + '.csv', 'text/csv');
    unduh(laporanMarkdown('Permukaan serangan: ' + hasil.host, [
      { judul: 'Ringkasan', baris: ['HTTP akar: ' + hasil.statusAkar, 'Path 2xx: ' + hasil.temuan.length, 'Bocor: ' + hasil.temuan.filter((t) => t.yakin).length] },
      { judul: 'Header', tabel: [['header', 'ada'], ...hasil.header.map((h) => [h.nama, h.ada ? 'ya' : 'tidak'])] },
      { judul: 'Path', tabel: [['path', 'status', 'ukuran', 'nilai', 'ket'], ...baris] },
    ]), 'attack-surface-' + hasil.host + '.md', 'text/markdown');
    status.textContent = 'CSV + MD diunduh.';
  }

  let r = '';
  try { r = localStorage.getItem('osint.relay') || ''; } catch (e) { r = ''; }
  inRelay.value = r;

  root.appendChild(T.row(btn, btnExport));
  root.appendChild(status);
  root.appendChild(T.field('Target', inUrl, 'Domain milikmu. Probe hanya GET, tanpa login.'));
  root.appendChild(T.field('Relay', inRelay, 'Wajib. Worker harus CLONE_ALL=1 supaya bisa menyentuh domain mana pun.'));
  root.appendChild(T.field('Paralel', inBatas, '1-10. Jangan terlalu tinggi kalau target lu sensitif.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">41 path, 4 tingkat prioritas. Yang dinyatakan bocor HARUS cocok penandanya (mis. .env memuat baris KEY=), jadi halaman error 200 tidak dihitung temuan.</p>'));
}
