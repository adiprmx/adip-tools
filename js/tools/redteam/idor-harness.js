import { h as T } from '../../core.js';
import { csvSederhana, unduh, laporanMarkdown } from '../../osint-net.js';

export const meta = {
  id: 'idor-harness',
  name: 'IDOR Harness',
  cat: 'redteam',
  icon: '🆔',
  desc: 'Ganti-ganti ID di URL pakai sesi sendiri: cari endpoint yang bocorkan data akun lain.',
  keywords: 'idor,bola,object,id,enumeration,akun,bocor,redteam',
  since: '6.23.0',
  online: true,
};

/* Cara paling jujur menguji IDOR: pakai SATU sesi (milik sendiri), lalu
   coba ID lain. Kalau server membalas 200 berisi data (bukan halaman login),
   berarti otorisasi tidak diperiksa — itu IDOR/BOLA.
   Pembanding: ID milik sendiri, supaya tahu bentuk "jawaban sah". */

export function render(root) {
  const inTpl = T.input('text', 'https://target/api/pesanan/{id}');
  const inCookie = T.input('text', 'cookie sesi sendiri (name=value; ...)');
  const inIdku = T.input('text', 'ID milik sendiri (pembanding)');
  const taId = T.ta(4, 'ID yang mau diuji: satu per baris, atau range 1-50');
  const inPenanda = T.input('text', 'penanda halaman login (mis. "Masuk" / "login")');
  const inRelay = T.input('url', 'relay (wajib)');
  const inJeda = T.input('number', 'jeda ms (200)');
  inJeda.value = '200';
  const status = T.el('<div class="hint" style="margin:6px 0 0;white-space:pre-line" aria-live="polite"></div>');
  const box = T.out();
  const btn = T.btn('Uji IDOR', jalan, true);
  const btnStop = T.btn('Berhenti', () => { if (ctrl) ctrl.abort(); }, false, true);
  const btnExport = T.btn('Ekspor', () => ekspor(), false, true);
  let hasil = null;
  let ctrl = null;

  function relay() {
    const v = inRelay.value.trim() || (localStorage.getItem('osint.relay') || '');
    return v ? v.replace(/\/+$/, '') : null;
  }

  async function ambil(url, cookie, sinyal) {
    const r = relay();
    if (!r) return null;
    let u = r + '?url=' + encodeURIComponent(url);
    if (cookie) u += '&cookie=' + encodeURIComponent(cookie);
    const c = sinyal || new AbortController();
    const t = setTimeout(() => c.abort(), 18000);
    const kerja = (async () => {
      const res = await fetch(u, { signal: c.signal });
      return { status: res.status, teks: await res.text() };
    })();
    try {
      const h = await Promise.race([kerja, new Promise((_, tolak) => setTimeout(() => tolak(new Error('timeout')), 15000))]);
      clearTimeout(t);
      return h;
    } catch (e) {
      clearTimeout(t);
      return null;
    }
  }

  function pecahId(teks) {
    const keluar = [];
    teks.split(/[\s,\n]+/).map((s) => s.trim()).filter(Boolean).forEach((s) => {
      const m = /^(\d+)\s*-\s*(\d+)$/.exec(s);
      if (m) {
        const a = Number(m[1]); const b = Number(m[2]);
        for (let i = a; i <= Math.min(b, a + 200); i++) keluar.push(String(i));
      } else keluar.push(s);
    });
    return [...new Set(keluar)].slice(0, 200);
  }

  async function jalan() {
    if (!/\{id\}/.test(inTpl.value)) { T.notice(box, T.esc('URL harus memuat {id} sebagai penanda posisi.'), 'error'); return; }
    const daftar = pecahId(taId.value);
    if (!daftar.length) { T.notice(box, T.esc('Isi daftar ID atau range.'), 'info'); return; }
    if (!relay()) { T.notice(box, T.esc('Isi relay dulu.'), 'error'); return; }
    try { localStorage.setItem('osint.relay', inRelay.value.trim()); } catch (e) { /* penuh */ }

    const cookie = inCookie.value.trim();
    const penanda = inPenanda.value.trim();
    const jeda = Math.max(0, Number(inJeda.value) || 0);

    btn.disabled = true;
    btnStop.disabled = false;
    btnExport.disabled = true;
    T.hide(box);
    ctrl = new AbortController();
    hasil = [];

    try {
      let dasar = null;
      if (inIdku.value.trim()) {
        status.textContent = 'Mengambil ID milik sendiri sebagai pembanding…';
        dasar = await ambil(inTpl.value.replace('{id}', inIdku.value.trim()), cookie, ctrl.signal);
      }

      for (let i = 0; i < daftar.length; i++) {
        if (ctrl.signal.aborted) break;
        const id = daftar[i];
        status.textContent = 'Uji ' + (i + 1) + '/' + daftar.length + ': id=' + id;
        const r = await ambil(inTpl.value.replace('{id}', encodeURIComponent(id)), cookie, ctrl.signal);
        if (!r) { hasil.push({ id, nilai: 'gagal', status: 0, ukuran: 0, cuplik: '' }); continue; }
        const login = penanda ? (r.teks || '').includes(penanda) : false;
        let nilai = 'terlindungi';
        if (r.status >= 200 && r.status < 300 && !login) nilai = 'BOCOR';
        else if (r.status >= 300 && r.status < 400) nilai = 'dialihkan';
        else if (login) nilai = 'halaman login';
        else if (r.status === 404) nilai = 'tidak ada';
        else if (r.status === 401 || r.status === 403) nilai = 'ditolak';
        hasil.push({ id, nilai, status: r.status, ukuran: (r.teks || '').length, cuplik: (r.teks || '').replace(/\s+/g, ' ').slice(0, 100) });
        if (jeda) await new Promise((res) => setTimeout(res, jeda));
      }

      const bocor = hasil.filter((h) => h.nilai === 'BOCOR');
      T.show(box, '');
      box.appendChild(T.calcResult({
        big: bocor.length + ' bocor',
        label: 'ID yang dibalas 200 tanpa halaman login',
        rows: [
          ['ID diuji', String(hasil.length)],
          ['Bocor', String(bocor.length)],
          ['Ditolak (401/403)', String(hasil.filter((h) => h.nilai === 'ditolak').length)],
          ['Dialihkan', String(hasil.filter((h) => h.nilai === 'dialihkan').length)],
          ['Pembanding (ID sendiri)', dasar ? 'HTTP ' + dasar.status + ' · ' + (dasar.teks || '').length + ' B' : 'tidak diisi'],
        ],
        explain: bocor.length
          ? 'Contoh: id ' + bocor.slice(0, 5).map((h) => h.id).join(', ') + '. Server membalas 200 berisi data untuk ID yang bukan milik sesi ini — itu indikasi IDOR/BOLA.'
          : 'Tidak ada yang bocor dari daftar ini. Coba tambah rentang ID, atau pastikan cookie masih hidup.',
        note: 'Isi penanda halaman login supaya putusan tegas. Tanpa itu, halaman login yang dibalas 200 bisa dihitung bocor.',
      }));

      const t = T.el('<div style="margin-top:10px"></div>');
      t.innerHTML = hasil.slice(0, 60).map((h) => '<div style="display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px solid var(--line);font-size:11.5px">'
        + '<span>id ' + T.esc(h.id) + '</span>'
        + '<b style="flex:none;color:' + (h.nilai === 'BOCOR' ? 'var(--ok)' : 'var(--mut)') + '">' + T.esc(h.nilai) + ' · ' + h.status + '</b></div>').join('');
      box.appendChild(t);
      status.textContent = 'Selesai: ' + bocor.length + ' bocor dari ' + hasil.length + ' ID.';
      btnExport.disabled = false;
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
      status.textContent = '';
    } finally {
      ctrl = null;
      btn.disabled = false;
      btnStop.disabled = true;
    }
  }

  function ekspor() {
    if (!hasil) return;
    const baris = hasil.map((h) => [h.id, h.nilai, String(h.status), String(h.ukuran), h.cuplik]);
    unduh(csvSederhana(['id', 'nilai', 'status', 'ukuran', 'cuplik'], baris), 'idor.csv', 'text/csv');
    unduh(laporanMarkdown('Uji IDOR', [
      { judul: 'Ringkasan', baris: ['Diuji: ' + hasil.length, 'Bocor: ' + hasil.filter((h) => h.nilai === 'BOCOR').length] },
      { judul: 'Detail', tabel: [['id', 'nilai', 'status', 'ukuran'], ...baris] },
    ]), 'idor.md', 'text/markdown');
    status.textContent = 'CSV + MD diunduh.';
  }

  let r = '';
  try { r = localStorage.getItem('osint.relay') || ''; } catch (e) { r = ''; }
  inRelay.value = r;

  root.appendChild(T.row(btn, btnStop, btnExport));
  root.appendChild(status);
  root.appendChild(T.field('URL dengan {id}', inTpl, 'Contoh: /api/pesanan/{id} atau /user/{id}/profil'));
  root.appendChild(T.field('Cookie sendiri', inCookie, 'Sesi akun A. Dipakai untuk mengakses ID akun B.'));
  root.appendChild(T.field('ID milik sendiri', inIdku, 'Pembanding: bentuk jawaban yang sah.'));
  root.appendChild(T.field('Daftar ID', taId, 'Satu per baris, atau range 1-50 (maks 200).'));
  root.appendChild(T.field('Penanda login', inPenanda, 'Kata di halaman login, mis. "Masuk" atau "Password".'));
  root.appendChild(T.field('Jeda ms', inJeda, 'Default 200 ms.'));
  root.appendChild(T.field('Relay', inRelay, 'Wajib.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Hanya GET. Nol perubahan data. Yang diuji: apakah server memeriksa kepemilikan ID, bukan cuma login.</p>'));
}
