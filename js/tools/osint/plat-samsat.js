import { h as T } from '../../core.js';

export const meta = {
  id: 'plat-samsat',
  name: 'Pelat & Pajak',
  cat: 'osint',
  icon: '🚙',
  desc: 'Bedah format pelat nomor, hitung masa berlaku pajak, dan buka kanal Samsat resmi.',
  keywords: 'plat,pelat,nomor polisi,samsat,pajak kendaraan,stnk,masa berlaku,osint',
  since: '6.23.0',
};

/* Kanál resmi yang alamatnya stabil dan sudah lama dipakai. Tool ini hanya
   memberi pintu masuk — data pajak dan pemilik tetap di sistem Samsat,
   tidak diambil atau disimpan tool ini. */
const KANAL = [
  ['DKI Jakarta', 'https://samsat-pkb2.jakarta.go.id/'],
  ['Jawa Barat', 'https://bapenda.jabarprov.go.id/infopkb/'],
  ['Jawa Tengah', 'https://samsat.jatengprov.go.id/'],
  ['Jawa Timur', 'https://samsat.jatimprov.go.id/'],
  ['Banten', 'https://bapenda.bantenprov.go.id/'],
];

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/* Format pelat Indonesia: 1-2 huruf wilayah, 1-4 angka, 1-3 huruf akhiran.
   Contoh: B 1234 XYZ, AB 123 CD, D 1 A. */
export function uraiPelat(masukan) {
  const bersih = String(masukan).toUpperCase().replace(/[^A-Z0-9]/g, ' ');
  const m = /^([A-Z]{1,2})\s*(\d{1,4})\s*([A-Z]{0,3})$/.exec(bersih.replace(/\s+/g, ' ').trim());
  if (!m) {
    return { ok: false, pesan: 'Format pelat tidak dikenali. Contoh yang benar: B 1234 XYZ atau AB 12 CD.' };
  }
  const [, kode, angka, akhiran] = m;
  if (kode.length === 1 && /^[IJOQ]$/.test(kode)) {
    return { ok: false, pesan: 'Kode wilayah "' + kode + '" tidak dipakai di pelat Indonesia (huruf I, J, O, Q dihindari).' };
  }
  return {
    ok: true,
    kode, angka, akhiran,
    normal: [kode, angka, akhiran].filter(Boolean).join(' '),
    angkaPanjang: angka.length,
  };
}

export function render(root) {
  const inPelat = T.input('text', 'B 1234 XYZ');
  const inMasa = T.input('month', '');
  const box = T.out();
  const btn = T.btn('Bedah pelat', jalan, true);

  function jalan() {
    const h = uraiPelat(inPelat.value);
    if (!h.ok) { T.notice(box, T.esc(h.pesan), 'error'); return; }

    const baris = [
      ['Kode wilayah', h.kode + ' (' + h.kode.length + ' huruf)'],
      ['Nomor urut', h.angka],
      ['Akhiran', h.akhiran || 'tidak ada'],
      ['Format normal', h.normal],
    ];
    let catatan = 'Kode wilayah di pelat menandai daerah pendaftaran kendaraan. Pemetaan kode ke provinsi berganti-ganti antar-daerah dan tidak disimpan tool ini, jadi jangan ditebak di sini.';

    if (inMasa.value) {
      const [thn, bln] = inMasa.value.split('-').map(Number);
      if (thn && bln) {
        const habis = new Date(Date.UTC(thn, bln, 0));
        const kini = new Date();
        const sisaHari = Math.ceil((habis - kini) / 86400000);
        baris.push(['Masa berlaku', BULAN[bln - 1] + ' ' + thn]);
        baris.push(['Sisa waktu', sisaHari >= 0 ? sisaHari + ' hari lagi' : 'lewat ' + Math.abs(sisaHari) + ' hari']);
        catatan = sisaHari >= 0
          ? 'Pajak masih berlaku ' + sisaHari + ' hari lagi menurut bulan yang kamu isi. Tanggal pastinya tetap mengacu ke STNK.'
          : 'Masa berlaku sudah lewat ' + Math.abs(sisaHari) + ' hari. Kendaraan dengan pajak mati berisiko ditilang dan datanya bisa dihapus dari sistem.';
      }
    }

    T.show(box, '');
    box.appendChild(T.calcResult({
      big: h.normal,
      label: 'Pelat yang dibaca',
      rows: baris,
      explain: catatan,
      note: 'Tool ini tidak mengakses data pemilik, nomor rangka, atau nomor mesin. Itu semua hanya keluar lewat kanal Samsat resmi dengan verifikasi pemilik.',
    }));

    const kanal = T.el('<div style="margin-top:12px"></div>');
    kanal.innerHTML = '<div style="font-weight:700;font-size:13.5px;margin-bottom:6px">Kanal resmi (buka sendiri)</div>'
      + KANAL.map(([nama, url]) => '<a class="btn" style="display:block;margin:0 0 6px;text-align:left" href="' + T.esc(url) + '" target="_blank" rel="noopener">' + T.esc(nama) + ' ↗</a>').join('')
      + '<div class="hint" style="line-height:1.55;margin-top:6px">Daftar ini bukan seluruh Indonesia. Untuk provinsi lain, cari "e-Samsat" + nama provinsi di mesin pencari, lalu pastikan alamatnya berakhiran <b>go.id</b>.</div>';
    box.appendChild(kanal);
    box.appendChild(T.nextSteps([
      { id: 'plat-nomor', icon: '🔤', name: 'Pelat Nomor', desc: 'Kode wilayah & format lain' },
      { id: 'cek-hp-bekas', icon: '📱', name: 'Cek HP Bekas', desc: 'Periksa perangkat sebelum beli' },
    ]));
  }

  [inPelat, inMasa].forEach((el) => el.addEventListener('change', () => { if (inPelat.value.trim()) jalan(); }));
  root.appendChild(T.row(btn));
  root.appendChild(T.field('Pelat nomor', inPelat, 'Spasi dan tanda baca dirapikan otomatis.'));
  root.appendChild(T.field('Masa berlaku pajak (dari STNK)', inMasa, 'Opsional. Bulan dan tahun, bukan tanggal.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Nol data dikirim: pelat tidak pernah keluar dari HP ini. Untuk cek pajak resmi, buka kanal Samsat di atas dan masukkan pelat + tanggal STNK sendiri.</p>'));
}
