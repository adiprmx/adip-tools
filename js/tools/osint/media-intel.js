import { h as T } from '../../core.js';
import { unduh } from '../../osint-net.js';

export const meta = {
  id: 'media-intel',
  name: 'Media Intel',
  cat: 'osint',
  icon: '🖼️',
  desc: 'Baca EXIF foto: kamera, waktu, GPS, hash, sidik visual, dan tautan pencarian balik.',
  keywords: 'exif,foto,gambar,gps,lokasi,hash,dhash,lens,tineye,osint,metadata,media',
  since: '6.23.0',
};

/* ---------- pembaca EXIF tanpa pustaka ----------
   Hanya blok yang benar-benar dipakai: IFD0 (Make/Model/Software/DateTime),
   ExifIFD (DateTimeOriginal), dan GPS IFD (lat/lon/alt/time).
   Mendukung TIFF little & big endian, nilai ASCII/SHORT/LONG/RASIONAL.
   Kalau strukturnya rusak, fungsi mengembalikan objek kosong — bukan
   menebak. */

const TAG = {
  0x010f: 'Make', 0x0110: 'Model', 0x0131: 'Software', 0x0132: 'DateTime',
  0x8769: 'ExifIFD', 0x8825: 'GpsIFD',
  0x9003: 'DateTimeOriginal', 0x9004: 'DateTimeDigitized',
  0x829a: 'ExposureTime', 0x829d: 'FNumber', 0x8827: 'ISO', 0x920a: 'FocalLength',
  0x0001: 'GpsLatRef', 0x0002: 'GpsLat', 0x0003: 'GpsLonRef', 0x0004: 'GpsLon',
  0x0005: 'GpsAltRef', 0x0006: 'GpsAlt', 0x0007: 'GpsTime', 0x001d: 'GpsDate',
};

const UKURAN_TIPE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

/* Baca satu nilai TIFF. base = awal blok TIFF di dalam berkas. */
function bacaNilai(view, e, tipe, jumlah, le, base) {
  const satuan = UKURAN_TIPE[tipe];
  if (!satuan) return null;
  const total = satuan * jumlah;
  const letak = total <= 4 ? e + 8 : base + view.getUint32(e + 8, le);
  if (letak < 0 || letak + total > view.byteLength) return null;

  if (tipe === 2) {
    let s = '';
    for (let i = 0; i < jumlah; i++) {
      const b = view.getUint8(letak + i);
      if (b === 0) break;
      s += String.fromCharCode(b);
    }
    return s.trim();
  }
  /* Langkah tiap tipe berbeda: SHORT 2 byte, LONG 4, RATIONAL 8, BYTE 1.
     Salah langkah = nilai bergeser, jadi tabelnya eksplisit. */
  if (tipe === 3) return jumlah === 1 ? view.getUint16(letak, le) : arrayDari(view, letak, jumlah, 2, (o) => view.getUint16(o, le));
  if (tipe === 4 || tipe === 9) return jumlah === 1 ? view.getUint32(letak, le) : arrayDari(view, letak, jumlah, 4, (o) => view.getUint32(o, le));
  if (tipe === 5) {
    const rasio = arrayDari(view, letak, jumlah, 8, (o) => {
      const pembagi = view.getUint32(o + 4, le);
      return pembagi ? view.getUint32(o, le) / pembagi : 0;
    });
    return jumlah === 1 ? rasio[0] : rasio;
  }
  if (tipe === 1 || tipe === 7) return jumlah === 1 ? view.getUint8(letak) : arrayDari(view, letak, jumlah, 1, (o) => view.getUint8(o));
  return null;
}

function arrayDari(view, awal, jumlah, langkah, ambil) {
  const keluar = [];
  for (let i = 0; i < jumlah; i++) keluar.push(ambil(awal + i * langkah));
  return keluar;
}

function bacaIfd(view, base, ifdOff, le, hasil, kedalaman) {
  if (kedalaman > 2) return;
  const awal = base + ifdOff;
  if (awal < 0 || awal + 2 > view.byteLength) return;
  const jumlah = view.getUint16(awal, le);
  if (jumlah > 512) return;
  for (let i = 0; i < jumlah; i++) {
    const e = awal + 2 + i * 12;
    if (e + 12 > view.byteLength) return;
    const tag = view.getUint16(e, le);
    const tipe = view.getUint16(e + 2, le);
    const n = view.getUint32(e + 4, le);
    const nama = TAG[tag];
    if (!nama) continue;
    const nilai = bacaNilai(view, e, tipe, n, le, base);
    if (nilai === null) continue;
    if (nama === 'ExifIFD' || nama === 'GpsIFD') bacaIfd(view, base, nilai, le, hasil, kedalaman + 1);
    else hasil[nama] = nilai;
  }
}

export function bacaExif(buffer) {
  const view = new DataView(buffer);
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return {};
  let p = 2;
  while (p + 4 <= view.byteLength) {
    const penanda = view.getUint16(p);
    if ((penanda & 0xff00) !== 0xff00) break;
    if (penanda === 0xffda) break;
    const panjang = view.getUint16(p + 2);
    if (panjang < 2 || p + 2 + panjang > view.byteLength) break;
    if (penanda === 0xffe1) {
      const awalPayload = p + 4;
      if (awalPayload + 6 > view.byteLength) break;
      if (view.getUint32(awalPayload) !== 0x45786966) return {};
      const base = awalPayload + 6;
      const le = view.getUint16(base) === 0x4949;
      if (view.getUint16(base + 2, le) !== 42) return {};
      const hasil = {};
      bacaIfd(view, base, view.getUint32(base + 4, le), le, hasil, 0);
      return hasil;
    }
    p += 2 + panjang;
  }
  return {};
}

/* penjaga loop: panjang segmen 0 atau melewati berkas = berhenti */
function longitud(penanda, p, view, panjang) {
  return panjang < 2 || p + 2 + panjang > view.byteLength || penanda === 0xffda;
}

function derajat(r, ref) {
  if (!ref) return null;
  let nilai = null;
  if (Array.isArray(r) && r.length >= 2) nilai = (r[0] || 0) + (r[1] || 0) / 60 + (r[2] || 0) / 3600;
  else if (typeof r === 'number') nilai = r;
  if (nilai === null) return null;
  const negatif = String(ref).toUpperCase().startsWith('S') || String(ref).toUpperCase().startsWith('W');
  return negatif ? -nilai : nilai;
}

/* Sidik visual dHash 8x8: tahan terhadap ubahan ukuran/kompresi ringan,
   beda dari hash kripto yang berubah total karena satu bit. */
async function dhash(file) {
  const bmp = await createImageBitmap(file);
  const c = document.createElement('canvas');
  c.width = 9; c.height = 8;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, 9, 8);
  const d = ctx.getImageData(0, 0, 9, 8).data;
  const abu = [];
  for (let i = 0; i < d.length; i += 4) abu.push(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
  let bit = '';
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bit += abu[y * 9 + x] > abu[y * 9 + x + 1] ? '1' : '0';
  if (bmp.close) bmp.close();
  return bit.match(/.{4}/g).map((n) => parseInt(n, 2).toString(16)).join('');
}

async function sha256(buffer) {
  const h = await crypto.subtle.digest('SHA-256', buffer);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function render(root) {
  const inFile = T.input('file', '');
  const box = T.out();
  const btn = T.btn('Bedah berkas', () => jalan(), true);
  let terakhir = null;

  async function jalan() {
    const f = inFile.files && inFile.files[0];
    if (!f) { T.notice(box, T.esc('Pilih satu foto dulu (JPG/HEIC/PNG).'), 'info'); return; }
    if (f.size > 40 * 1024 * 1024) { T.notice(box, T.esc('Berkas kebesaran (batas 40 MB).'), 'error'); return; }
    btn.disabled = true;
    try {
      const buffer = await f.arrayBuffer();
      const exif = bacaExif(buffer);
      const hash = await sha256(buffer);
      let sidik = null;
      try { sidik = await dhash(f); } catch (e) { sidik = null; }

      const lat = derajat(exif.GpsLat, exif.GpsLatRef);
      const lon = derajat(exif.GpsLon, exif.GpsLonRef);
      const adaGps = lat !== null && lon !== null;
      terakhir = { nama: f.name, ukuran: f.size, tipe: f.type, exif, hash, sidik, lat, lon };

      T.show(box, '');
      box.appendChild(T.calcResult({
        big: exif.Model || (exif.Make || 'tanpa EXIF'),
        label: 'Kamera menurut metadata (kalau ada)',
        rows: [
          ['Nama berkas', f.name],
          ['Ukuran', (f.size / 1024).toFixed(0) + ' KB'],
          ['Waktu ambil', exif.DateTimeOriginal || exif.DateTime || '-'],
          ['Perangkat lunak', exif.Software || '-'],
          ['ISO / bukaan', (exif.ISO || '-') + ' / ' + (exif.FNumber ? 'f/' + exif.FNumber : '-')],
          ['GPS', adaGps ? lat.toFixed(6) + ', ' + lon.toFixed(6) : 'tidak ada'],
          ['SHA-256', hash.slice(0, 32) + '…'],
          ['Sidik visual (dHash)', sidik || 'tidak bisa dihitung'],
        ],
        explain: adaGps
          ? 'Koordinat diambil dari blok GPS di EXIF. Buka di peta untuk melihat titiknya — banyak foto lama masih menyimpan ini.'
          : 'Tidak ada koordinat di metadata. Foto yang sudah lewat WhatsApp/Instagram biasanya dibersihkan otomatis.',
        note: 'EXIF dibaca lokal dari byte berkas; tidak ada yang diunggah. HEIC dari iPhone sering tidak terbaca di browser — itu batas format, bukan kesalahan data.',
      }));

      if (adaGps) {
        const enc = encodeURIComponent(lat + ',' + lon);
        box.appendChild(T.row(
          T.el('<a class="btn" href="https://www.google.com/maps?q=' + enc + '" target="_blank" rel="noopener">Buka di Google Maps ↗</a>'),
          T.el('<a class="btn" href="https://www.openstreetmap.org/?mlat=' + lat + '&mlon=' + lon + '#map=17/' + lat + '/' + lon + '" target="_blank" rel="noopener">OpenStreetMap ↗</a>'),
        ));
      }

      const cari = T.el('<div style="margin-top:14px"></div>');
      cari.innerHTML = '<div style="font-weight:700;font-size:13.5px;margin-bottom:6px">Pencarian balik (buka manual)</div>'
        + [['Google Lens', 'https://lens.google.com/uploadbyurl?url='],
          ['Yandex Images', 'https://yandex.com/images/search?rpt=imageview&url='],
          ['TinEye', 'https://tineye.com/search?url='],
          ['Bing Visual', 'https://www.bing.com/images/search?view=detailv2&iss=sbi&q=imgurl:']]
          .map(([nama, dasar]) => '<div style="padding:5px 0;border-bottom:1px solid var(--line);font-size:12.5px">' + nama
            + '<div class="hint" style="word-break:break-all">' + T.esc(dasar) + '&lt;URL publik gambar&gt;</div></div>').join('')
        + '<p class="hint" style="margin-top:8px;line-height:1.55">Tool ini tidak mengunggah fotomu ke mana pun. Pencarian balik butuh gambar yang sudah punya URL publik — unggah ke tempatmu sendiri dulu, lalu tempel URL-nya.</p>';
      box.appendChild(cari);
      box.appendChild(T.row(T.copyBtn(() => JSON.stringify(terakhir, null, 2), 'Salin JSON'), T.btn('Unduh JSON', () => unduh(JSON.stringify(terakhir, null, 2), 'media-intel-' + f.name + '.json', 'application/json'))));
      box.appendChild(T.nextSteps([
        { id: 'exif-clean', icon: '🧼', name: 'Bersihkan EXIF', desc: 'Hapus metadata sebelum dibagikan' },
        { id: 'jejak-akun', icon: '🕵️', name: 'Jejak Akun', desc: 'Lacak nama pengguna' },
      ]));
    } catch (e) {
      T.notice(box, T.esc('Gagal membaca berkas: ' + ((e && e.message) || 'tidak diketahui')), 'error');
    } finally {
      btn.disabled = false;
    }
  }

  root.appendChild(T.row(btn));
  root.appendChild(T.field('Berkas foto', inFile, 'JPG paling lengkap. PNG biasanya tanpa EXIF. Semua diproses di HP.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Yang ditampilkan hanya yang benar-benar ada di berkas: kamera, waktu, GPS, hash, sidik visual. Kalau metadata sudah dibersihkan, tool bilang tidak ada — tidak mengarang.</p>'));
}
