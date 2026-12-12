import { h as T } from '../../core.js';
import { uraiNik } from '../../osint-net.js';

export const meta = {
  id: 'nik-urai',
  name: 'Urai NIK',
  cat: 'osint',
  icon: '🪪',
  desc: 'Baca 16 digit NIK: provinsi, tanggal lahir, jenis kelamin, dan validitas tanggalnya.',
  keywords: 'nik,ktp,e-ktp,nomor induk kependudukan,provinsi,tanggal lahir,osint,validasi',
  since: '6.23.0',
};

export function render(root) {
  const inp = T.input('text', '16 angka NIK, misal 3171xxxxxxxxxxxx');
  inp.inputMode = 'numeric';
  const box = T.out();
  let terakhir = '';

  function jalan() {
    const hasil = uraiNik(inp.value);
    if (!hasil.ok) {
      T.notice(box, T.esc(hasil.pesan), 'error');
      terakhir = '';
      return;
    }
    terakhir = 'NIK ' + hasil.nik + ': ' + hasil.provinsi + ', lahir ' + hasil.tanggalLahir + ', ' + (hasil.perempuan ? 'perempuan' : 'laki-laki') + ', umur ' + hasil.umur + ' tahun.';
    T.show(box, '');
    box.appendChild(T.calcResult({
      big: hasil.provinsi,
      label: 'Provinsi sesuai kode ' + hasil.kodeProvinsi,
      rows: [
        ['Tanggal lahir', hasil.tanggalLahir],
        ['Jenis kelamin', hasil.perempuan ? 'Perempuan' : 'Laki-laki'],
        ['Umur sekarang', hasil.umur + ' tahun'],
        ['Kode kabupaten/kota', hasil.kodeKabupaten],
        ['Kode kecamatan', hasil.kodeKecamatan],
        ['Nomor urut', hasil.nomorUrut],
      ],
      explain: 'Enam angka di depan menunjuk wilayah, enam berikutnya tanggal lahir, empat terakhir nomor urut pendaftaran. Tanggal lahir perempuan ditambah 40 — itu sebabnya angka tanggalnya bisa lebih dari 31.',
      note: 'Tahun lahir ditebak dari dua digit terakhir (' + hasil.tahunTebakan + ') karena NIK tidak menyimpan abad. Nama kabupaten/kecamatan tidak ditebak tool ini: tabelnya 500+ baris dan berubah tiap pemekaran, jadi kodenya ditampilkan apa adanya.',
      actions: [T.copyBtn(() => terakhir, 'Salin ringkasan')],
    }));
    box.appendChild(T.nextSteps([
      { id: 'nomor-hp-intel', icon: '📱', name: 'Nomor HP', desc: 'Cek operator dari prefix' },
      { id: 'dork-builder', icon: '🎯', name: 'Dork Builder', desc: 'Rakit query riset' },
    ]));
  }

  const btn = T.btn('Urai NIK', jalan, true);
  inp.addEventListener('input', () => { if (terakhir) jalan(); });
  root.appendChild(T.row(btn));
  root.appendChild(T.field('NIK', inp, 'Angka saja, spasi dan tanda baca dibuang otomatis.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Semua hitungan di HP kamu, tidak ada yang dikirim ke server. Tool ini hanya mengurai angka yang kamu punya sendiri — bukan mencari pemilik NIK di internet, karena data kependudukan bukan data publik.</p>'));

  T.onLeave(() => {
    inp.value = '';
  });
}
