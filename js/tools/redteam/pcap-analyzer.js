import { h as T } from '../../core.js';
import { unduh } from '../../osint-net.js';

export const meta = {
  id: 'pcap-analyzer',
  name: 'PCAP Analyzer',
  cat: 'redteam',
  icon: '📡',
  desc: 'Baca tangkapan jaringan di HP: DNS, SNI TLS, host HTTP, dan pasangan IP.',
  keywords: 'pcap,wireshark,jaringan,dns,sni,tls,http,trafik,forensik,redteam',
  since: '6.23.0',
};

/* Parser pcap klasik (magic d4c3b2a1 / a1b2c3d4) + pcapng (0a0d0d0a) dasar.
   Yang diambil hanya yang berguna untuk recon: nama DNS, SNI, Host HTTP,
   dan pasangan IP:port. Semua dihitung lokal. */

const MAGIC_PCAP = [0xd4c3b2a1, 0xa1b2c3d4, 0x4d3cb2a1, 0xa1b23c4d];
const MAGIC_PCAPNG = 0x0a0d0d0a;

function bacaIp(buf, off, versi) {
  try {
    if (versi === 4) {
      const ihl = (buf[off] & 0x0f) * 4;
      const prot = buf[off + 9];
      const src = [buf[off + 12], buf[off + 13], buf[off + 14], buf[off + 15]].join('.');
      const dst = [buf[off + 16], buf[off + 17], buf[off + 18], buf[off + 19]].join('.');
      return { src, dst, prot, payload: off + ihl, total: ((buf[off + 2] << 8) | buf[off + 3]) };
    }
    const prot = buf[off + 6];
    const hex = (a) => Array.from(buf.slice(a, a + 16)).map((b) => b.toString(16).padStart(2, '0')).join('');
    return {
      src: hex(off + 8).replace(/(.{4})/g, '$1:').replace(/:$/, ''),
      dst: hex(off + 24).replace(/(.{4})/g, '$1:').replace(/:$/, ''),
      prot, payload: off + 40, total: 0,
    };
  } catch (e) { return null; }
}

function dnsNama(buf, off) {
  const labels = [];
  let p = off;
  let lompat = 0;
  while (p < buf.length && lompat < 30) {
    const len = buf[p];
    if (len === 0) break;
    if ((len & 0xc0) === 0xc0) { p = ((len & 0x3f) << 8) | buf[p + 1]; lompat++; continue; }
    labels.push(String.fromCharCode.apply(null, buf.slice(p + 1, p + 1 + len)));
    p += len + 1;
  }
  return labels.join('.');
}

function sniDari(teks) {
  /* ClientHello ada di payload terenkripsi? Tidak — SNI dikirim terbuka.
     Dicari pola panjang+nama host di dalam byte TLS. */
  const m = /([a-z0-9-]+\.)+[a-z]{2,}/gi.exec(teks);
  return m ? m[0] : null;
}

export function render(root) {
  const inFile = T.input('file', '');
  const status = T.el('<div class="hint" style="margin:6px 0 0"></div>');
  const box = T.out();
  const btn = T.btn('Bedah tangkapan', jalan, true);
  let hasil = null;

  async function jalan() {
    const f = inFile.files && inFile.files[0];
    if (!f) { T.notice(box, T.esc('Pilih berkas .pcap / .pcapng.'), 'info'); return; }
    if (f.size > 60 * 1024 * 1024) { T.notice(box, T.esc('Batas 60 MB supaya HP tidak kehabisan memori.'), 'error'); return; }
    btn.disabled = true;
    status.textContent = 'Membaca berkas…';
    try {
      const buf = new Uint8Array(await f.arrayBuffer());
      const dv = new DataView(buf.buffer);
      const magic = dv.getUint32(0, false);
      const isNg = magic === MAGIC_PCAPNG;
      if (!isNg && !MAGIC_PCAP.includes(magic)) {
        T.notice(box, T.esc('Bukan pcap/pcapng: magic ' + magic.toString(16) + ' tidak dikenal.'), 'error');
        status.textContent = '';
        return;
      }

      const dns = new Set();
      const sni = new Set();
      const httpHost = new Set();
      const pasangan = new Set();
      const protokol = { 6: 'TCP', 17: 'UDP', 1: 'ICMP' };
      const hitung = { paket: 0, tcp: 0, udp: 0 };

      /* pcap klasik: header 24 byte (atau 16 untuk versi nano/varian), rekaman 16 byte */
      let p = isNg ? 0 : 24;
      while (p + 16 < buf.length) {
        let capLen;
        let dataOff;
        if (isNg) {
          /* pcapng: block type(4) length(4) ... ambil Enhanced Packet Block (0x06) */
          const tipe = dv.getUint32(p, true);
          const blokLen = dv.getUint32(p + 4, true);
          if (blokLen < 12 || p + blokLen > buf.length) break;
          if (tipe === 6) { dataOff = p + 28; capLen = dv.getUint32(p + 20, true); }
          else { p += blokLen; continue; }
          p += blokLen;
        } else {
          capLen = dv.getUint32(p + 8, true);
          dataOff = p + 16;
          p += 16 + capLen;
        }
        if (capLen <= 0 || dataOff + 14 > buf.length) break;
        hitung.paket++;

        /* Ethernet -> IP (lewati VLAN kalau ada) */
        let ipOff = dataOff + 14;
        const et = (buf[dataOff + 12] << 8) | buf[dataOff + 13];
        if (et === 0x8100) ipOff += 4;
        if (ipOff + 20 > buf.length) continue;
        const versi = buf[ipOff] >> 4;
        if (versi !== 4 && versi !== 6) continue;
        const ip = bacaIp(buf, ipOff, versi);
        if (!ip) continue;
        if (ip.prot === 6) hitung.tcp++;
        if (ip.prot === 17) hitung.udp++;

        const namaProt = protokol[ip.prot] || String(ip.prot);
        pasangan.add(ip.src + ' → ' + ip.dst + ' (' + namaProt + ')');

        /* UDP port 53 -> DNS */
        if (ip.prot === 17) {
          const u = ip.payload;
          if (u + 8 > buf.length) continue;
          const sport = (buf[u] << 8) | buf[u + 1];
          const dport = (buf[u + 2] << 8) | buf[u + 3];
          if (sport === 53 || dport === 53) {
            const q = u + 8 + 12;
            if (q < buf.length) {
              const n = dnsNama(buf, q);
              if (n && n.includes('.')) dns.add(n);
            }
          }
        }

        /* TCP port 443 -> cari SNI di payload */
        if (ip.prot === 6) {
          const t = ip.payload;
          if (t + 20 > buf.length) continue;
          const dport = (buf[t + 2] << 8) | buf[t + 3];
          const dataOffTcp = t + ((buf[t + 12] >> 4) * 4);
          if (dataOffTcp >= buf.length) continue;
          const isi = new TextDecoder('latin1').decode(buf.slice(dataOffTcp, Math.min(dataOffTcp + 1200, buf.length)));
          if (dport === 443) {
            const s = sniDari(isi);
            if (s) sni.add(s);
          }
          if (dport === 80 || dport === 8080) {
            const m = /Host:\s*([A-Za-z0-9._-]+)/i.exec(isi);
            if (m) httpHost.add(m[1]);
          }
        }
      }

      hasil = { berkas: f.name, format: isNg ? 'pcapng' : 'pcap', hitung, dns: [...dns], sni: [...sni], httpHost: [...httpHost], pasangan: [...pasangan].slice(0, 200) };

      T.show(box, '');
      box.appendChild(T.calcResult({
        big: String(hitung.paket) + ' paket',
        label: 'Dibaca dari ' + f.name + ' (' + hasil.format + ')',
        rows: [
          ['TCP', String(hitung.tcp)],
          ['UDP', String(hitung.udp)],
          ['Nama DNS', String(dns.size)],
          ['SNI TLS', String(sni.size)],
          ['Host HTTP', String(httpHost.size)],
        ],
        explain: 'Yang diambil hanya metadata: nama domain yang di-query, host TLS/HTTP, dan pasangan IP. Isi paket tidak didekripsi.',
        note: 'Tanpa kunci TLS, isi HTTPS tetap tertutup — tapi domain tujuannya terbaca dari SNI. Itu sudah cukup untuk memetakan apa yang dipanggil aplikasi.',
      }));

      const bagian = [];
      const buat = (judul, isi) => {
        if (!isi.length) return;
        bagian.push(judul);
        const d = T.el('<div style="margin:6px 0 10px"></div>');
        d.innerHTML = isi.slice(0, 60).map((x) => '<div class="hint" style="padding:3px 0;border-bottom:1px solid var(--line);word-break:break-all">' + T.esc(x) + '</div>').join('');
        box.appendChild(d);
      };
      buat('DNS (' + dns.size + ')', [...dns]);
      buat('SNI TLS (' + sni.size + ')', [...sni]);
      buat('Host HTTP (' + httpHost.size + ')', [...httpHost]);
      buat('Pasangan IP (200 pertama)', hasil.pasangan);

      box.appendChild(T.row(T.btn('Unduh JSON', () => unduh(JSON.stringify(hasil, null, 2), 'pcap-' + f.name + '.json', 'application/json'))));
      status.textContent = 'Selesai: ' + hitung.paket + ' paket, ' + (dns.size + sni.size + httpHost.size) + ' nama unik.';
    } catch (e) {
      T.notice(box, T.esc('Gagal: ' + ((e && e.message) || 'tidak diketahui')), 'error');
      status.textContent = '';
    } finally {
      btn.disabled = false;
    }
  }

  root.appendChild(T.row(btn));
  root.appendChild(status);
  root.appendChild(T.field('Berkas tangkapan', inFile, 'Hasil tcpdump / Wireshark / PCAPdroid. Dibaca lokal, nol unggahan.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Pcap klasik dan pcapng (Enhanced Packet Block). VLAN dilewati. Yang dianalisis: DNS (port 53), SNI di port 443, Host di port 80/8080.</p>'));
  void hasil;
}
