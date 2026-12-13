import { h as T } from '../../core.js';

export const meta = {
  id: 'redos-finder',
  name: 'ReDoS Finder',
  cat: 'redteam',
  icon: '⏳',
  desc: 'Uji regex sendiri terhadap input jahat: temukan backtracking eksponensial sebelum dipakai produksi.',
  keywords: 'redos,regex,backtracking,dos,audit,keamanan,pola',
  since: '6.23.0',
};

/* Cara kerja: regex dijalankan di Worker dengan input yang tumbuh. Regex aman
   butuh waktu linier; regex jahat meledak eksponensial. Kalau waktu naik
   >2,5x setiap +2 karakter, itu tanda backtracking eksponensial. Worker
   dipakai supaya halaman tidak membeku saat regex jahat berjalan. */

const KANDIDAT = [
  { nama: 'a berturut-turut', buat: (n) => 'a'.repeat(n) + '!' },
  { nama: 'a + b', buat: (n) => 'a'.repeat(n) + 'b' },
  { nama: 'digit + huruf', buat: (n) => '1'.repeat(n) + 'x' },
  { nama: 'spasi + kata', buat: (n) => ' ' .repeat(n) + 'kata' },
  { nama: 'underscore', buat: (n) => '_'.repeat(n) + '-' },
];

const KODE_WORKER = `
self.onmessage = (e) => {
  const { pola, flags, teks } = e.data;
  let re;
  try { re = new RegExp(pola, flags); } catch (err) { self.postMessage({ ok: false, pesan: err.message }); return; }
  const t0 = performance.now();
  try { re.test(teks); } catch (err) {}
  self.postMessage({ ok: true, ms: performance.now() - t0 });
};
`;

export function render(root) {
  const inPola = T.input('text', '^(a+)+$');
  const inFlags = T.input('text', 'g');
  inFlags.value = 'g';
  const box = T.out();
  const status = T.el('<div class="hint" style="margin:6px 0 0"></div>');
  const btn = T.btn('Uji regex', jalan, true);

  function ujiDiWorker(pola, flags, teks, batasMs = 1500) {
    return new Promise((resolve) => {
      let url = '';
      try {
        const blob = new Blob([KODE_WORKER], { type: 'text/javascript' });
        url = URL.createObjectURL(blob);
      } catch (e) { resolve({ ok: false, pesan: 'Worker blob diblokir' }); return; }
      const w = new Worker(url);
      let selesai = false;
      const matikan = setTimeout(() => {
        if (selesai) return;
        selesai = true;
        w.terminate(); URL.revokeObjectURL(url);
        resolve({ ok: false, batas: true, ms: batasMs });
      }, batasMs);
      w.onmessage = (e) => {
        if (selesai) return;
        selesai = true;
        clearTimeout(matikan);
        w.terminate(); URL.revokeObjectURL(url);
        resolve(e.data);
      };
      w.postMessage({ pola, flags, teks });
    });
  }

  async function jalan() {
    if (!inPola.value.trim()) { T.notice(box, T.esc('Isi pola regex dulu.'), 'info'); return; }
    btn.disabled = true;
    T.hide(box);
    const hasil = [];
    try {
      for (const k of KANDIDAT) {
        status.textContent = 'Menguji pola: ' + k.nama;
        let terakhir = null;
        let lonjakan = 0;
        for (const n of [12, 16, 20, 24]) {
          const r = await ujiDiWorker(inPola.value, inFlags.value, k.buat(n), 1200);
          if (r.batas) { lonjakan = 99; terakhir = { ms: 1200, n, kena: true }; break; }
          if (!r.ok) { hasil.push({ nama: k.nama, pesan: r.pesan }); terakhir = null; break; }
          if (terakhir && terakhir.ms > 0 && r.ms / Math.max(0.01, terakhir.ms) > 2.5 && r.ms > 2) lonjakan++;
          terakhir = { ms: r.ms, n, kena: false };
        }
        if (terakhir && !terakhir.kena) hasil.push({ nama: k.nama, ms: terakhir.ms, lonjakan, n: terakhir.n });
        else if (terakhir && terakhir.kena) hasil.push({ nama: k.nama, ms: 1200, lonjakan: 99, n: terakhir.n });
      }

      const bahaya = hasil.filter((r) => r.lonjakan >= 2 || r.lonjakan === 99);
      T.show(box, '');
      box.appendChild(T.calcResult({
        big: bahaya.length ? 'RAWAN' : 'Aman',
        label: 'Hasil uji ReDoS untuk ' + inPola.value,
        rows: hasil.map((r) => [r.nama, r.pesan ? ('regex error: ' + r.pesan) : (r.ms >= 1200 ? '>1200 ms (meledak)' : r.ms.toFixed(1) + ' ms @' + r.n)]),
        explain: bahaya.length
          ? 'Waktu eksekusi melonjak saat input bertambah. Pola seperti ini bisa dibekukan dengan satu request di server yang memakainya.'
          : 'Waktu tumbuh wajar terhadap panjang input. Belum tentu aman untuk semua pola — ini uji tiga bentuk input.',
        note: 'Uji jalan di Worker supaya halaman tidak macet. Regex yang dilaporkan aman tetap perlu diuji dengan input khas aplikasi kamu.',
      }));
      status.textContent = 'Selesai.';
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
      status.textContent = '';
    } finally {
      btn.disabled = false;
    }
  }

  root.appendChild(T.row(btn));
  root.appendChild(status);
  root.appendChild(T.field('Pola regex', inPola, 'Tempel regex dari kode kamu, tanpa garis miring pembuka/penutup.'));
  root.appendChild(T.field('Flags', inFlags, 'g, i, m, s, u — boleh kosong.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Pola yang rawan biasanya punya pengulangan bersarang: <code>(a+)+</code>, <code>(.*)*</code>, <code>([a-z]+)*</code>. Ganti dengan kelas karakter atau batasi panjang input.</p>'));
}
