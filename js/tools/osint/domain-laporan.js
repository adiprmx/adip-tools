import { h as T } from '../../core.js';
import { rdap, dnsQuery, arsipWayback, tanggal, laporanMarkdown, unduh } from '../../osint-net.js';

export const meta = {
  id: 'domain-laporan',
  name: 'Laporan Domain',
  cat: 'osint',
  icon: '🌐',
  desc: 'Kumpulkan pendaftaran domain, DNS, dan jejak arsip jadi satu laporan siap simpan.',
  keywords: 'domain,whois,rdap,dns,mx,ns,txt,arsip,wayback,osint,laporan',
  since: '6.23.0',
  online: true,
};

const TIPE = ['A', 'AAAA', 'MX', 'NS', 'TXT'];

export function render(root) {
  const inp = T.input('text', 'contoh.com');
  const status = T.el('<div class="hint" style="margin:6px 0 0" aria-live="polite"></div>');
  const box = T.out();
  const btnJalan = T.btn('Kumpulkan', () => mulai(), true);
  const btnExport = T.btn('Ekspor laporan', () => ekspor(), false, true);
  let data = null;
  let domainTerakhir = '';

  function bersihkanDomain(v) {
    const s = String(v).trim().toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .replace(/[/?#].*$/, '');
    if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/.test(s)) return null;
    return s;
  }

  async function mulai() {
    const d = bersihkanDomain(inp.value);
    if (!d) {
      T.notice(box, T.esc('Domain tidak valid. Tulis tanpa https:// dan tanpa halaman, misal contoh.com'), 'error');
      return;
    }
    domainTerakhir = d;
    btnJalan.disabled = true;
    btnExport.disabled = true;
    T.hide(box);
    status.textContent = 'Mengambil data…';
    try {
      const [rd, ar] = await Promise.all([rdap(d), arsipWayback(d)]);
      const dns = {};
      for (const t of TIPE) {
        status.textContent = 'DNS ' + t + '…';
        dns[t] = await dnsQuery(d, t);
      }
      data = { domain: d, waktu: new Date().toISOString(), rdap: rd, dns, arsip: ar };

      T.show(box, '');
      const bagian = [];

      if (rd.ok) {
        bagian.push({
          judul: 'Pendaftaran',
          tabel: [
            ['Hal', 'Nilai'],
            ['Registrar', (rd.registrar || []).join(', ') || 'tidak disebut'],
            ['Terdaftar', tanggal(rd.terdaftar)],
            ['Diubah', tanggal(rd.diubah)],
            ['Kedaluwarsa', tanggal(rd.kedaluwarsa)],
            ['Status', (rd.status || []).join(', ') || '-'],
            ['Nameserver', (rd.nameserver || []).join(', ') || '-'],
          ],
        });
      } else {
        bagian.push({ judul: 'Pendaftaran', baris: [rd.pesan || 'RDAP tidak menjawab.'] });
      }

      bagian.push({
        judul: 'DNS',
        tabel: [['Tipe', 'Jawaban'], ...TIPE.map((t) => [t, dns[t].ok ? (dns[t].kosong ? 'kosong' : (dns[t].jawaban || []).map((a) => String(a.data || '').slice(0, 160)).join(' | ')) : (dns[t].pesan || 'gagal')])],
      });

      bagian.push({
        judul: 'Arsip',
        baris: [
          arsipDari(ar),
        ],
      });

      bagian.forEach((b) => {
        box.appendChild(T.el('<h3 style="font-size:14px;margin:14px 0 6px">' + T.esc(b.judul) + '</h3>'));
        if (b.tabel) {
          const t = T.el('<div></div>');
          t.innerHTML = b.tabel.slice(1).map((r) =>
            '<div style="display:flex;gap:10px;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line);font-size:13px">'
            + '<span style="color:var(--mut);flex:none;min-width:88px">' + T.esc(r[0]) + '</span>'
            + '<span style="word-break:break-word;text-align:right">' + T.esc(r[1]) + '</span></div>').join('');
          box.appendChild(t);
        } else {
          box.appendChild(T.el('<p style="font-size:13px;line-height:1.6;margin:0">' + T.esc((b.baris || []).join(' ')) + '</p>'));
        }
      });

      box.appendChild(T.nextSteps([
        { id: 'info-domain-rdap', icon: '📄', name: 'Info Domain RDAP', desc: 'Versi ringkas RDAP' },
        { id: 'ipintel', icon: '🛰️', name: 'IP & ASN', desc: 'Lacak IP ke penyedia' },
      ]));
      status.textContent = 'Selesai. ' + (rd.ok ? 'RDAP terjawab.' : 'RDAP tidak terjawab.');
      btnExport.disabled = false;
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
      status.textContent = '';
    } finally {
      btnJalan.disabled = false;
    }
  }

  function arsipDari(ar) {
    if (!ar.ok) return 'Arsip: ' + (ar.pesan || 'tidak menjawab');
    if (!ar.ada) return 'Arsip: tidak ada snapshot tersimpan.';
    return 'Arsip: snapshot terakhir ' + ar.terakhir + ' — ' + ar.url;
  }

  function ekspor() {
    if (!data) return;
    const d = data.domain;
    const barisRdap = data.rdap.ok
      ? [
        ['Registrar', (data.rdap.registrar || []).join(', ')],
        ['Terdaftar', tanggal(data.rdap.terdaftar)],
        ['Kedaluwarsa', tanggal(data.rdap.kedaluwarsa)],
        ['Nameserver', (data.rdap.nameserver || []).join(', ')],
        ['Status', (data.rdap.status || []).join(', ')],
      ]
      : [['RDAP', data.rdap.pesan || 'tidak menjawab']];
    const barisDns = TIPE.map((t) => [t, data.dns[t].ok ? (data.dns[t].kosong ? 'kosong' : (data.dns[t].jawaban || []).map((a) => String(a.data || '')).join(' | ')) : 'gagal']);
    const md = laporanMarkdown('Laporan domain: ' + d, [
      { judul: 'Pendaftaran', tabel: [['Hal', 'Nilai'], ...barisRdap] },
      { judul: 'DNS', tabel: [['Tipe', 'Jawaban'], ...barisDns] },
      { judul: 'Arsip', baris: [arsipDari(data.arsip)] },
      { judul: 'Sumber', baris: ['RDAP: rdap.org', 'DNS: dns.google (fallback cloudflare-dns.com)', 'Arsip: archive.org'] },
    ]);
    unduh(md, 'osint-domain-' + d + '.md', 'text/markdown');
    unduh(JSON.stringify(data, null, 2), 'osint-domain-' + d + '.json', 'application/json');
    status.textContent = 'Laporan MD + JSON diunduh.';
  }

  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') mulai(); });
  root.appendChild(T.row(btnJalan, btnExport));
  root.appendChild(status);
  root.appendChild(T.field('Domain', inp, 'Contoh: contoh.com. Tanpa https:// dan tanpa path.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Semua data dari sumber publik: RDAP, DNS publik, dan arsip Internet Archive. Tool ini tidak memindai port, tidak mencoba menembus, dan tidak menyentuh server domain itu selain query DNS.</p>'));

  T.onLeave(() => {
    inp.value = '';
  });
}
