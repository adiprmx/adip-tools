import { h as T } from '../../core.js';
import { dnsQuery, laporanMarkdown, unduh } from '../../osint-net.js';

export const meta = {
  id: 'dns-postur',
  name: 'Postur DNS & Email',
  cat: 'osint',
  icon: '📮',
  desc: 'Bedah SPF, DMARC, DKIM, MX, CAA, MTA-STS: bisa dipalsukan atau tidak domain itu.',
  keywords: 'dns,spf,dmarc,dkim,mx,caa,mta-sts,email,spoofing,osint,postur',
  since: '6.23.0',
  online: true,
};

const SELEKTOR_DKIM = ['default', 'google', 'selector1', 'selector2', 'k1', 's1', 's2', 'mail', 'dkim', 'mandrill', 'sendgrid'];
const MAX_LOOKUP_SPF = 10;

const txt = (jawaban) => (jawaban || [])
  .map((a) => String(a.data || '').replace(/^"|"$/g, '').replace(/"\s*"/g, ''))
  .filter(Boolean);

function nilaiSpf(rec) {
  const mech = String(rec).split(/\s+/).slice(1);
  const include = mech.filter((m) => /^include:/i.test(m)).map((m) => m.slice(8));
  const ip = mech.filter((m) => /^ip[46]:/i.test(m));
  const redirect = mech.find((m) => /^redirect=/i.test(m));
  const all = mech.find((m) => /^[~+-]?all$/i.test(m));
  const lookupMekanisme = mech.filter((m) => /^(include|a|mx|ptr|exists|redirect)/i.test(m)).length;
  return {
    include, ip, redirect, all: all || null, lookupMekanisme,
    keras: all === '-all', lunak: all === '~all', netral: all === '?all' || all === '+all',
  };
}

function nilaiDmarc(rec) {
  const peta = {};
  String(rec).split(';').forEach((bagian) => {
    const [k, v] = bagian.split('=').map((x) => (x || '').trim());
    if (k) peta[k.toLowerCase()] = v || '';
  });
  return peta;
}

export function render(root) {
  const inDomain = T.input('text', 'contoh.com');
  const status = T.el('<div class="hint" style="margin:6px 0 0" aria-live="polite"></div>');
  const box = T.out();
  const btnJalan = T.btn('Periksa postur', () => mulai(), true);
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
    try {
      status.textContent = 'Mengambil MX…';
      const mx = await dnsQuery(d, 'MX');
      status.textContent = 'Mengambil TXT akar…';
      const akarTxt = txt((await dnsQuery(d, 'TXT')).jawaban);
      status.textContent = 'Mengambil DMARC…';
      const dmarcTxt = txt((await dnsQuery('_dmarc.' + d, 'TXT')).jawaban);
      status.textContent = 'Mengambil CAA…';
      const caa = await dnsQuery(d, 'CAA');
      status.textContent = 'Mengambil NS…';
      const ns = await dnsQuery(d, 'NS');

      const spf = akarTxt.find((t) => /^v=spf1/i.test(t)) || null;
      const dmarc = dmarcTxt.find((t) => /^v=DMARC1/i.test(t)) || null;
      const bimi = akarTxt.find((t) => /^v=BIMI1/i.test(t)) || null;
      const mta = (txt((await dnsQuery('_mta-sts.' + d, 'TXT')).jawaban)).find((t) => /^v=STSv1/i.test(t)) || null;
      const tlsrpt = (txt((await dnsQuery('_smtp._tls.' + d, 'TXT')).jawaban)).find((t) => /^v=TLSRPTv1/i.test(t)) || null;

      status.textContent = 'Mengambil DKIM…';
      const dkim = [];
      for (const sel of SELEKTOR_DKIM) {
        const rec = txt((await dnsQuery(sel + '._domainkey.' + d, 'TXT')).jawaban).find((t) => /v=DKIM1/i.test(t));
        if (rec) dkim.push({ selektor: sel, panjang: rec.length });
      }

      const s = spf ? nilaiSpf(spf) : null;
      const dm = dmarc ? nilaiDmarc(dmarc) : null;
      const catatan = [];
      let skor = 0;
      let maks = 0;

      maks += 1; if (spf) skor += 1; else catatan.push('Tidak ada SPF: siapa pun bisa mengaku mengirim email atas nama domain ini.');
      maks += 1; if (spf && s.keras) skor += 1; else if (spf) catatan.push('SPF diakhiri "' + (s.all || '?all') + '" — sebaiknya "-all" supaya penolakan tegas.');
      maks += 1; if (dmarc) skor += 1; else catatan.push('Tidak ada DMARC: tidak ada instruksi ke penerima saat email palsu datang.');
      maks += 1;
      if (dm && /^reject$/i.test(dm.p)) skor += 1;
      else if (dm && /^quarantine$/i.test(dm.p)) catatan.push('DMARC p=quarantine, belum reject — sebagian email palsu masih masuk folder spam.');
      else if (dm) catatan.push('DMARC p=none: cuma memantau, tidak menolak.');
      maks += 1; if (dkim.length) skor += 1; else catatan.push('Tidak ada selektor DKIM umum yang menjawab — verifikasi tanda tangan bisa gagal.');
      maks += 1; if (mx.ok && !mx.kosong) skor += 1; else catatan.push('Tidak ada MX: domain ini tidak menerima email.');
      if (s && s.lookupMekanisme > MAX_LOOKUP_SPF) catatan.push('SPF punya ' + s.lookupMekanisme + ' mekanisme pencarian DNS; batas praktis 10, lebih dari itu SPF bisa gagal permanen.');
      maks += 1; if (mta) skor += 1; else catatan.push('Tidak ada MTA-STS: jalur email tidak diwajibkan HTTPS.');
      maks += 1; if (tlsrpt) skor += 1; else catatan.push('Tidak ada TLS-RPT: laporan kegagalan TLS tidak terkumpul.');

      data = {
        domain: d, waktu: new Date().toISOString(), skor, maks, catatan,
        spf, dmarc, dkim, bimi, mta, tlsrpt,
        mx: mx.ok ? (mx.jawaban || []).map((a) => String(a.data || '')) : [],
        caa: caa.ok ? (caa.jawaban || []).filter((a) => a.type === 257 || String(a.data || '').length > 3).map((a) => String(a.data || '')) : [],
        ns: ns.ok ? (ns.jawaban || []).map((a) => String(a.data || '')) : [],
        spfRinci: s,
      };

      T.show(box, '');
      box.appendChild(T.calcResult({
        big: skor + '/' + maks,
        label: 'Skor postur email & DNS ' + d,
        rows: [
          ['SPF', spf ? (s.keras ? 'ada, -all (tegas)' : 'ada, ' + (s.all || 'tanpa all')) : 'tidak ada'],
          ['DMARC', dm ? 'ada, p=' + (dm.p || '?') + (dm.pct ? ' pct=' + dm.pct : '') : 'tidak ada'],
          ['DKIM selektor', dkim.length ? dkim.map((k) => k.selektor).join(', ') : 'tidak ditemukan'],
          ['MX', (data.mx || []).slice(0, 3).join(' · ') || 'tidak ada'],
          ['MTA-STS', mta ? 'ada' : 'tidak ada'],
          ['TLS-RPT', tlsrpt ? 'ada' : 'tidak ada'],
          ['BIMI', bimi ? 'ada' : 'tidak ada'],
          ['CAA', (data.caa || []).length ? 'ada' : 'tidak ada'],
        ],
        explain: spf ? 'SPF menyebut ' + (s.include.length ? s.include.length + ' include' : 'tanpa include') + ' dan ' + (s.ip.length) + ' rentang IP langsung.' : 'Tanpa SPF, penerima tidak punya daftar resmi server pengirim.',
        note: 'Skor ini menilai kelengkapan mekanisme anti-pemalsuan, bukan kualitas layanan email. DKIM hanya dicoba pada selektor umum; selektor kustom tidak bisa ditebak dan itu bukan berarti tidak ada.',
      }));

      if (catatan.length) {
        const wrap = T.el('<div style="margin-top:12px"></div>');
        wrap.innerHTML = '<div style="font-weight:700;font-size:13.5px;margin-bottom:6px">Yang perlu dibenahi</div>'
          + catatan.map((c) => '<div style="padding:6px 0;border-bottom:1px solid var(--line);font-size:12.5px;line-height:1.55">' + T.esc(c) + '</div>').join('');
        box.appendChild(wrap);
      }

      const mentah = T.el('<details style="margin-top:12px"><summary style="cursor:pointer;font-size:13px;font-weight:650">Catatan mentah</summary>'
        + [['SPF', spf], ['DMARC', dmarc], ['BIMI', bimi], ['MTA-STS', mta], ['TLS-RPT', tlsrpt], ['NS', (data.ns || []).join(', ')]]
          .map(([k, v]) => '<div style="padding:5px 0;border-bottom:1px solid var(--line);font-size:12px;word-break:break-all"><b>' + k + '</b>: ' + T.esc(v || 'tidak ada') + '</div>').join('')
        + '</details>');
      box.appendChild(mentah);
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
    const baris = [['skor', data.skor + '/' + data.maks], ['spf', data.spf || '-'], ['dmarc', data.dmarc || '-'],
      ['dkim', data.dkim.map((k) => k.selektor).join(', ') || '-'], ['mx', data.mx.join(' | ') || '-'],
      ['caa', data.caa.join(' | ') || '-'], ['ns', data.ns.join(' | ') || '-']];
    unduh(JSON.stringify(data, null, 2), 'postur-' + data.domain + '.json', 'application/json');
    unduh(laporanMarkdown('Postur DNS & email: ' + data.domain, [
      { judul: 'Ringkasan', tabel: [['Hal', 'Nilai'], ...baris] },
      { judul: 'Temuan', baris: data.catatan.length ? data.catatan : ['Tidak ada temuan.'] },
    ]), 'postur-' + data.domain + '.md', 'text/markdown');
    status.textContent = 'JSON + MD diunduh.';
  }

  inDomain.addEventListener('keydown', (e) => { if (e.key === 'Enter') mulai(); });
  root.appendChild(T.row(btnJalan, btnExport));
  root.appendChild(status);
  root.appendChild(T.field('Domain', inDomain, 'Contoh: adipmusic.my.id. Semua query lewat DNS-over-HTTPS publik.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Nol data karangan: kalau sebuah catatan tidak ada, tool bilang tidak ada. Skor dihitung dari mekanisme yang benar-benar terjawab DNS, bukan dari asumsi.</p>'));
}
