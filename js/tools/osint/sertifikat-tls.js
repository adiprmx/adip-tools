import { h as T } from '../../core.js';
import { ambil, dnsQuery, csvSederhana, unduh, laporanMarkdown } from '../../osint-net.js';

export const meta = {
  id: 'sertifikat-tls',
  name: 'Sertifikat TLS',
  cat: 'osint',
  icon: '📜',
  desc: 'Bongkar Certificate Transparency: subdomain, penerbit, dan masa berlaku sertifikat.',
  keywords: 'tls,ssl,sertifikat,ct,crt.sh,subdomain,osint,recon,san,domain',
  since: '6.23.0',
  online: true,
};

/* crt.sh mengembalikan satu baris per sertifikat. Kolom yang dipakai:
   issuer_ca_id, issuer_name, common_name, name_value (bisa multi-baris),
   not_before, not_after, entry_timestamp. Data ini publik: setiap
   sertifikat yang terbit memang dicatat ke log CT. */
function barisSertifikat(teks) {
  let data;
  try { data = JSON.parse(teks); } catch (e) { return null; }
  if (!Array.isArray(data)) return null;
  const seen = new Set();
  return data.map((r) => ({
    cn: String(r.common_name || '').slice(0, 120),
    penerbit: String(r.issuer_name || '').replace(/^C\s*=\s*\w+,\s*/i, '').slice(0, 120),
    mulai: String(r.not_before || '').slice(0, 10),
    habis: String(r.not_after || '').slice(0, 10),
    nama: String(r.name_value || ''),
    id: r.serial_number || r.id || '',
  })).filter((r) => {
    const k = r.cn + '|' + r.habis;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function daftarNama(sertifikat) {
  const set = new Set();
  sertifikat.forEach((s) => {
    String(s.nama || '').split('\n').forEach((n) => {
      const v = n.trim().toLowerCase().replace(/^\*\./, '*');
      if (v && v.includes('.') && v.length < 120) set.add(v);
    });
  });
  return [...set].sort();
}

export function render(root) {
  const inDomain = T.input('text', 'contoh.com');
  const status = T.el('<div class="hint" style="margin:6px 0 0" aria-live="polite"></div>');
  const box = T.out();
  const btnJalan = T.btn('Bongkar', () => mulai(), true);
  const btnExport = T.btn('Ekspor', () => ekspor(), false, true);
  let data = null;

  function bersih(v) {
    const s = String(v).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/?#].*$/, '');
    return /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/.test(s) ? s : null;
  }

  async function mulai() {
    const d = bersih(inDomain.value);
    if (!d) { T.notice(box, T.esc('Domain tidak valid. Tanpa https:// dan tanpa halaman.'), 'error'); return; }
    btnJalan.disabled = true;
    btnExport.disabled = true;
    T.hide(box);
    status.textContent = 'Menanyakan log CT… (crt.sh kadang lambat atau balas 502)';
    try {
      let sertifikat = null;
      let pesan = '';
      for (let coba = 1; coba <= 3 && !sertifikat; coba++) {
        const r = await ambil('https://crt.sh/?q=' + encodeURIComponent('%25.' + d) + '&output=json');
        if (r.ok) {
          sertifikat = barisSertifikat(r.teks || '');
          if (!sertifikat) pesan = 'Jawaban crt.sh bukan JSON yang bisa dibaca (kadang balas halaman 502).';
        } else {
          pesan = 'crt.sh balas HTTP ' + r.status + '.';
        }
        if (!sertifikat) await new Promise((res) => setTimeout(res, 1200 * coba));
      }
      if (!sertifikat) {
        T.notice(box, T.esc('Gagal mengambil log CT: ' + (pesan || 'tidak diketahui') + ' Coba lagi nanti — ini gangguan di crt.sh, bukan di tool.'), 'error');
        status.textContent = '';
        return;
      }
      const nama = daftarNama(sertifikat);
      const san = nama.filter((n) => !n.startsWith('*'));
      const wildcard = nama.filter((n) => n.startsWith('*'));
      const penerbit = [...new Set(sertifikat.map((s) => s.penerbit).filter(Boolean))];
      const terbaru = sertifikat.slice().sort((a, b) => String(b.habis).localeCompare(String(a.habis)))[0];
      data = { domain: d, waktu: new Date().toISOString(), jumlah: sertifikat.length, nama, san, wildcard, penerbit, sertifikat };

      T.show(box, '');
      box.appendChild(T.calcResult({
        big: san.length + ' nama',
        label: 'Subdomain yang pernah muncul di sertifikat ' + d,
        rows: [
          ['Sertifikat di log', String(sertifikat.length)],
          ['Nama unik', String(nama.length)],
          ['Wildcard', wildcard.length ? wildcard.join(', ') : 'tidak ada'],
          ['Penerbit', penerbit.join(', ') || '-'],
          ['Sertifikat terbaru habis', terbaru ? terbaru.habis : '-'],
        ],
        explain: 'Setiap sertifikat TLS dicatat ke Certificate Transparency dan log itu publik. Dari situ kelihatan subdomain yang pernah hidup — sering termasuk yang sudah tidak dipakai tapi masih punya DNS.',
        note: 'Subdomain di sini bukti PERNAH terbit sertifikat, bukan bukti masih hidup. Verifikasi terpisah lewat DNS atau HTTP.',
      }));

      const daftar = T.el('<div style="margin-top:12px"></div>');
      daftar.innerHTML = '<div class="hint" style="margin-bottom:6px">' + san.length + ' nama tanpa wildcard, diurutkan:</div>'
        + san.map((n) => '<div style="padding:5px 0;border-bottom:1px solid var(--line);font-size:13px;word-break:break-all">' + T.esc(n) + '</div>').join('');
      box.appendChild(daftar);
      box.appendChild(T.nextSteps([
        { id: 'domain-laporan', icon: '🌐', name: 'Laporan Domain', desc: 'RDAP + DNS + arsip' },
        { id: 'dns-postur', icon: '📮', name: 'Postur DNS', desc: 'SPF, DMARC, DKIM' },
      ]));
      status.textContent = 'Selesai.';
      btnExport.disabled = false;
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
      status.textContent = '';
    } finally {
      btnJalan.disabled = false;
    }
  }

  function ekspor() {
    if (!data) return;
    unduh(csvSederhana(['nama', 'wildcard'], data.nama.map((n) => [n, n.startsWith('*') ? 'ya' : 'tidak'])), 'ct-' + data.domain + '.csv', 'text/csv');
    unduh(JSON.stringify(data, null, 2), 'ct-' + data.domain + '.json', 'application/json');
    unduh(laporanMarkdown('Certificate Transparency: ' + data.domain, [
      { judul: 'Ringkasan', baris: ['Sertifikat: ' + data.jumlah, 'Nama unik: ' + data.nama.length, 'Penerbit: ' + data.penerbit.join(', ')] },
      { judul: 'Nama', tabel: [['nama', 'wildcard'], ...data.nama.map((n) => [n, n.startsWith('*') ? 'ya' : 'tidak'])] },
    ]), 'ct-' + data.domain + '.md', 'text/markdown');
    status.textContent = 'CSV, JSON, MD diunduh.';
  }

  inDomain.addEventListener('keydown', (e) => { if (e.key === 'Enter') mulai(); });
  root.appendChild(T.row(btnJalan, btnExport));
  root.appendChild(status);
  root.appendChild(T.field('Domain', inDomain, 'Contoh: adipmusic.my.id. Sumber: crt.sh (log Certificate Transparency).'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Semua data dari log publik Certificate Transparency. Tool ini tidak memindai port dan tidak menghubungi host yang ditemukan.</p>'));
}
