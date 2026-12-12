import { h as T } from '../../core.js';
import { uraiNomor } from '../../osint-net.js';

export const meta = {
  id: 'nomor-hp-intel',
  name: 'Nomor HP Intel',
  cat: 'osint',
  icon: '📱',
  desc: 'Rapikan nomor HP Indonesia ke format resmi dan tebak operatornya dari prefix.',
  keywords: 'nomor hp,operator,telkomsel,indosat,xl,axis,tri,smartfren,prefix,e164,osint',
  since: '6.23.0',
};

export function render(root) {
  const inp = T.input('tel', '0812xxxxxxx atau +62812xxxxxxx');
  const inp2 = T.input('tel', 'nomor kedua untuk dibandingkan (opsional)');
  const box = T.out();
  let terakhir = '';

  function kartu(hasil, judul) {
    const wrap = T.el('<div style="margin-bottom:12px"></div>');
    wrap.appendChild(T.calcResult({
      big: hasil.operator || 'Tidak dikenal',
      label: judul + ' — tebakan operator dari prefix ' + hasil.prefix,
      rows: [
        ['Format resmi (E.164)', hasil.e164],
        ['Format nasional', hasil.nasional],
        ['Tampilan internasional', hasil.internasional],
        ['Panjang', hasil.panjang + ' angka'],
        ['Pola menarik', hasil.pola.length ? hasil.pola.join(', ') : 'tidak ada pola mencolok'],
      ],
      note: 'Prefix hanya tebakan: nomor bisa pindah operator tanpa ganti nomor (MNP), dan rentang baru muncul tiap tahun.',
    }));
    return wrap;
  }

  function jalan() {
    const a = uraiNomor(inp.value);
    if (!a.ok) {
      T.notice(box, T.esc(a.pesan), 'error');
      terakhir = '';
      return;
    }
    const b = inp2.value.trim() ? uraiNomor(inp2.value) : null;
    terakhir = a.e164 + ' — ' + (a.operator || 'operator tidak dikenal');
    T.show(box, '');
    box.appendChild(kartu(a, 'Nomor pertama'));
    if (b) {
      if (!b.ok) T.notice(box, T.esc('Nomor kedua: ' + b.pesan), 'error');
      else {
        box.appendChild(kartu(b, 'Nomor kedua'));
        const samaOperator = a.operator && a.operator === b.operator;
        box.appendChild(T.el('<p style="font-size:13.5px;line-height:1.6;margin:0 0 8px">'
          + (samaOperator ? 'Dua nomor ini beda prefix tapi satu operator menurut tabel.' : 'Dua nomor ini beda operator menurut tabel prefix.') + '</p>'));
      }
    }
    box.appendChild(T.row(T.copyBtn(() => terakhir, 'Salin ringkasan')));
    box.appendChild(T.nextSteps([
      { id: 'nik-urai', icon: '🪪', name: 'Urai NIK', desc: 'Baca data di KTP' },
      { id: 'cek-username', icon: '🔍', name: 'Cek Username', desc: 'Lacak nama pengguna' },
    ]));
  }

  const btn = T.btn('Urai nomor', jalan, true);
  [inp, inp2].forEach((el) => el.addEventListener('input', () => { if (terakhir) jalan(); }));
  root.appendChild(T.row(btn));
  root.appendChild(T.field('Nomor HP', inp, 'Boleh pakai +62, 62, atau 0 di depan — semuanya dirapikan.'));
  root.appendChild(T.field('Nomor pembanding', inp2, 'Opsional, buat cek apakah dua nomor satu operator.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Nomor tidak disimpan dan tidak dikirim ke mana pun — semua hitungan lokal. Tool ini tidak melacak lokasi pemilik nomor; data posisi seluler bukan data publik.</p>'));

  T.onLeave(() => {
    inp.value = '';
    inp2.value = '';
  });
}
