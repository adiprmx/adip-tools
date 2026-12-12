import { h as T } from '../../core.js';
import { uraiNomor } from '../../osint-net.js';

export const meta = {
  id: 'wa-intel',
  name: 'WhatsApp & Nomor',
  cat: 'osint',
  icon: '💬',
  desc: 'Rapikan nomor untuk WhatsApp: format resmi, link chat, operator, dan pola nomor.',
  keywords: 'whatsapp,wa,wa.me,nomor,hp,operator,osint,chat,link',
  since: '6.23.0',
};

export function render(root) {
  const inp = T.input('tel', '0812xxxxxxx atau +62812xxxxxxx');
  const pesan = T.input('text', 'pesan awal (opsional)');
  const box = T.out();
  const btn = T.btn('Siapkan', jalan, true);

  function jalan() {
    const h = uraiNomor(inp.value);
    if (!h.ok) { T.notice(box, T.esc(h.pesan), 'error'); return; }
    const nomorWa = h.e164.replace('+', '');
    const teks = pesan.value.trim();
    const link = 'https://wa.me/' + nomorWa + (teks ? '?text=' + encodeURIComponent(teks) : '');

    T.show(box, '');
    box.appendChild(T.calcResult({
      big: h.operator || 'operator tidak dikenal',
      label: 'Tebakan operator dari prefix ' + h.prefix,
      rows: [
        ['Format resmi', h.e164],
        ['Nomor untuk wa.me', nomorWa],
        ['Tampilan', h.internasional],
        ['Panjang', h.panjang + ' angka'],
        ['Pola', h.pola.length ? h.pola.join(', ') : 'tidak ada pola mencolok'],
      ],
      explain: 'Link wa.me membuka chat langsung tanpa menyimpan nomor. Kalau nomornya tidak punya WhatsApp, WhatsApp akan bilang sendiri — tool ini tidak bisa memeriksanya diam-diam.',
      note: 'Prefix operator hanya tebakan (nomor bisa pindah operator). Tool ini TIDAK memeriksa apakah nomor aktif, terdaftar WhatsApp, atau milik siapa — data itu tidak publik dan tidak bisa dibaca dari browser.',
    }));
    box.appendChild(T.row(
      T.el('<a class="btn" href="' + T.esc(link) + '" target="_blank" rel="noopener">Buka chat ↗</a>'),
      T.copyBtn(() => link, 'Salin link'),
      T.copyBtn(() => h.e164, 'Salin nomor'),
    ));
    box.appendChild(T.el('<p class="hint" style="margin-top:10px;line-height:1.6">Nomor tidak dikirim ke server mana pun. Untuk menyimpan nomor tanpa membuka chat, pakai tombol Salin lalu tempel di kontak WhatsApp.</p>'));
    box.appendChild(T.nextSteps([
      { id: 'nomor-hp-intel', icon: '📱', name: 'Nomor HP Intel', desc: 'Bandingkan dua nomor' },
      { id: 'format-hp', icon: '🔢', name: 'Format Nomor HP', desc: 'Rapikan banyak nomor sekaligus' },
    ]));
  }

  [inp, pesan].forEach((el) => el.addEventListener('input', () => { if (inp.value.replace(/\D/g, '').length >= 9) jalan(); }));
  root.appendChild(T.row(btn));
  root.appendChild(T.field('Nomor', inp, 'Boleh 08…, 62…, atau +62….'));
  root.appendChild(T.field('Pesan awal', pesan, 'Opsional, ikut terisi saat chat dibuka.'));
  root.appendChild(box);
}
