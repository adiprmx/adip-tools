import { h as T } from '../../core.js';

export const meta = {
  id: 'dokumen-otentik',
  name: 'Cek Dokumen',
  cat: 'osint',
  icon: '🪟',
  desc: 'Checklist keaslian KTP, STNK, dan kartu BPJS dengan skor dan daftar tanda bahaya.',
  keywords: 'ktp,stnk,bpjs,dokumen,asli,palsu,verifikasi,onboarding,osint',
  since: '6.23.0',
};

/* Checklist ini alat bantu keputusan, bukan alat hukum. Semua penilaian
   dihitung dari centang pengguna — tidak ada data yang disimpan. */

const KELOMPOK = [
  {
    nama: 'KTP (e-KTP)',
    butir: [
      ['Tanda air dan hologram terlihat saat dimiringkan', 'kunci'],
      ['Ada chip/logo e-KTP, permukaan tidak menggelembung', 'kunci'],
      ['Foto menyatu dengan kartu, tidak ada garis tempel', 'sedang'],
      ['NIK 16 angka dan cocok dengan tanggal lahir + jenis kelamin', 'kunci'],
      ['Nama, tempat/tanggal lahir, dan alamat saling konsisten', 'sedang'],
      ['Font dan tata letak sama di semua baris (tidak ada huruf beda)', 'sedang'],
      ['Kartu tidak mudah terkelupas di tepi', 'ringan'],
    ],
  },
  {
    nama: 'STNK',
    butir: [
      ['Nomor rangka dan nomor mesin tercetak jelas dan sama dengan fisik kendaraan', 'kunci'],
      ['Masa berlaku pajak belum lewat (atau ada bukti perpanjangan)', 'kunci'],
      ['Nama pemilik pada STNK sama dengan KTP yang diserahkan', 'kunci'],
      ['Ada tanda tangan dan cap dari Samsat', 'sedang'],
      ['Warna pelat di STNK sesuai pelat fisik', 'sedang'],
      ['Kertas tidak dipotong ulang atau dilaminasi ulang mencurigakan', 'ringan'],
    ],
  },
  {
    nama: 'Kartu BPJS Kesehatan',
    butir: [
      ['Nomor kartu 13 angka dan angka terakhir sesuai aturan', 'sedang'],
      ['Nama dan tanggal lahir cocok dengan KTP', 'kunci'],
      ['Kelas dan status kepesertaan masuk akal dengan pekerjaan', 'sedang'],
      ['Ada logo dan elemen cetak yang tidak pudar',
      'ringan'],
    ],
  },
];

export function render(root) {
  const box = T.out();
  const btn = T.btn('Hitung skor', jalan, true);
  const wadah = T.el('<div></div>');
  const centang = [];

  KELOMPOK.forEach((k) => {
    const blok = T.el('<fieldset style="border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin:0 0 10px"><legend style="font-size:13px;font-weight:700;padding:0 6px">' + T.esc(k.nama) + '</legend></fieldset>');
    k.butir.forEach(([teks, bobot], i) => {
      const id = 'dok-' + centang.length;
      const baris = T.el('<label style="display:flex;gap:8px;align-items:flex-start;padding:6px 0;border-bottom:1px solid var(--line);font-size:12.5px;line-height:1.5;cursor:pointer">'
        + '<input type="checkbox" id="' + id + '" style="margin-top:2px">'
        + '<span>' + T.esc(teks) + '</span></label>');
      const cb = baris.querySelector('input');
      centang.push({ cb, bobot });
      void i;
      blok.appendChild(baris);
    });
    wadah.appendChild(blok);
  });

  function jalan() {
    const bobot = { kunci: 3, sedang: 2, ringan: 1 };
    const total = centang.reduce((n, c) => n + bobot[c.bobot], 0);
    const dapat = centang.reduce((n, c) => n + (c.cb.checked ? bobot[c.bobot] : 0), 0);
    const persen = Math.round((dapat / total) * 100);
    const wajibGagal = centang.filter((c) => c.bobot === 'kunci' && !c.cb.checked).length;

    const putusan = wajibGagal > 0
      ? 'JANGAN diterima dulu — ada ' + wajibGagal + ' hal pokok yang belum terpenuhi.'
      : persen >= 85
        ? 'Layak lanjut ke verifikasi berikutnya (foto KTP + selfie).'
        : 'Belum cukup bukti. Lengkapi lagi atau minta dokumen lain.';

    T.show(box, '');
    box.appendChild(T.calcResult({
      big: persen + '%',
      label: putusan,
      rows: [
        ['Poin terpenuhi', dapat + ' dari ' + total],
        ['Butir pokok belum lulus', String(wajibGagal)],
        ['Total butir', String(centang.length)],
      ],
      explain: 'Butir "pokok" diberi bobot besar karena itu yang paling sering membedakan dokumen asli dan hasil suntingan. Satu butir pokok gagal sudah cukup untuk menahan proses.',
      note: 'Ini alat bantu keputusan, bukan penentu keaslian. Keaslian resmi hanya bisa dipastikan instansi penerbit (Dukcapil untuk KTP, Samsat untuk STNK, BPJS untuk kartu).',
    }));
    box.appendChild(T.el('<p class="hint" style="margin-top:10px;line-height:1.6">Nol data disimpan: centang hilang begitu halaman ditutup, dan tidak ada nomor dokumen yang diminta tool ini.</p>'));
    box.appendChild(T.nextSteps([
      { id: 'nik-saring', icon: '🔎', name: 'Saring NIK Form', desc: 'Cocokkan NIK dengan isian' },
      { id: 'blur-foto', icon: '🫣', name: 'Blur Foto', desc: 'Sensor NIK sebelum arsip' },
    ]));
  }

  root.appendChild(wadah);
  root.appendChild(T.row(btn));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Checklist ini untuk verifikasi onboarding (mis. agen QRIS/mitra toko). Jangan minta orang mengirim foto KTP lewat chat tanpa dasar yang jelas — dan simpan hasil verifikasinya terenkripsi.</p>'));
}
