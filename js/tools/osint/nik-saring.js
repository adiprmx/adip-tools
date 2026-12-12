import { h as T } from '../../core.js';
import { uraiNik } from '../../osint-net.js';

export const meta = {
  id: 'nik-saring',
  name: 'Saring NIK Form',
  cat: 'osint',
  icon: '🔎',
  desc: 'Cocokkan NIK dengan tanggal lahir dan jenis kelamin yang diisi pendaftar sendiri.',
  keywords: 'nik,verifikasi,form,onboarding,ktp,tanggal lahir,gender,validasi',
  since: '6.23.0',
};

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

export function render(root) {
  const inNik = T.input('text', '16 angka NIK');
  inNik.inputMode = 'numeric';
  const inLahir = T.input('date', '');
  const inGender = T.select([['', 'Pilih'], ['L', 'Laki-laki'], ['P', 'Perempuan']], '');
  const box = T.out();
  const btn = T.btn('Cocokkan', jalan, true);

  function jalan() {
    const u = uraiNik(inNik.value);
    if (!u.ok) { T.notice(box, T.esc(u.pesan), 'error'); return; }
    if (!inLahir.value && !inGender.value) {
      T.notice(box, T.esc('Isi tanggal lahir atau jenis kelamin yang didaftarkan dulu.'), 'info');
      return;
    }
    const catatan = [];
    let cocok = true;

    if (inLahir.value) {
      const d = new Date(inLahir.value + 'T00:00:00Z');
      const nikTgl = new Date(Date.UTC(u.tahunTebakan, Number(u.tanggalLahir.split(' ')[2]), 0));
      const tglInput = d.getUTCDate();
      const blnInput = d.getUTCMonth() + 1;
      const thnInput = d.getUTCFullYear();
      const tglNik = Number(u.tanggalLahir.split(' ')[0]);
      const blnNik = BULAN.indexOf(u.tanggalLahir.split(' ')[1]) + 1;
      const thnNik = Number(u.tanggalLahir.split(' ')[2]);
      if (tglInput === tglNik && blnInput === blnNik && thnInput === thnNik) {
        catatan.push('Tanggal lahir COCOK dengan NIK (' + tglInput + ' ' + BULAN[blnInput - 1] + ' ' + thnInput + ').');
      } else {
        cocok = false;
        catatan.push('Tanggal lahir TIDAK cocok: di form ' + tglInput + ' ' + BULAN[blnInput - 1] + ' ' + thnInput + ', di NIK ' + tglNik + ' ' + BULAN[blnNik - 1] + ' ' + thnNik + '.');
      }
      void nikTgl;
    }

    if (inGender.value) {
      const nikGender = u.perempuan ? 'P' : 'L';
      if (nikGender === inGender.value) catatan.push('Jenis kelamin COCOK (' + (nikGender === 'L' ? 'laki-laki' : 'perempuan') + ').');
      else {
        cocok = false;
        catatan.push('Jenis kelamin TIDAK cocok: di form ' + (inGender.value === 'L' ? 'laki-laki' : 'perempuan') + ', di NIK ' + (nikGender === 'L' ? 'laki-laki' : 'perempuan') + '.');
      }
    }

    T.show(box, '');
    box.appendChild(T.calcResult({
      big: cocok ? 'Cocok' : 'Tidak cocok',
      label: 'Hasil pencocokan NIK dengan isian form',
      rows: [
        ['Provinsi di NIK', u.provinsi],
        ['Tanggal lahir di NIK', u.tanggalLahir],
        ['Jenis kelamin di NIK', u.perempuan ? 'Perempuan' : 'Laki-laki'],
        ['Umur menurut NIK', u.umur + ' tahun'],
      ],
      explain: catatan.join(' '),
      note: 'Ini penyaringan mandiri: yang dicek hanya kesesuaian antar-data yang dikirim pendaftar, bukan kebenaran data ke Dukcapil. Penipu yang memegang satu NIK asli tetap bisa lolos.',
    }));
    box.appendChild(T.el('<p class="hint" style="margin-top:10px;line-height:1.6">Nol data disimpan. Cocok dipakai sebagai langkah pertama sebelum verifikasi manual (foto KTP + selfie) pada alur onboarding.</p>'));
    box.appendChild(T.nextSteps([
      { id: 'nik-validasi-massal', icon: '🧮', name: 'Validasi Massal', desc: 'Bersihkan daftar NIK' },
      { id: 'wilayah-nik', icon: '🗺️', name: 'Wilayah NIK', desc: 'Nama kabupaten & kecamatan' },
    ]));
  }

  [inNik, inLahir, inGender].forEach((el) => el.addEventListener('change', () => {
    if (inNik.value.replace(/\D/g, '').length === 16) jalan();
  }));
  root.appendChild(T.row(btn));
  root.appendChild(T.field('NIK', inNik, 'Angka saja.'));
  root.appendChild(T.field('Tanggal lahir menurut pendaftar', inLahir, 'Dari form pendaftaran, bukan dari KTP.'));
  root.appendChild(T.field('Jenis kelamin menurut pendaftar', inGender, 'Kosongkan kalau tidak dikumpulkan.'));
  root.appendChild(box);
}
