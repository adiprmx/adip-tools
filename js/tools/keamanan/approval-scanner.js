import { h as T } from '../../core.js';
import { csvSederhana, unduh } from '../../osint-net.js';

export const meta = {
  id: 'approval-scanner',
  name: 'Approval Scanner',
  cat: 'keamanan',
  icon: '🪙',
  desc: 'Cek approve ERC-20 yang masih aktif: siapa spender-nya dan apakah tak terbatas.',
  keywords: 'crypto,defi,approve,allowance,erc20,wallet,drainer,unlimited,ethereum,osint',
  since: '6.23.0',
  online: true,
};

/* Metode: eth_call allowance(owner,spender) ke RPC publik. Selector
   0xdd62ed3e. Nilai allowance dibandingkan dengan 2^256-1 = "tak terbatas".
   Ini pembacaan on-chain murni, nol tanda tangan, nol transaksi. */

const RPC = [
  'https://ethereum-rpc.publicnode.com',
  'https://cloudflare-eth.com',
];

const SPENDER = [
  { nama: 'Permit2 (Uniswap/Universal)', alamat: '0x000000000022D473030F116dDEE9F6B43aC78BA3' },
  { nama: 'Uniswap V2 Router02', alamat: '0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D' },
  { nama: 'Uniswap V3 SwapRouter', alamat: '0xE592427A0AEce92De3Edee1F18E0157C05861564' },
  { nama: '1inch v5 Router', alamat: '0x1111111254EEB25477B68fb85Ed929f73A960582' },
];

const TOKEN = [
  { nama: 'USDC', alamat: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', desimal: 6 },
  { nama: 'USDT', alamat: '0xdAC17F958D2ee523a2206206994597C13D831ec7', desimal: 6 },
  { nama: 'WETH', alamat: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', desimal: 18 },
  { nama: 'DAI', alamat: '0x6B175474E89094C44Da98b954EedeAC495271d0F', desimal: 18 },
];

const MAX_UINT = (1n << 256n) - 1n;

function bacaAlamat(s) {
  const m = /^0x[0-9a-fA-F]{40}$/.exec(String(s).trim());
  return m ? m[0].toLowerCase() : null;
}

function pad(alamat) {
  return alamat.toLowerCase().replace(/^0x/, '').padStart(64, '0');
}

async function rpc(panggilan, id) {
  let pesan = '';
  for (const url of RPC) {
    try {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 12000);
      const r = await fetch(url, {
        method: 'POST',
        signal: c.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id, method: 'eth_call', params: [panggilan, 'latest'] }),
      });
      clearTimeout(t);
      const j = await r.json();
      if (j && !j.error && typeof j.result === 'string') return { ok: true, hasil: j.result, rpc: url };
      pesan = (j && j.error && j.error.message) || 'balasan tanpa result';
    } catch (e) {
      pesan = (e && e.message) || 'jaringan gagal';
    }
  }
  return { ok: false, pesan };
}

function heksKeBigInt(hex) {
  try { return BigInt(hex); } catch (e) { return 0n; }
}

function dariUnit(nilai, desimal) {
  const per = 10n ** BigInt(desimal);
  const bulat = nilai / per;
  const sisa = nilai % per;
  if (bulat > 1_000_000_000n) return '≈ ' + Number(bulat).toLocaleString('id-ID') + ' (raksasa)';
  const pecahan = Number(sisa) / Number(per);
  return (Number(bulat) + pecahan).toLocaleString('id-ID', { maximumFractionDigits: 4 });
}

export function render(root) {
  const inWallet = T.input('text', '0x alamat wallet yang mau diperiksa');
  const taToken = T.ta(3, 'token tambahan, satu alamat per baris (opsional)');
  const taSpender = T.ta(3, 'spender tambahan, satu alamat per baris (opsional)');
  const status = T.el('<div class="hint" style="margin:6px 0 0;white-space:pre-line" aria-live="polite"></div>');
  const box = T.out();
  const btn = T.btn('Pindai approve', jalan, true);
  const btnExport = T.btn('Ekspor', () => ekspor(), false, true);
  let hasil = null;

  function daftarToken() {
    const tambah = taToken.value.split(/\s+/).map(bacaAlamat).filter(Boolean).map((a) => ({ nama: a.slice(0, 10), alamat: a, desimal: 18 }));
    return [...TOKEN, ...tambah];
  }
  function daftarSpender() {
    const tambah = taSpender.value.split(/\s+/).map(bacaAlamat).filter(Boolean).map((a) => ({ nama: a.slice(0, 10), alamat: a }));
    return [...SPENDER, ...tambah];
  }

  async function jalan() {
    const wallet = bacaAlamat(inWallet.value);
    if (!wallet) { T.notice(box, T.esc('Alamat wallet harus 0x + 40 karakter hex.'), 'error'); return; }
    const token = daftarToken();
    const spender = daftarSpender();
    btn.disabled = true;
    btnExport.disabled = true;
    T.hide(box);
    hasil = [];
    let id = 1;
    let rpcTerpakai = '';
    try {
      for (let i = 0; i < token.length; i++) {
        const tk = token[i];
        status.textContent = 'Token ' + (i + 1) + '/' + token.length + ': ' + tk.nama;
        for (const sp of spender) {
          const data = '0xdd62ed3e' + pad(wallet) + pad(sp.alamat);
          const r = await rpc({ to: tk.alamat, data }, id++);
          if (!r.ok) {
            hasil.push({ token: tk.nama, spender: sp.nama, nilai: null, error: r.pesan });
            continue;
          }
          rpcTerpakai = r.rpc;
          const v = heksKeBigInt(r.hasil);
          hasil.push({
            token: tk.nama,
            alamatToken: tk.alamat,
            spender: sp.nama,
            alamatSpender: sp.alamat,
            nilaiMentah: v.toString(),
            takTerbatas: v === MAX_UINT,
            nilai: v === 0n ? '0' : dariUnit(v, tk.desimal),
          });
        }
      }
      const aktif = hasil.filter((r) => r.nilaiMentah && r.nilaiMentah !== '0');
      const tanpa = hasil.filter((r) => r.nilaiMentah && r.nilaiMentah === '0').length;
      const galat = hasil.filter((r) => r.error).length;
      const bahaya = aktif.filter((r) => r.takTerbatas);

      T.show(box, '');
      box.appendChild(T.calcResult({
        big: aktif.length + ' aktif',
        label: 'Approve yang masih terbuka untuk wallet ini',
        rows: [
          ['Tak terbatas (unlimited)', String(bahaya.length)],
          ['Nol (sudah aman)', String(tanpa)],
          ['Gagal dibaca', String(galat)],
          ['Kombinasi diperiksa', String(hasil.length)],
        ],
        explain: bahaya.length
          ? 'Ada ' + bahaya.length + ' approve unlimited. Spender itu bisa menarik seluruh saldo token tersebut kapan pun tanpa tanda tangan baru dari kamu.'
          : 'Tidak ada approve unlimited di daftar ini. Approve terbatas tetap bisa dipakai, tapi risikonya sebatas nilai yang kamu izinkan.',
        note: 'Diperiksa hanya pasangan token × spender yang ada di daftar (preset + yang kamu tempel). Approve ke spender lain tidak akan terdeteksi — tambahkan alamatnya sendiri kalau tahu.',
      }));

      const tabel = T.el('<div style="margin-top:12px"></div>');
      tabel.innerHTML = aktif.length
        ? aktif.sort((a, b) => (b.takTerbatas ? 1 : 0) - (a.takTerbatas ? 1 : 0)).map((r) => {
          const warna = r.takTerbatas ? 'var(--err)' : 'var(--warn)';
          return '<div style="padding:7px 0;border-bottom:1px solid var(--line)">'
            + '<div style="display:flex;justify-content:space-between;gap:8px;font-size:13px">'
            + '<b>' + T.esc(r.token) + ' → ' + T.esc(r.spender) + '</b>'
            + '<b style="color:' + warna + ';flex:none">' + T.esc(r.takTerbatas ? 'UNLIMITED' : r.nilai) + '</b></div>'
            + '<div class="hint" style="word-break:break-all">' + T.esc(r.alamatSpender) + '</div></div>';
        }).join('')
        : '<p class="hint">Tidak ada approve aktif untuk kombinasi yang diperiksa.</p>';
      box.appendChild(tabel);
      status.textContent = 'Selesai lewat ' + (rpcTerpakai || 'RPC') + '. Pembacaan on-chain, nol transaksi.';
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
    const baris = hasil.map((r) => [r.token, r.spender, r.alamatSpender, r.nilaiMentah || '0', r.takTerbatas ? 'unlimited' : (r.nilai || ''), r.error || '']);
    unduh(csvSederhana(['token', 'spender', 'alamat_spender', 'allowance_mentah', 'nilai', 'error'], baris), 'approvals.csv', 'text/csv');
    status.textContent = 'CSV diunduh.';
  }

  root.appendChild(T.row(btn, btnExport));
  root.appendChild(status);
  root.appendChild(T.field('Wallet', inWallet, 'Hanya alamat publik. Tool ini tidak pernah meminta seed atau private key.'));
  root.appendChild(T.field('Token tambahan', taToken, 'Alamat kontrak ERC-20, mis. token proyek yang kamu pegang.'));
  root.appendChild(T.field('Spender tambahan', taSpender, 'Alamat kontrak yang kamu curigai.'));
  root.appendChild(box);
  root.appendChild(T.el('<p class="hint" style="margin-top:14px;line-height:1.6">Pembacaan allowance murni lewat eth_call ke RPC publik (publicnode/cloudflare). Nol tanda tangan, nol biaya gas, nol data dikirim ke server tool ini. Untuk mencabut approve, pakai revoke.cash atau etherscan dan periksa sendiri transaksinya.</p>'));
}
