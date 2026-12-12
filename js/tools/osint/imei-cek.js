import { h as T } from '../../core.js';

export const meta = {
  id: 'imei-cek',
  name: 'Cek IMEI',
  cat: 'osint',
  icon: '📲',
  desc: 'Validasi IMEI 15 angka dengan Luhn, baca TAC, dan tautan cek resmi Kemenperin.',
  keywords: 'imei,tac,luhn,hp,ponsel,perangkat,registrasi,kemenperin,osint',
  since: '6.23.0',
};

/* IMEI: 15 angka = TAC(8) + serial(6) + digit cek Luhn(1).
   IMEISV 16 angka menyimpan versi perangkat lunak di dua angka terakhir.
   IMEI yang sah TIDAK memberi tahu pemilik atau lokasi — yang bisa dibaca
   hanya TAC (model/type), dan itu pun butuh basis data GSMA resmi. */
export function luhn(nomor) {
  let jumlah = 0;
  const digit = String(nomor).replace(/\D/g, '');
  for (let i = 0; i < digit.length; i++) {
    let d = +digit[digit.length - 1 - i];
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    jumlah += d;
  }
  return jumlah % 10 === 0;
}

export function render(root) {
  const inp = T.input('text', '15 angka IMEI, misal 356938035643809');
  inp.inputMode = 'numeric';
  const box = T.out();
  const btn = T.btn('Periksa', jalan, true);

  function jalan() {
    const s = inp.value.replace(/\D/g, '');
    if (s.length !== 15 && s.length !== 16) {
      T.notice(box, T.esc('IMEI harus 15 angka (atau 16 untuk IMEISV). Yang masuk: ' + (s.length || 'kosong') + ' angka.'), 'error');
      return;
    }
    const sah = luhn(s);
    const tac = s.slice(0, 8);
    const serial = s.slice(8, 14);
    const cek = s.slice(14, 15);
    const sv = s.length === 16 ? s.slice(14, 16) : null;

    T.show(box, '');
    box.appendChild(T.calcResult({
      big: sah ? 'Sah' : 'Tidak sah',
      label: 'Digit cek Luhn IMEI ' + s,
      rows: [
        ['TAC (8 angka)', tac],
        ['Serial perangkat', serial],
        ['Digit cek', cek],
        ['IMEISV', sv || 'tidak ada (IMEI 15 angka)'],
        ['Jumlah angka', String(s.length)],
      ],
      explain: sah
        ? 'Digit cek cocok, artinya rangkaian angka ini tersusun sebagai IMEI yang benar. Itu bukan jaminan perangkat asli — IMEI palsu juga bisa dibuat lolos Luhn.'
        : 'Digit cek tidak cocok: kemungkinan besar salah ketik, atau nomornya dibuat asal. Perangkat asli selalu lolos uji ini.',
      note: 'Model perangkat dari TAC butuh basis data resmi GSMA yang berbayar. Tool ini TIDAK menebak merek dari TAC — kalau ditebak, hasilnya karangan.',
    }));

    box.appendChild(T.row(
      T.el('<a class="btn" href="https://imei.kemenperin.go.id/" target="_blank" rel="noopener">Cek resmi Kemenperin ↗</a>'),
      T.copyBtn(() => s, 'Salin IMEI'),
    ));
    box.appendChild(T.el('<p class="hint" style="margin-top:10px;line-height:1.6">Cek status registrasi (terdaftar/tidak) hanya bisa lewat situs resmi Kemenperin atau operator. Tool ini tidak mengirim IMEI ke mana pun — semua dihitung di HP kamu. IMEI tidak bisa dipakai melacak lokasi atau pemilik.</p>'));
    box.appendChild(T.nextSteps([
      { id: 'cek-hp-bekas', icon: '📱', name: 'Cek HP Bekas', desc: 'Periksa perangkat sebelum beli' },
      { id: 'nik-urai', icon: '🪪', name: 'Urai NIK', desc: 'Baca data di KTP' },
    ]));
  }

  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') jalan(); });
  inp.addEventListener('input', () => { if (inp.value.replace(/\D/g, '').length >= 14) jalan(); });
  root.appendChild(T.row(btn));
  root.appendChild(T.field('IMEI', inp, 'Dapat dilihat di dialer: ketik *#06#. Jangan bagikan IMEI ke orang tak dikenal.'));
  root.appendChild(box);
}
