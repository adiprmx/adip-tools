import { h as T } from '../../core.js';
import { laporanMarkdown, unduh } from '../../osint-net.js';

export const meta = {
  id: 'elf-triage',
  name: 'ELF/PE Triage',
  cat: 'redteam',
  icon: '⚙️',
  desc: 'Baca header biner, arsitektur, section, dan entropi untuk deteksi packing.',
  keywords: 'elf,pe,binary,malware,triage,entropy,packing,reverse,forensik',
  since: '6.23.0',
};

const MESIN = {
  3: 'x86', 8: 'MIPS', 20: 'PowerPC', 21: 'PowerPC64', 40: 'ARM', 62: 'x86-64', 183: 'AArch64', 243: 'RISC-V',
};
const TIPE = { 1: 'REL (objek)', 2: 'EXEC', 3: 'DYN (PIE/shared)', 4: 'CORE' };

function entropi(u8) {
  if (!u8.length) return 0;
  const hitung = new Array(256).fill(0);
  for (let i = 0; i < u8.length; i++) hitung[u8[i]]++;
  let h = 0;
  for (const c of hitung) if (c) { const p = c / u8.length; h -= p * Math.log2(p); }
  return h;
}

function bacaElf(buf) {
  const v = new DataView(buf);
  if (v.byteLength < 64) return { ok: false, pesan: 'Terlalu kecil untuk ELF.' };
  const magic = [0x7f, 0x45, 0x4c, 0x46].every((b, i) => v.getUint8(i) === b);
  if (!magic) return { ok: false, pesan: 'Bukan ELF (magic 7F 45 4C 46 tidak ada).' };
  const kelas = v.getUint8(4) === 2 ? 64 : 32;
  const le = v.getUint8(5) === 1;
  const tipe = v.getUint16(16, le);
  const mesin = v.getUint16(18, le);
  const entry = kelas === 64 ? Number(v.getBigUint64(24, le)) : v.getUint32(24, le);
  const shoff = kelas === 64 ? Number(v.getBigUint64(40, le)) : v.getUint32(32, le);
  const shentsize = kelas === 64 ? v.getUint16(58, le) : v.getUint16(46, le);
  const shnum = kelas === 64 ? v.getUint16(60, le) : v.getUint16(48, le);
  const shstrndx = kelas === 64 ? v.getUint16(62, le) : v.getUint16(50, le);

  const bagian = [];
  let namaTabel = null;
  if (shoff && shnum && shoff + shnum * shentsize <= v.byteLength) {
    const ambilBagian = (i) => {
      const o = shoff + i * shentsize;
      return {
        namaOff: v.getUint32(o, le),
        tipe: v.getUint32(o + 4, le),
        offset: kelas === 64 ? Number(v.getBigUint64(o + 24, le)) : v.getUint32(o + 16, le),
        ukuran: kelas === 64 ? Number(v.getBigUint64(o + 32, le)) : v.getUint32(o + 20, le),
      };
    };
    if (shstrndx < shnum) {
      const s = ambilBagian(shstrndx);
      namaTabel = new Uint8Array(buf, s.offset, Math.min(s.ukuran, v.byteLength - s.offset));
    }
    const bacaNama = (off) => {
      if (!namaTabel) return '?';
      let s = '';
      for (let i = off; i < namaTabel.length && namaTabel[i]; i++) s += String.fromCharCode(namaTabel[i]);
      return s;
    };
    for (let i = 0; i < Math.min(shnum, 40); i++) {
      const b = ambilBagian(i);
      const isi = b.ukuran > 0 && b.offset + b.ukuran <= v.byteLength
        ? new Uint8Array(buf, b.offset, Math.min(b.ukuran, 2 * 1024 * 1024))
        : new Uint8Array(0);
      bagian.push({ nama: bacaNama(b.namaOff), ukuran: b.ukuran, entropi: isi.length ? entropi(isi) : 0 });
    }
  }

  const teks = new TextDecoder('latin1').decode(new Uint8Array(buf, 0, Math.min(buf.byteLength, 3 * 1024 * 1024)));
  const jumlahString = (teks.match(/[\x20-\x7e]{6,}/g) || []).length;
  return { ok: true, kelas, le, tipe, mesin, entry, bagian, jumlahString, ukuran: buf.byteLength };
}

export function render(root) {
  const inFile = T.input('file', '');
  const box = T.out();
  const btn = T.btn('Bedah biner', jalan, true);
  let data = null;

  async function jalan() {
    const f = inFile.files && inFile.files[0];
    if (!f) { T.notice(box, T.esc('Pilih berkas ELF (biasanya tanpa ekstensi, mis. dari firmware/CTF).'), 'info'); return; }
    if (f.size > 80 * 1024 * 1024) { T.notice(box, T.esc('Batas 80 MB supaya HP tidak kehabisan memori.'), 'error'); return; }
    btn.disabled = true;
    try {
      const buf = await f.arrayBuffer();
      const h = bacaElf(buf);
      if (!h.ok) { T.notice(box, T.esc(h.pesan), 'error'); return; }
      data = { berkas: f.name, ...h };
      const tinggi = h.bagian.filter((b) => b.entropi > 7.2 && b.ukuran > 4096);
      T.show(box, '');
      box.appendChild(T.calcResult({
        big: h.kelas + '-bit ' + (MESIN[h.mesin] || 'mesin ' + h.mesin),
        label: 'ELF ' + (TIPE[h.tipe] || h.tipe) + ' · ' + (h.le ? 'little-endian' : 'big-endian'),
        rows: [
          ['Ukuran', (h.ukuran / 1024).toFixed(0) + ' KB'],
          ['Entry point', '0x' + h.entry.toString(16)],
          ['Section', String(h.bagian.length)],
          ['String terbaca', String(h.jumlahString)],
          ['Section entropi >7,2', String(tinggi.length)],
        ],
        explain: tinggi.length
          ? 'Ada ' + tinggi.length + ' section dengan entropi sangat tinggi (' + tinggi.map((b) => b.nama).join(', ') + '). Itu ciri khas data terkompresi atau terenkripsi — sering berarti biner dipacking.'
          : 'Entropi section wajar. Tidak ada tanda packing dari sisi ini.',
        note: 'Triage saja, bukan analisis lengkap. Biner yang tidak dipacking pun bisa berbahaya; jangan jalankan sampel di HP utama.',
      }));

      const tabel = T.el('<div style="margin-top:12px"></div>');
      tabel.innerHTML = h.bagian.map((b) => '<div style="display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px solid var(--line);font-size:12px">'
        + '<span style="word-break:break-all">' + T.esc(b.nama || '(tanpa nama)') + '</span>'
        + '<span class="hint" style="flex:none">' + (b.ukuran / 1024).toFixed(1) + ' KB · H ' + b.entropi.toFixed(2) + '</span></div>').join('');
      box.appendChild(tabel);
      box.appendChild(T.row(T.btn('Unduh JSON', () => unduh(JSON.stringify(data, null, 2), 'elf-triage.json', 'application/json'))));
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
    } finally {
      btn.disabled = false;
    }
  }

  root.appendChild(T.row(btn));
  root.appendChild(T.field('Berkas biner', inFile, 'Dibaca lokal. Nol unggahan, nol eksekusi.'));
  root.appendChild(box);
}
