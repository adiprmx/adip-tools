import { h as T } from '../../core.js';
import { dnsQuery, csvSederhana, unduh, laporanMarkdown } from '../../osint-net.js';

export const meta = {
  id: 'dns-bruteforce',
  name: 'Bruteforce Subdomain',
  cat: 'osint',
  icon: '🧷',
  desc: 'Tebak subdomain lewat DNS-over-HTTPS dengan deteksi wildcard, tanpa relay.',
  keywords: 'subdomain,bruteforce,dns,doh,recon,enumerasi,wildcard,osint',
  since: '6.23.0',
  online: true,
};

/* Wordlist kecil tapi padat: nama yang paling sering benar-benar ada pada
   deployment nyata (panel, api, staging, mail, dsb). Bisa ditambah sendiri. */
const KATA = `www api app admin panel cms mail smtp imap pop webmail ftp sftp ssh vpn
dev stage staging test uat prod beta demo sandbox preview lab qa
cdn static assets img images media files upload uploads download downloads
blog news docs doc wiki help support status monitor metrics grafana prometheus kibana
git gitlab github bitbucket registry repo repos svn ci cd jenkins
db database mysql postgres pgsql mongo redis elastic search solr
auth sso login logout id account accounts user users member members
shop store cart checkout payment pay invoice billing
mobile m m2 wap pwa app2
internal intranet extranet partner partners vendor hr payroll
ns ns1 ns2 dns dns1 dns2 mx mx1 mx2
autodiscover autoconfig lyncdiscover enterpriseregistration
calendar drive meet chat video rtc sip voip pbx
proxy gw gateway firewall router switch ap
k8s kubernetes docker swarm rancher
backup bak old new v2 v3 legacy
cache edge origin
ip ipv4 ipv6 v6
analytics stats tracking pixel
forms survey
careers job jobs
legal privacy terms
forum community
newsletter email emails`.split(/\s+/).filter(Boolean);

const BATAS = 10;

export function render(root) {
  const inDomain = T.input('text', 'contoh.com');
  const inTambahan = T.ta(3, 'tambahan kata sendiri, satu per baris (opsional)');
  const cekWildcard = T.el('<label style="display:flex;gap:8px;align-items:center;font-size:13px;margin:4px 0"><input type="checkbox" checked> deteksi wildcard dulu (penting)</label>');
  const status = T.el('<div class="hint" style="margin:6px 0 0;white-space:pre-line" aria-live="polite"></div>');
  const box = T.out();
  const btnJalan = T.btn('Jalankan', () => mulai(), true);
  const btnStop = T.btn('Berhenti', () => { if (jalan) jalan.abort(); }, false, true);
  const btnExport = T.btn('Ekspor', () => ekspor(), false, true);
  let hasil = null;
  let domainTerakhir = '';
  let wildcard = null;
  let jalan = null;

  function bersih(v) {
    const s = String(v).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/?#].*$/, '');
    return /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/.test(s) ? s : null;
  }

  const labelAcak = () => 'zzq' + Math.random().toString(36).slice(2, 10);

  async function cekSatu(nama, sinyal) {
    const a = await dnsQuery(nama, 'A', sinyal);
    if (a.ok && !a.kosong && (a.jawaban || []).length) {
      const ip = (a.jawaban || []).map((x) => String(x.data || '')).filter(Boolean);
      const cname = (a.jawaban || []).filter((x) => x.type === 5).map((x) => String(x.data || ''));
      return { nama, ada: true, ip, cname };
    }
    const c = await dnsQuery(nama, 'CNAME', sinyal);
    if (c.ok && !c.kosong && (c.jawaban || []).length) {
      return { nama, ada: true, ip: [], cname: (c.jawaban || []).map((x) => String(x.data || '')).filter(Boolean) };
    }
    return { nama, ada: false, ip: [], cname: [] };
  }

  async function mulai() {
    const d = bersih(inDomain.value);
    if (!d) { T.notice(box, T.esc('Domain tidak valid. Contoh: adipmusic.my.id'), 'error'); return; }
    domainTerakhir = d;
    jalan = new AbortController();
    btnJalan.disabled = true;
    btnStop.disabled = false;
    btnExport.disabled = true;
    T.hide(box);
    wildcard = null;

    try {
      if (cekWildcard.querySelector('input').checked) {
        status.textContent = 'Uji wildcard…';
        const uji = await cekSatu(labelAcak() + '.' + d, jalan.signal);
        wildcard = uji.ada ? (uji.ip[0] || uji.cname[0] || 'aktif') : null;
        if (wildcard) {
          T.notice(box, '<b>Wildcard DNS terdeteksi</b><br>' + T.esc('Semua nama acak ikut terjawab (' + wildcard + '). Artinya DNS menjawab apa pun, jadi "ketemu" di bawah BELUM tentu subdomain nyata. Hasil tetap ditampilkan, tapi ditandai.')
            , 'info');
        }
      }

      const tambahan = inTambahan.value.split(/[\s,]+/).map((s) => s.trim().toLowerCase()).filter((s) => /^[a-z0-9-]{1,40}$/.test(s));
      const daftar = [...new Set([...KATA, ...tambahan])];
      const total = daftar.length;
      let selesai = 0;
      hasil = [];
      const sinyal = jalan.signal;

      const pekerja = async () => {
        while (daftar.length && !sinyal.aborted) {
          const k = daftar.shift();
          const r = await cekSatu(k + '.' + d, sinyal);
          selesai++;
          if (r.ada) hasil.push(Object.assign(r, { wildcard: Boolean(wildcard) }));
          if (selesai % 10 === 0 || selesai === total) {
            status.textContent = 'Cek ' + selesai + '/' + total + ' — ketemu ' + hasil.length;
          }
        }
      };
      await Promise.all(Array.from({ length: BATAS }, pekerja));

      hasil.sort((a, b) => a.nama.localeCompare(b.nama));
      render();
      status.textContent = (sinyal.aborted ? 'Dihentikan. ' : 'Selesai. ') + 'Cek ' + selesai + ' nama, ketemu ' + hasil.length
        + (wildcard ? ' (WILDCARD aktif: verifikasi manual)' : '');
      btnExport.disabled = false;
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
      status.textContent = '';
    } finally {
      jalan = null;
      btnJalan.disabled = false;
      btnStop.disabled = true;
    }
  }

  function render() {
    T.show(box, '');
    box.appendChild(T.calcResult({
      big: hasil.length + ' subdomain',
      label: 'Nama yang menjawab DNS untuk ' + domainTerakhir,
      rows: [
        ['Nama diuji', String(KATA.length + inTambahan.value.split(/[\s,]+/).filter(Boolean).length)],
        ['Ketemu', String(hasil.length)],
        ['Wildcard', wildcard ? 'AKTIF — hasil belum terverifikasi' : 'tidak'],
      ],
      explain: wildcard
        ? 'Karena wildcard aktif, setiap nama acak pun terjawab. Yang di bawah ini hanya kandidat; buktikan dengan membandingkan IP/CNAME atau membuka HTTP-nya.'
        : 'Tidak ada wildcard: nama yang terjawab memang punya catatan DNS sendiri.',
      note: 'DNS saja tidak membuktikan layanan hidup. Subdomain bisa menunjuk ke server mati atau parkir.',
    }));
    const tabel = T.el('<div style="margin-top:12px;overflow-x:auto"></div>');
    tabel.innerHTML = hasil.length
      ? hasil.map((r) => '<div style="display:flex;gap:10px;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--line);font-size:12.5px">'
        + '<span style="word-break:break-all">' + T.esc(r.nama) + (r.wildcard ? ' <b style="color:var(--warn)">~wildcard</b>' : '') + '</span>'
        + '<span class="hint" style="text-align:right;flex:none;max-width:45%;word-break:break-all">' + T.esc((r.ip[0] || r.cname[0] || '-')) + '</span></div>').join('')
      : '<p class="hint">Tidak ada yang menjawab.</p>';
    box.appendChild(tabel);
    box.appendChild(T.nextSteps([
      { id: 'sertifikat-tls', icon: '📜', name: 'Sertifikat TLS', desc: 'Subdomain dari log CT' },
      { id: 'dns-postur', icon: '📮', name: 'Postur DNS', desc: 'SPF, DMARC, DKIM' },
    ]));
  }

  function ekspor() {
    if (!hasil) return;
    const baris = hasil.map((r) => [r.nama, r.ip.join(' '), r.cname.join(' '), r.wildcard ? 'wildcard' : 'unik']);
    unduh(csvSederhana(['subdomain', 'ip', 'cname', 'catatan'], baris), 'subdomain-' + domainTerakhir + '.csv', 'text/csv');
    unduh(laporanMarkdown('Subdomain: ' + domainTerakhir, [
      { judul: 'Ringkasan', baris: ['Ketemu: ' + hasil.length, 'Wildcard: ' + (wildcard ? 'aktif' : 'tidak')] },
      { judul: 'Hasil', tabel: [['subdomain', 'ip', 'cname'], ...baris.map((b) => b.slice(0, 3))] },
    ]), 'subdomain-' + domainTerakhir + '.md', 'text/markdown');
    status.textContent = 'CSV + MD diunduh.';
  }

  inDomain.addEventListener('keydown', (e) => { if (e.key === 'Enter') mulai(); });
  root.appendChild(T.row(btnJalan, btnStop, btnExport));
  root.appendChild(status);
  root.appendChild(T.field('Domain', inDomain, 'Contoh: adipmusic.my.id. Hanya DNS publik, tanpa port scan.'));
  root.appendChild(T.field('Kata tambahan', inTambahan, 'Kosakata khusus target, mis. nama produk atau kode proyek.'));
  root.appendChild(cekWildcard);
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Semua query lewat DNS-over-HTTPS publik (dns.google, cadangan cloudflare-dns.com). Nol koneksi ke host yang ditemukan, nol port scan.</p>'));

  T.onLeave(() => {
    if (jalan) jalan.abort();
    inDomain.value = '';
  });
}
