import { h as T } from '../../core.js';
import { ambil } from '../../osint-net.js';
import { uraiNik } from '../../osint-net.js';

export const meta = {
  id: 'wilayah-nik',
  name: 'Wilayah NIK',
  cat: 'osint',
  icon: '🗺️',
  desc: 'Terjemahkan kode wilayah di NIK jadi nama kabupaten/kota dan kecamatan dari data publik.',
  keywords: 'nik,wilayah,kabupaten,kecamatan,kodepos,osint,ktp,alamat,emsifa',
  since: '6.23.0',
  online: true,
};

const AKAR = 'https://www.emsifa.com/api-wilayah-indonesia/api/';
const cache = new Map();

async function json(url) {
  if (cache.has(url)) return cache.get(url);
  const r = await ambil(url);
  const hasil = r.ok && Array.isArray(r.data) ? r.data : null;
  if (hasil) cache.set(url, hasil);
  return hasil;
}

export function render(root) {
  const inp = T.input('text', '16 angka NIK');
  inp.inputMode = 'numeric';
  const status = T.el('<div class="hint" style="margin:6px 0 0" aria-live="polite"></div>');
  const box = T.out();
  const btn = T.btn('Cari wilayah', jalan, true);

  async function jalan() {
    const nik = inp.value.replace(/\D/g, '');
    if (nik.length !== 16) { T.notice(box, T.esc('NIK harus 16 angka.'), 'error'); return; }
    const u = uraiNik(nik);
    if (!u.ok) { T.notice(box, T.esc(u.pesan), 'error'); return; }
    btn.disabled = true;
    status.textContent = 'Mengambil daftar provinsi…';
    try {
      const prov = await json(AKAR + 'provinces.json');
      if (!prov) { T.notice(box, T.esc('Data wilayah tidak bisa diambil (butuh internet).'), 'error'); status.textContent = ''; return; }
      const p = prov.find((x) => x.id === u.kodeProvinsi);
      status.textContent = 'Mengambil kabupaten/kota…';
      const kab = await json(AKAR + 'regencies/' + u.kodeProvinsi + '.json');
      /* API memakai id tanpa titik: kabupaten "3171", kecamatan "317101". */
      const kabId = u.kodeProvinsi + u.kodeKabupaten;
      const k = (kab || []).find((x) => x.id === kabId);
      status.textContent = 'Mengambil kecamatan…';
      const kec = k ? await json(AKAR + 'districts/' + kabId + '.json') : null;
      /* Kecamatan ber-id 7 angka: kabupaten(4) + kecamatan(2) + 0. */
      const awalanKec = kabId + u.kodeKecamatan;
      const c = (kec || []).find((x) => x.id === awalanKec || x.id === awalanKec + '0');

      T.show(box, '');
      box.appendChild(T.calcResult({
        big: (k ? k.name : 'kode ' + u.kodeKabupaten) + (c ? ', ' + c.name : ''),
        label: 'Wilayah menurut kode di NIK',
        rows: [
          ['Provinsi', p ? p.name : u.provinsi],
          ['Kabupaten/kota', k ? k.name : 'kode ' + u.kodeKabupaten + ' tidak ditemukan di data'],
          ['Kecamatan', c ? c.name : 'kode ' + u.kodeKecamatan + ' tidak ditemukan di data'],
          ['Kode lengkap', u.kodeProvinsi + '.' + u.kodeKabupaten + '.' + u.kodeKecamatan],
        ],
        explain: 'Data wilayah dari basis kode BPS publik (emsifa/api-wilayah-indonesia). Kode yang tidak ada di data ditampilkan apa adanya — bukan ditebak.',
        note: 'Ini nama wilayah administratif, bukan alamat lengkap. NIK tidak menyimpan jalan, RT/RW, atau nomor rumah.',
      }));
      status.textContent = 'Selesai. Data wilayah disimpan di memori selama halaman terbuka.';
      box.appendChild(T.nextSteps([
        { id: 'nik-urai', icon: '🪪', name: 'Urai NIK', desc: 'Tanggal lahir & gender' },
        { id: 'dns-postur', icon: '📮', name: 'Postur DNS', desc: 'SPF, DMARC, DKIM' },
      ]));
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
      status.textContent = '';
    } finally {
      btn.disabled = false;
    }
  }

  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') jalan(); });
  root.appendChild(T.row(btn));
  root.appendChild(status);
  root.appendChild(T.field('NIK', inp, 'Enam angka pertama menentukan wilayah.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Sumber: api-wilayah-indonesia (kode BPS). Tool ini tidak mencari pemilik NIK — data kependudukan bukan data publik.</p>'));
}
