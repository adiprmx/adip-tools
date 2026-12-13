import { h as T } from '../../core.js';

export const meta = {
  id: 'gh-actions-audit',
  name: 'Audit GitHub Actions',
  cat: 'redteam',
  icon: '🔧',
  desc: 'Periksa workflow CI/CD yang ditempel: cari injeksi, pull_request_target, dan secret bocor.',
  keywords: 'github actions,ci,cd,injection,pull_request_target,secrets,supply chain,audit',
  since: '6.23.0',
};

const ATURAN = [
  { id: 'prt', nama: 'pull_request_target dipakai', tingkat: 'tinggi', pola: /pull_request_target/i,
    arti: 'Workflow jalan dengan izin repo penuh tapi memakai kode dari PR. Kalau ada checkout PR + run, itu jalur injeksi langsung.' },
  { id: 'checkout-pr', nama: 'Checkout head PR secara eksplisit', tingkat: 'tinggi', pola: /ref:\s*\$\{\{\s*github\.event\.pull_request\.head\.(sha|ref)|github\.head_ref/i,
    arti: 'Kode dari PR dijalankan di konteks repo utama. Gabungan dengan pull_request_target = RCE.' },
  { id: 'interp-run', nama: 'Interpolasi event langsung di run:', tingkat: 'tinggi', pola: /run:[\s\S]{0,400}\$\{\{\s*github\.event\.(pull_request\.(title|body)|issue\.(title|body)|comment\.body|head_commit\.message)/i,
    arti: 'Judul/body PR dikendalikan penyerang dan ditempel ke shell. Cukup tulis $(curl ...) di judul PR.' },
  { id: 'interp-env', nama: 'Interpolasi event di env:', tingkat: 'sedang', pola: /env:[\s\S]{0,300}\$\{\{\s*github\.(event|head_ref)/i,
    arti: 'Lebih aman daripada run:, tapi tetap bocor ke proses anak kalau tidak dikutip.' },
  { id: 'secret-pr', nama: 'Secret dipakai di jalur PR', tingkat: 'tinggi', pola: /secrets\.[A-Za-z0-9_]+[\s\S]{0,200}(pull_request|comment|issue)/i,
    arti: 'Secret bisa terkirim ke kode yang dikendalikan penyerang.' },
  { id: 'write-all', nama: 'permissions: write-all', tingkat: 'tinggi', pola: /permissions:\s*write-all/i,
    arti: 'Memberi token GITHUB_TOKEN hak tulis penuh ke seluruh bagian repo.' },
  { id: 'contents-write', nama: 'permissions contents: write', tingkat: 'sedang', pola: /contents:\s*write/i,
    arti: 'Bisa push commit ke repo; gabung dengan injeksi = penanaman kode.' },
  { id: 'unpinned', nama: 'Action tidak dipin ke SHA', tingkat: 'sedang', pola: /uses:\s*[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+@(v?\d|main|master|latest)/i,
    arti: 'Tag bisa digeser pembuat action. Pin ke commit SHA untuk rantai pasok yang aman.' },
  { id: 'curl-pipe', nama: 'curl | bash', tingkat: 'tinggi', pola: /curl[^\n|]{0,200}\|\s*(ba)?sh/i,
    arti: 'Apa pun dari URL itu langsung dieksekusi. Kalau URL bisa dikendalikan, selesai.' },
  { id: 'artifact-exec', nama: 'Menjalankan artefak unduhan', tingkat: 'sedang', pola: /download-artifact[\s\S]{0,500}(run:|chmod \+x|\.\/)/i,
    arti: 'Artefak dari job lain bisa ditimpa kalau tidak diverifikasi.' },
  { id: 'self-hosted', nama: 'Runner self-hosted', tingkat: 'sedang', pola: /runs-on:[\s\S]{0,60}self-hosted/i,
    arti: 'Runner persisten: kode dari PR bisa meninggalkan implant di mesin itu.' },
  { id: 'pull-request-secret', nama: 'Menyalin .env/kredensial di step', tingkat: 'sedang', pola: /(echo|cat)\s+[^\n]{0,80}(\.env|id_rsa|credentials)/i,
    arti: 'Kredensial dicetak ke log; log bisa dibaca kolaborator lain.' },
];

export function render(root) {
  const ta = T.ta(12, 'Tempel isi .github/workflows/*.yml');
  const box = T.out();
  const btn = T.btn('Audit workflow', jalan, true);

  function jalan() {
    const teks = ta.value;
    if (!teks.trim()) { T.notice(box, T.esc('Tempel workflow YAML dulu.'), 'info'); return; }
    const temuan = ATURAN.filter((a) => a.pola.test(teks));
    const tinggi = temuan.filter((t) => t.tingkat === 'tinggi').length;

    T.show(box, '');
    box.appendChild(T.calcResult({
      big: temuan.length + ' temuan',
      label: tinggi ? tinggi + ' tingkat tinggi di workflow ini' : 'Tidak ada pola rawan yang cocok',
      rows: temuan.map((t) => [t.nama, t.tingkat]),
      explain: tinggi ? 'Prioritas: ' + temuan.filter((t) => t.tingkat === 'tinggi').map((t) => t.nama).slice(0, 3).join(', ') + '.' : 'Belum ada pola injeksi klasik. Tetap periksa manual: izin token dan asal action pihak ketiga.',
      note: 'Pencocokan berbasis pola teks, bukan parser YAML. Komentar atau string yang kebetulan mirip bisa memicu positif palsu — baca barisnya.',
    }));

    if (temuan.length) {
      const wrap = T.el('<div style="margin-top:12px"></div>');
      wrap.innerHTML = temuan.map((t) => '<div style="border:1px solid var(--line);border-radius:10px;padding:9px 11px;margin-bottom:8px">'
        + '<div style="display:flex;justify-content:space-between;gap:8px;font-size:12.5px;font-weight:700">'
        + '<span>' + T.esc(t.nama) + '</span>'
        + '<span style="color:' + (t.tingkat === 'tinggi' ? 'var(--err)' : 'var(--warn)') + '">' + t.tingkat + '</span></div>'
        + '<div class="hint" style="margin-top:5px;line-height:1.55">' + T.esc(t.arti) + '</div></div>').join('');
      box.appendChild(wrap);
    }
    box.appendChild(T.el('<p class="hint" style="margin-top:8px;line-height:1.6">Perbaikan cepat: ganti pull_request_target → pull_request, kutip semua interpolasi lewat env:, pin action ke commit SHA, dan turunkan permissions ke read-all.</p>'));
  }

  root.appendChild(T.row(btn));
  root.appendChild(T.field('Workflow', ta, 'Satu berkas per audit. Ambil dari tab Actions → file .yml.'));
  root.appendChild(box);
}
