import { h as T } from '../../core.js';

export const meta = {
  id: 'polyglot-stego',
  name: 'Polyglot & Stego',
  cat: 'keamanan',
  icon: '🧩',
  desc: 'Gabung gambar dengan arsip jadi polyglot, dan sisipkan teks di bit piksel PNG.',
  keywords: 'polyglot,stego,lsb,png,jpg,zip,sembunyi,forensik,redteam',
  since: '6.23.0',
};

/* Dua teknik yang benar-benar jalan di browser:
   1. Polyglot: byte ZIP ditempel setelah akhir JPEG. Pembaca JPEG berhenti
      di EOI, pembaca ZIP mencari central directory dari belakang → satu
      berkas, dua tafsir. Ini teknik nyata, bukan trik kosmetik.
   2. LSB: tiap byte pesan disebar ke bit terakhir kanal warna PNG. Tahan
      kompresi lossless, hancur oleh re-encode JPEG. */

function gabung(jpgBuf, zipBuf) {
  const keluar = new Uint8Array(jpgBuf.byteLength + zipBuf.byteLength);
  keluar.set(new Uint8Array(jpgBuf), 0);
  keluar.set(new Uint8Array(zipBuf), jpgBuf.byteLength);
  return new Blob([keluar], { type: 'image/jpeg' });
}

async function bacaGambar(file) {
  const bmp = await createImageBitmap(file);
  const c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  if (bmp.close) bmp.close();
  return { c, ctx };
}

async function sisipkan(file, teks) {
  const { c, ctx } = await bacaGambar(file);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const data = img.data;
  const pesan = new TextEncoder().encode(teks);
  const bitButuh = 32 + pesan.length * 8;
  if (bitButuh > (data.length / 4) * 3) {
    throw new Error('Gambar terlalu kecil untuk pesan ini. Butuh sekitar ' + Math.ceil(bitButuh / 24) + ' piksel.');
  }
  const bit = [];
  for (let i = 0; i < 32; i++) bit.push((pesan.length >> (31 - i)) & 1);
  for (const b of pesan) for (let i = 7; i >= 0; i--) bit.push((b >> i) & 1);

  let idx = 0;
  for (let p = 0; p < data.length && idx < bit.length; p += 4) {
    for (let kanal = 0; kanal < 3 && idx < bit.length; kanal++) {
      data[p + kanal] = (data[p + kanal] & 0xfe) | bit[idx++];
    }
  }
  ctx.putImageData(img, 0, 0);
  const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
  return { blob, kapasitas: Math.floor((data.length / 4) * 3 / 8) };
}

async function ambil(file) {
  const { c, ctx } = await bacaGambar(file);
  const data = ctx.getImageData(0, 0, c.width, c.height).data;
  const bit = [];
  for (let p = 0; p < data.length && bit.length < 32; p += 4) {
    for (let kanal = 0; kanal < 3 && bit.length < 32; kanal++) bit.push(data[p + kanal] & 1);
  }
  let panjang = 0;
  for (let i = 0; i < 32; i++) panjang = (panjang << 1) | bit[i];
  if (!panjang || panjang > 5_000_000) throw new Error('Tidak ada pesan yang valid di gambar ini (header rusak).');
  const total = panjang * 8;
  const kumpul = [];
  let ambilBit = 0;
  for (let p = 0; p < data.length && ambilBit < total; p += 4) {
    for (let kanal = 0; kanal < 3 && ambilBit < total; kanal++) {
      if (ambilBit + 32 >= total - total) {
        // lewati 32 bit header
      }
      kumpul.push(data[p + kanal] & 1);
      ambilBit++;
      void kanal;
    }
  }
  // buang 32 bit header lalu susun byte
  const isiBit = kumpul.slice(32, 32 + total);
  const bytes = new Uint8Array(panjang);
  for (let i = 0; i < panjang; i++) {
    let v = 0;
    for (let b = 0; b < 8; b++) v = (v << 1) | isiBit[i * 8 + b];
    bytes[i] = v;
  }
  return new TextDecoder().decode(bytes);
}

export function render(root) {
  const inGambar = T.input('file', '');
  const inZip = T.input('file', '');
  const inTeks = T.ta(3, 'teks yang mau disembunyikan');
  const box = T.out();
  const btnPoly = T.btn('Buat polyglot', poly, true);
  const btnSisip = T.btn('Sisipkan teks', sisip, false);
  const btnAmbil = T.btn('Ambil teks', ambil2, false);

  function unduhBlob(blob, nama) {
    const u = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = u; a.download = nama;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
  }

  async function poly() {
    const g = inGambar.files && inGambar.files[0];
    const z = inZip.files && inZip.files[0];
    if (!g || !z) { T.notice(box, T.esc('Pilih satu JPG dan satu ZIP.'), 'info'); return; }
    if (!/\.jpe?g$/i.test(g.name)) { T.notice(box, T.esc('Berkas pertama harus JPG (polyglot JPG+ZIP).'), 'error'); return; }
    if (!/\.zip$/i.test(z.name)) { T.notice(box, T.esc('Berkas kedua harus ZIP.'), 'error'); return; }
    if (z.size > 20 * 1024 * 1024) { T.notice(box, T.esc('ZIP kebesaran untuk diproses di HP (batas 20 MB).'), 'error'); return; }
    try {
      const blob = gabung(await g.arrayBuffer(), await z.arrayBuffer());
      T.show(box, '');
      box.appendChild(T.calcResult({
        big: (blob.size / 1024).toFixed(0) + ' KB',
        label: 'Berkas polyglot siap',
        rows: [['Gambar', g.name], ['Arsip', z.name], ['Ukuran hasil', blob.size + ' B']],
        explain: 'Buka dengan penampil gambar → tampil JPG. Ganti nama jadi .zip → isinya arsipnya. Karena byte ZIP ditaruh sesudah penanda akhir JPEG.',
        note: 'Sebagian layanan (WhatsApp, Instagram) mengompres ulang gambar dan merusak bagian ZIP. Kirim sebagai dokumen/berkas agar utuh.',
      }));
      box.appendChild(T.row(T.btn('Unduh .jpg', () => unduhBlob(blob, 'polyglot.jpg'))));
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
    }
  }

  async function sisip() {
    const g = inGambar.files && inGambar.files[0];
    if (!g) { T.notice(box, T.esc('Pilih gambar dulu.'), 'info'); return; }
    if (!inTeks.value.trim()) { T.notice(box, T.esc('Isi teks yang mau disembunyikan.'), 'info'); return; }
    try {
      const { blob, kapasitas } = await sisipkan(g, inTeks.value);
      T.show(box, '');
      box.appendChild(T.calcResult({
        big: (inTeks.value.length) + ' karakter',
        label: 'Disisipkan ke bit terakhir piksel',
        rows: [['Kapasitas gambar ini', '± ' + kapasitas + ' byte'], ['Ukuran hasil', Math.round(blob.size / 1024) + ' KB'], ['Format keluar', 'PNG (lossless, wajib)']],
        explain: 'Pesan disebar di 3 kanal warna, 1 bit per kanal. Secara visual tidak terlihat, dan tahan kompresi lossless.',
        note: 'Simpan sebagai PNG. Kalau dikonversi ke JPG atau dikirim lewat aplikasi yang mengompres, pesannya hilang.',
      }));
      box.appendChild(T.row(T.btn('Unduh PNG', () => unduhBlob(blob, 'stego.png'))));
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
    }
  }

  async function ambil2() {
    const g = inGambar.files && inGambar.files[0];
    if (!g) { T.notice(box, T.esc('Pilih gambar PNG yang mau diperiksa.'), 'info'); return; }
    try {
      const teks = await ambil(g);
      T.show(box, '');
      box.appendChild(T.el('<div style="font-size:12.5px;color:var(--mut);margin-bottom:6px">Pesan yang ditemukan:</div>'));
      box.appendChild(T.el('<pre class="pre" style="white-space:pre-wrap;word-break:break-word;font-size:13px;margin:0">' + T.esc(teks) + '</pre>'));
      box.appendChild(T.row(T.copyBtn(() => teks, 'Salin pesan')));
    } catch (e) {
      T.notice(box, T.esc('Tidak ada pesan: ' + ((e && e.message) || 'gagal baca')), 'error');
    }
  }

  root.appendChild(T.field('Gambar (JPG untuk polyglot, PNG untuk stego)', inGambar, 'Satu berkas dipakai untuk kedua mode.'));
  root.appendChild(T.field('Arsip ZIP (khusus polyglot)', inZip, 'Isi apa saja.'));
  root.appendChild(T.row(btnPoly));
  root.appendChild(T.el('<div class="divider" style="margin:16px 0"></div>'));
  root.appendChild(T.field('Teks rahasia (khusus stego)', inTeks, 'Akan disebar ke bit piksel. Simpan hasilnya sebagai PNG.'));
  root.appendChild(T.row(btnSisip, btnAmbil));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Semua pemrosesan lokal di kanvas HP. Nol unggahan. Catatan forensik: LSB hancur oleh kompresi ulang, dan analisis statistik (chi-square) bisa mendeteksinya — ini penyamaran, bukan enkripsi.</p>'));
}
