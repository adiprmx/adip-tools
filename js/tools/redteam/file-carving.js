import { h as T } from '../../core.js';
import { unduh } from '../../osint-net.js';

export const meta = {
  id: 'file-carving',
  name: 'File Carving',
  cat: 'redteam',
  icon: '⛏️',
  desc: 'Pulihkan berkas dari gambar atau disk image: cari tanda tangan JPEG, PNG, PDF, ZIP, dan lainnya.',
  keywords: 'carving,pulihkan,forensik,disk image,jpeg,pdf,zip,sqlite,redteam',
  since: '6.23.0',
};

/* Carving = mencari tanda tangan berkas di dalam gumpalan byte, lalu
   memotong dari tanda tangan awal sampai akhir yang sah. Tidak butuh
   filesystem — ini yang dipakai saat file terhapus tapi blok disk belum
   ditimpa. */

const TANDA = [
  { nama: 'JPEG', awal: [0xff, 0xd8, 0xff], akhir: [0xff, 0xd9], ekst: 'jpg', maks: 12 * 1024 * 1024 },
  { nama: 'PNG', awal: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], akhir: [0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82], ekst: 'png', maks: 12 * 1024 * 1024 },
  { nama: 'PDF', awal: [0x25, 0x50, 0x44, 0x46, 0x2d], akhir: [0x25, 0x25, 0x45, 0x4f, 0x46], ekst: 'pdf', maks: 40 * 1024 * 1024 },
  { nama: 'ZIP', awal: [0x50, 0x4b, 0x03, 0x04], akhir: [0x50, 0x4b, 0x05, 0x06], ekst: 'zip', maks: 40 * 1024 * 1024 },
  { nama: 'GIF', awal: [0x47, 0x49, 0x46, 0x38], akhir: [0x00, 0x3b], ekst: 'gif', maks: 8 * 1024 * 1024 },
  { nama: 'SQLite', awal: [0x53, 0x51, 0x4c, 0x69, 0x74, 0x65, 0x20, 0x66, 0x6f, 0x72, 0x6d, 0x61, 0x74, 0x20, 0x33, 0x00], akhir: null, ekst: 'sqlite', maks: 60 * 1024 * 1024 },
  { nama: 'ELF', awal: [0x7f, 0x45, 0x4c, 0x46], akhir: null, ekst: 'elf', maks: 30 * 1024 * 1024 },
  { nama: 'RAR', awal: [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07], akhir: null, ekst: 'rar', maks: 40 * 1024 * 1024 },
  { nama: '7z', awal: [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c], akhir: null, ekst: '7z', maks: 40 * 1024 * 1024 },
];

function cocok(buf, pos, pola) {
  if (pos + pola.length > buf.length) return false;
  for (let i = 0; i < pola.length; i++) if (buf[pos + i] !== pola[i]) return false;
  return true;
}

function cariAkhir(buf, dari, pola, maks) {
  const batas = Math.min(buf.length - pola.length, dari + maks);
  for (let i = dari; i < batas; i++) {
    if (cocok(buf, i, pola)) return i + pola.length;
  }
  return Math.min(buf.length, dari + maks);
}

export function render(root) {
  const inFile = T.input('file', '');
  const inJenis = T.select([['semua', 'semua jenis'], ...TANDA.map((t) => [t.nama, t.nama])], 'semua');
  const status = T.el('<div class="hint" style="margin:6px 0 0"></div>');
  const box = T.out();
  const btn = T.btn('Cari & pulihkan', jalan, true);
  let hasil = null;

  async function jalan() {
    const f = inFile.files && inFile.files[0];
    if (!f) { T.notice(box, T.esc('Pilih berkas sumber (gambar, disk image, atau gumpalan biner).'), 'info'); return; }
    if (f.size > 80 * 1024 * 1024) { T.notice(box, T.esc('Batas 80 MB.'), 'error'); return; }
    btn.disabled = true;
    status.textContent = 'Memindai ' + (f.size / 1024 / 1024).toFixed(1) + ' MB…';
    try {
      const buf = new Uint8Array(await f.arrayBuffer());
      const pilih = inJenis.value;
      const daftar = TANDA.filter((t) => pilih === 'semua' || t.nama === pilih);
      hasil = [];
      for (const t of daftar) {
        let pos = 0;
        let n = 0;
        while (pos < buf.length && n < 30) {
          const idx = (() => {
            for (let i = pos; i < buf.length; i++) if (cocok(buf, i, t.awal)) return i;
            return -1;
          })();
          if (idx < 0) break;
          const akhir = t.akhir ? cariAkhir(buf, idx + t.awal.length, t.akhir, t.maks) : Math.min(buf.length, idx + t.maks);
          const ukuran = akhir - idx;
          if (ukuran > 24) {
            hasil.push({ jenis: t.nama, ekst: t.ekst, offset: idx, ukuran, data: buf.slice(idx, akhir) });
            n++;
          }
          pos = idx + Math.max(t.awal.length, 32);
        }
      }
      hasil.sort((a, b) => a.offset - b.offset);

      T.show(box, '');
      box.appendChild(T.calcResult({
        big: hasil.length + ' berkas',
        label: 'Yang bisa dipulihkan dari ' + f.name,
        rows: [
          ['Sumber', f.name + ' (' + (f.size / 1024).toFixed(0) + ' KB)'],
          ['Ditemukan', String(hasil.length)],
          ['Total ukuran', (hasil.reduce((n, x) => n + x.ukuran, 0) / 1024).toFixed(0) + ' KB'],
        ],
        explain: hasil.length
          ? 'Setiap temuan dipotong dari tanda tangan awal sampai penanda akhir yang sah. Kalau penanda akhir tidak ada, dipotong di batas maksimum jenisnya.'
          : 'Tidak ada tanda tangan yang cocok. Coba pilih "semua jenis" — mungkin isinya bukan format yang dipilih.',
        note: 'Carving hanya mengenali struktur berkas, bukan nama aslinya. Nama diberikan berdasarkan urutan temuan.',
      }));

      if (hasil.length) {
        const t = T.el('<div style="margin-top:10px"></div>');
        t.innerHTML = hasil.map((h, i) => '<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--line);font-size:12px">'
          + '<span>' + T.esc(h.jenis) + ' #' + (i + 1) + '</span>'
          + '<span class="hint">offset ' + h.offset + ' · ' + (h.ukuran / 1024).toFixed(1) + ' KB</span></div>').join('');
        box.appendChild(t);
        box.appendChild(T.row(
          T.btn('Unduh semua (ZIP)', async () => {
            const files = hasil.map((h, i) => ({ name: 'carved-' + (i + 1) + '.' + h.ekst, data: h.data }));
            const zip = await T.zipFiles(files);
            const a = document.createElement('a');
            const u = URL.createObjectURL(zip);
            a.href = u; a.download = 'carved.zip';
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(u), 4000);
          }),
          T.btn('Unduh JSON', () => unduh(JSON.stringify(hasil.map((h, i) => ({ no: i + 1, jenis: h.jenis, offset: h.offset, ukuran: h.ukuran })), null, 2), 'carving.json', 'application/json')),
        ));
      }
      status.textContent = 'Selesai: ' + hasil.length + ' berkas ditemukan.';
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
      status.textContent = '';
    } finally {
      btn.disabled = false;
    }
  }

  root.appendChild(T.row(btn));
  root.appendChild(status);
  root.appendChild(T.field('Berkas sumber', inFile, 'Gambar, disk image, atau dump biner. Semua diproses lokal.'));
  root.appendChild(T.field('Jenis', inJenis, 'Batasi ke satu format kalau ingin hasil lebih bersih.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Tanda tangan didukung: JPEG, PNG, PDF, ZIP, GIF, SQLite, ELF, RAR, 7z. Maksimal 30 temuan per jenis, 80 MB per sumber.</p>'));
}
