import { h as T } from '../../core.js';
import { uraiNik, csvSederhana, unduh, laporanMarkdown } from '../../osint-net.js';

export const meta = {
  id: 'nik-validasi-massal',
  name: 'Validasi NIK Massal',
  cat: 'osint',
  icon: '🧮',
  desc: 'Periksa ratusan NIK sekaligus: struktur, wilayah, tanggal lahir, dan duplikat.',
  keywords: 'nik,validasi,massal,batch,csv,duplikat,data pelanggan,osint',
  since: '6.23.0',
};

/* Validasi struktur saja. Tool ini TIDAK pernah menampilkan nama, alamat,
   atau identitas pemilik NIK — data kependudukan bukan data publik. */
export function validasi(nik) {
  const asli = String(nik).trim();
  const angka = asli.replace(/\D/g, '');
  const u = uraiNik(angka);
  if (!u.ok) return { nik: asli, ok: false, alasan: u.pesan };
  return {
    nik: angka,
    ok: true,
    provinsi: u.provinsi,
    wilayah: u.kodeKabupaten + '.' + u.kodeKecamatan,
    lahir: u.tanggalLahir,
    umur: u.umur,
    gender: u.perempuan ? 'P' : 'L',
  };
}

export function render(root) {
  const ta = T.ta(8, 'Tempel NIK, satu per baris (atau pisah koma / titik koma)');
  const status = T.el('<div class="hint" style="margin:6px 0 0" aria-live="polite"></div>');
  const box = T.out();
  const btn = T.btn('Validasi semua', jalan, true);
  const btnExport = T.btn('Ekspor', () => ekspor(), false, true);
  let hasil = null;

  function pecah(teks) {
    return String(teks).split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean).slice(0, 500);
  }

  function jalan() {
    const daftar = pecah(ta.value);
    if (!daftar.length) { T.notice(box, T.esc('Belum ada NIK yang ditempel.'), 'info'); return; }
    const peta = new Map();
    hasil = daftar.map((n) => {
      const r = validasi(n);
      const kunci = r.ok ? r.nik : null;
      if (kunci) peta.set(kunci, (peta.get(kunci) || 0) + 1);
      return r;
    });
    hasil.forEach((r) => { if (r.ok && peta.get(r.nik) > 1) r.alasan = 'duplikat (' + peta.get(r.nik) + '×)'; });

    const sah = hasil.filter((r) => r.ok).length;
    const gagal = hasil.length - sah;
    const dobel = hasil.filter((r) => r.ok && /duplikat/.test(r.alasan || '')).length;
    const laki = hasil.filter((r) => r.ok && r.gender === 'L').length;
    const perempuan = hasil.filter((r) => r.ok && r.gender === 'P').length;

    T.show(box, '');
    box.appendChild(T.calcResult({
      big: sah + '/' + hasil.length,
      label: 'NIK yang strukturnya sah',
      rows: [
        ['Sah', String(sah)],
        ['Gagal', String(gagal)],
        ['Duplikat', String(dobel)],
        ['Laki-laki / perempuan', laki + ' / ' + perempuan],
      ],
      explain: 'Yang diperiksa: 16 angka, kode provinsi dikenal, tanggal lahir benar-benar ada di kalender, dan bulan 1-12 (tanggal 41-71 dibaca sebagai penanda perempuan).',
      note: 'Ini validasi struktur, bukan verifikasi ke Dukcapil. NIK dengan struktur sah belum tentu terdaftar — dan tool ini tidak mencoba mencocokkannya ke siapa pun.',
    }));

    const tabel = T.el('<div style="margin-top:12px;overflow-x:auto"></div>');
    tabel.innerHTML = '<div style="display:grid;grid-template-columns:minmax(130px,1.4fr) 52px 1fr 1fr 46px;gap:6px;font-size:11.5px;color:var(--mut);padding-bottom:6px;border-bottom:1px solid var(--line)">'
      + '<span>NIK</span><span>St</span><span>Provinsi</span><span>Lahir</span><span>L/P</span></div>'
      + hasil.map((r) => '<div style="display:grid;grid-template-columns:minmax(130px,1.4fr) 52px 1fr 1fr 46px;gap:6px;font-size:12px;padding:5px 0;border-bottom:1px solid var(--line);align-items:baseline">'
        + '<span style="word-break:break-all">' + T.esc(r.nik) + '</span>'
        + '<b style="color:' + (r.ok ? 'var(--ok)' : 'var(--err)') + '">' + (r.ok ? '✓' : '✗') + '</b>'
        + '<span>' + T.esc(r.ok ? r.provinsi : (r.alasan || '-')) + '</span>'
        + '<span>' + T.esc(r.ok ? r.lahir : '-') + '</span>'
        + '<span>' + T.esc(r.ok ? r.gender : '-') + '</span></div>').join('');
    box.appendChild(tabel);
    status.textContent = hasil.length + ' baris diproses (batas 500).';
    btnExport.disabled = false;
  }

  function ekspor() {
    if (!hasil) return;
    const baris = hasil.map((r) => [r.nik, r.ok ? 'sah' : 'gagal', r.provinsi || '', r.lahir || '', r.gender || '', r.alasan || '']);
    unduh(csvSederhana(['nik', 'status', 'provinsi', 'tanggal_lahir', 'gender', 'alasan'], baris), 'validasi-nik.csv', 'text/csv');
    unduh(laporanMarkdown('Validasi struktur NIK', [
      { judul: 'Ringkasan', baris: ['Total: ' + hasil.length, 'Sah: ' + hasil.filter((r) => r.ok).length, 'Gagal: ' + hasil.filter((r) => !r.ok).length] },
      { judul: 'Rincian', tabel: [['nik', 'status', 'provinsi', 'tanggal_lahir', 'gender', 'alasan'], ...baris] },
    ]), 'validasi-nik.md', 'text/markdown');
    status.textContent = 'CSV + MD diunduh.';
  }

  root.appendChild(T.row(btn, btnExport));
  root.appendChild(status);
  root.appendChild(T.field('Daftar NIK', ta, 'Satu per baris. Pemisah spasi, koma, atau titik koma juga jalan.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Semua dihitung di HP. Tidak ada yang dikirim ke server, tidak ada nama atau alamat yang ditampilkan, dan daftar tidak disimpan.</p>'));
  T.onLeave(() => { ta.value = ''; });
}
