import { h as T } from '../../core.js';
import { csvSederhana, unduh, laporanMarkdown } from '../../osint-net.js';

export const meta = {
  id: 'bucket-probe',
  name: 'Bucket Probe',
  cat: 'redteam',
  icon: '🪣',
  desc: 'Cek bucket S3 / GCS / Azure: ada, bisa didaftar, atau 403. Cari data yang kebuka.',
  keywords: 'bucket,s3,gcs,azure,storage,leak,enumeration,redteam,data',
  since: '6.23.0',
  online: true,
};

/* Tiga penyedia, tiga pola balasan berbeda:
   - S3: 200 + <ListBucketResult> = bisa didaftar; 403 = ada tapi privat;
         404 NoSuchBucket = nama bebas.
   - GCS: 200 + <ListBucketResult> = publik; 404 = tidak ada.
   - Azure: 200 + <EnumerationResults> = container publik. */

export function render(root) {
  const inNama = T.input('text', 'nama bucket (boleh banyak, pisah spasi/koma)');
  const inRelay = T.input('url', 'relay (wajib)');
  const status = T.el('<div class="hint" style="margin:6px 0 0;white-space:pre-line" aria-live="polite"></div>');
  const box = T.out();
  const btn = T.btn('Probe', jalan, true);
  const btnExport = T.btn('Ekspor', () => ekspor(), false, true);
  let hasil = null;

  function relay() {
    const v = inRelay.value.trim() || (localStorage.getItem('osint.relay') || '');
    return v ? v.replace(/\/+$/, '') : null;
  }

  async function ambil(url) {
    const r = relay();
    if (!r) return null;
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 15000);
    const kerja = (async () => {
      const res = await fetch(r + '?url=' + encodeURIComponent(url), { signal: c.signal });
      const teks = await res.text();
      return { status: res.status, teks };
    })();
    try {
      const h = await Promise.race([
        kerja,
        new Promise((_, tolak) => setTimeout(() => tolak(new Error('timeout')), 12000)),
      ]);
      clearTimeout(t);
      return h;
    } catch (e) {
      clearTimeout(t);
      try { c.abort(); } catch (x) { /* sudah */ }
      return null;
    }
  }

  function nilaiAws(h) {
    if (!h) return ['gagal', ''];
    if (h.status === 200 && /<ListBucketResult/i.test(h.teks)) return ['BISA DIDAFTAR', 'semua objek terbaca publik'];
    if (h.status === 200 && /<KeyCount>0<\/KeyCount>/i.test(h.teks)) return ['KOSONG TAPI PUBLIK', 'bucket ada, tidak ada isi'];
    if (h.status === 403 && /AccessDenied/i.test(h.teks)) return ['ADA, PRIVAT', '403 AccessDenied — nama terpakai'];
    if (h.status === 404 && /NoSuchBucket/i.test(h.teks)) return ['NAMA BEBAS', 'NoSuchBucket — bisa dibuat sendiri'];
    if (h.status === 301 || h.status === 307) return ['REGION LAIN', 'bucket ada di region berbeda'];
    return ['status ' + h.status, (h.teks || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 70)];
  }

  function nilaiGcs(h) {
    if (!h) return ['gagal', ''];
    if (h.status === 200 && /<ListBucketResult|<EnumerationResults/i.test(h.teks)) return ['BISA DIDAFTAR', 'bucket GCS publik'];
    if (h.status === 403) return ['ADA, PRIVAT', '403 — nama terpakai'];
    if (h.status === 404) return ['NAMA BEBAS', 'tidak ada bucket ini'];
    return ['status ' + h.status, (h.teks || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 70)];
  }

  async function jalan() {
    const nama = [...new Set(inNama.value.split(/[\s,]+/).map((s) => s.trim().toLowerCase()).filter((s) => /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(s)))];
    if (!nama.length) { T.notice(box, T.esc('Isi nama bucket yang sah (huruf kecil, 3-63 karakter).'), 'error'); return; }
    if (!relay()) { T.notice(box, T.esc('Isi relay dulu.'), 'error'); return; }
    try { localStorage.setItem('osint.relay', inRelay.value.trim()); } catch (e) { /* penuh */ }

    btn.disabled = true;
    T.hide(box);
    hasil = [];
    try {
      for (let i = 0; i < nama.length; i++) {
        const n = nama[i];
        status.textContent = 'Probe ' + (i + 1) + '/' + nama.length + ': ' + n;
        const aws = await ambil('https://' + n + '.s3.amazonaws.com/');
        const [labelA, ketA] = nilaiAws(aws);
        const gcs = await ambil('https://storage.googleapis.com/' + n + '/');
        const [labelG, ketG] = nilaiGcs(gcs);
        const az = await ambil('https://' + n + '.blob.core.windows.net/?restype=service&comp=properties');
        let labelZ = 'tidak diperiksa';
        let ketZ = '';
        if (az) {
          if (az.status === 200) { labelZ = 'ADA (metadata publik)'; ketZ = 'service properties terbaca'; }
          else if (az.status === 404) { labelZ = 'NAMA BEBAS'; ketZ = 'akun storage tidak ada'; }
          else { labelZ = 'status ' + az.status; ketZ = ''; }
        }
        hasil.push({ nama: n, aws: labelA, awsKet: ketA, gcs: labelG, gcsKet: ketG, azure: labelZ, azureKet: ketZ });
      }
      const buka = hasil.filter((h) => /BISA DIDAFTAR|KOSONG TAPI PUBLIK/.test(h.aws + h.gcs));
      T.show(box, '');
      box.appendChild(T.calcResult({
        big: buka.length + ' terbuka',
        label: 'Bucket yang isinya bisa didaftar publik',
        rows: [
          ['Nama diperiksa', String(hasil.length)],
          ['Kombinasi dicek', String(hasil.length * 3)],
          ['Terbuka', String(buka.length)],
          ['Nama bebas', String(hasil.filter((h) => /NAMA BEBAS/.test(h.aws + h.gcs + h.azure)).length)],
        ],
        explain: buka.length
          ? 'Prioritas: ' + buka.slice(0, 3).map((h) => h.nama).join(', ') + '. Isinya bisa didaftar tanpa kredensial.'
          : 'Tidak ada yang terbuka dari nama yang diuji. Nama bebas tetap berguna untuk klaim.',
        note: 'Hanya GET daftar — nol unduh isi, nol tulis. 403 berarti nama terpakai tapi tertutup, bukan kosong.',
      }));

      const t = T.el('<div style="margin-top:12px"></div>');
      t.innerHTML = hasil.map((h) => '<div style="padding:6px 0;border-bottom:1px solid var(--line);font-size:12px;line-height:1.6">'
        + '<b>' + T.esc(h.nama) + '</b><br>'
        + '<span class="hint">S3: ' + T.esc(h.aws) + (h.awsKet ? ' — ' + T.esc(h.awsKet) : '') + '</span><br>'
        + '<span class="hint">GCS: ' + T.esc(h.gcs) + (h.gcsKet ? ' — ' + T.esc(h.gcsKet) : '') + '</span><br>'
        + '<span class="hint">Azure: ' + T.esc(h.azure) + (h.azureKet ? ' — ' + T.esc(h.azureKet) : '') + '</span></div>').join('');
      box.appendChild(t);
      status.textContent = 'Selesai: ' + buka.length + ' terbuka dari ' + hasil.length + ' nama.';
      btnExport.disabled = false;
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
      status.textContent = '';
    } finally {
      btn.disabled = false;
    }
  }

  function ekspor() {
    if (!hasil) return;
    const baris = hasil.map((h) => [h.nama, h.aws, h.gcs, h.azure]);
    unduh(csvSederhana(['bucket', 's3', 'gcs', 'azure'], baris), 'bucket-probe.csv', 'text/csv');
    unduh(laporanMarkdown('Probe bucket', [
      { judul: 'Ringkasan', baris: ['Nama: ' + hasil.length, 'Terbuka: ' + hasil.filter((h) => /BISA DIDAFTAR/.test(h.aws + h.gcs)).length] },
      { judul: 'Detail', tabel: [['bucket', 's3', 'gcs', 'azure'], ...baris] },
    ]), 'bucket-probe.md', 'text/markdown');
    status.textContent = 'CSV + MD diunduh.';
  }

  let r = '';
  try { r = localStorage.getItem('osint.relay') || ''; } catch (e) { r = ''; }
  inRelay.value = r;

  root.appendChild(T.row(btn, btnExport));
  root.appendChild(status);
  root.appendChild(T.field('Nama bucket', inNama, 'Contoh: nama-perusahaan-backup. Bisa banyak sekaligus.'));
  root.appendChild(T.field('Relay', inRelay, 'Wajib. CLONE_ALL=1.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Tiga penyedia sekaligus per nama: S3 (virtual host), GCS, Azure Blob. Membedakan "terbuka", "ada tapi privat", dan "nama bebas" — itu yang menentukan langkah berikutnya.</p>'));
}
