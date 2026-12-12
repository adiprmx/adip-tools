import { h as T } from '../../core.js';

export const meta = {
  id: 'dork-builder',
  name: 'Dork Builder',
  cat: 'osint',
  icon: '🎯',
  desc: 'Rakit query pencarian lanjutan (site:, inurl:, filetype:) buat riset terbuka.',
  keywords: 'osint,dork,google dork,site,inurl,filetype,search,pencarian lanjutan',
  since: '6.23.0',
};

const OPERATOR = [
  ['site:', 'Batasi ke satu situs', 'site:contoh.com'],
  ['inurl:', 'Kata harus ada di alamat', 'inurl:admin'],
  ['intitle:', 'Kata harus ada di judul', 'intitle:"index of"'],
  ['filetype:', 'Jenis berkas tertentu', 'filetype:pdf'],
  ['"..."', 'Frasa persis', '"daftar hadir"'],
  ['-', 'Buang kata ini', '-jual'],
  ['OR', 'Salah satu dari dua', 'laporan OR arsip'],
];

const PRESET = [
  ['Berkas terbuka di satu situs', 'site:%s filetype:pdf OR filetype:xlsx'],
  ['Halaman login', 'site:%s inurl:login OR inurl:signin'],
  ['Daftar isi direktori', 'site:%s intitle:"index of"'],
  ['Dokumen yang menyebut nama', 'site:%s "%s" filetype:pdf'],
  ['Berkas konfigurasi terbuka', 'site:%s filetype:env OR filetype:conf OR filetype:sql'],
  ['Profil orang di media sosial', 'site:instagram.com OR site:tiktok.com "%s"'],
];

export function render(root) {
  const inSite = T.input('text', 'contoh.com');
  const inFrasa = T.input('text', 'frasa persis, misal nama orang atau nama dokumen');
  const inJenis = T.select([['', 'Semua jenis'], ['pdf', 'PDF'], ['xlsx', 'Excel'], ['docx', 'Word'], ['csv', 'CSV'], ['txt', 'Teks'], ['sql', 'SQL'], ['env', 'ENV']], '');
  const inBuang = T.input('text', 'kata yang mau dibuang, pisah koma');
  const inBebas = T.input('text', 'tambahan manual, misal inurl:admin');
  const box = T.out();
  let terakhir = '';

  function rakit() {
    const bagian = [];
    const site = inSite.value.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    const frasa = inFrasa.value.trim();
    const jenis = inJenis.value;
    const buang = inBuang.value.split(',').map((s) => s.trim()).filter(Boolean);
    const bebas = inBebas.value.trim();

    if (site) bagian.push('site:' + site);
    if (frasa) bagian.push(frasa.includes(' ') ? '"' + frasa.replace(/"/g, '') + '"' : frasa);
    if (jenis) bagian.push('filetype:' + jenis);
    buang.forEach((k) => bagian.push('-' + k));
    if (bebas) bagian.push(bebas);
    terakhir = bagian.join(' ').trim();
    return terakhir;
  }

  function tampil() {
    const q = rakit();
    if (!q) {
      T.hide(box);
      return;
    }
    T.show(box, '');
    box.appendChild(T.el('<div style="font-size:12.5px;color:var(--mut);margin-bottom:6px">Query jadi:</div>'));
    box.appendChild(T.el('<pre class="pre" style="white-space:pre-wrap;word-break:break-word;font-size:13px;margin:0">' + T.esc(q) + '</pre>'));
    const enc = encodeURIComponent(q);
    box.appendChild(T.row(
      T.copyBtn(() => q, 'Salin query'),
      T.el('<a class="btn" href="https://www.google.com/search?q=' + enc + '" target="_blank" rel="noopener">Google ↗</a>'),
      T.el('<a class="btn" href="https://duckduckgo.com/?q=' + enc + '" target="_blank" rel="noopener">DuckDuckGo ↗</a>'),
    ));
    const presetWrap = T.el('<div style="margin-top:14px"></div>');
    presetWrap.innerHTML = '<div style="font-size:12.5px;color:var(--mut);margin-bottom:6px">Preset siap pakai:</div>'
      + PRESET.map(([nama, pola], i) => {
        const q2 = pola.replace(/%s/g, site || 'contoh.com');
        const q3 = q2.includes('%s') ? q2.replace(/%s/g, frasa || 'nama') : q2;
        return '<a class="btn" style="display:block;margin:0 0 6px;text-align:left" href="https://www.google.com/search?q='
          + encodeURIComponent(q3) + '" target="_blank" rel="noopener">' + T.esc(nama) + '</a>';
      }).join('');
    box.appendChild(presetWrap);
  }

  const btn = T.btn('Rakit query', tampil, true);
  [inSite, inFrasa, inBuang, inBebas].forEach((el) => el.addEventListener('input', () => { if (terakhir) tampil(); }));

  root.appendChild(T.row(btn, T.btn('Bersihkan', () => {
    inSite.value = ''; inFrasa.value = ''; inBuang.value = ''; inBebas.value = '';
    inJenis.value = ''; terakhir = ''; T.hide(box);
  })));
  root.appendChild(T.field('Situs tujuan (site:)', inSite, 'Kosongkan kalau mau cari di seluruh web.'));
  root.appendChild(T.field('Frasa persis', inFrasa, 'Dibungkus tanda kutip otomatis, jadi urutannya harus persis.'));
  root.appendChild(T.field('Jenis berkas', inJenis, 'Filter tambahan, boleh dikosongkan.'));
  root.appendChild(T.field('Kata yang dibuang', inBuang, 'Pisah pakai koma. Tiap kata diberi tanda minus.'));
  root.appendChild(T.field('Tambahan manual', inBebas, 'Buat operator lain, misal intitle: atau after:2025'));
  root.appendChild(box);
  root.appendChild(T.el('<details style="margin-top:14px"><summary style="cursor:pointer;font-size:13.5px;font-weight:650">Arti tiap operator</summary>'
    + OPERATOR.map(([op, arti, contoh]) =>
      '<div style="padding:6px 0;border-bottom:1px solid var(--line)"><code>' + T.esc(op) + '</code> — ' + T.esc(arti)
      + '<div class="hint">contoh: ' + T.esc(contoh) + '</div></div>').join('')
    + '</details>'));
  root.appendChild(T.el('<p class="hint" style="margin-top:12px;line-height:1.6">Query dibuka di Google/DuckDuckGo, bukan dijalankan dari server tool ini — jadi nol permintaan jaringan diam-diam. Hanya pakai buat riset terbuka; jangan dipakai menembus sistem orang.</p>'));
}
