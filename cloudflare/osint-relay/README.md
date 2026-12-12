# Relay OSINT (Cloudflare Worker)

Perantara milik sendiri supaya browser bisa membaca situs yang menolak CORS —
tanpa menumpang API pihak ketiga.

## Kenapa ada

Browser memblokir pembacaan respons lintas-origin kecuali situsnya membuka
`Access-Control-Allow-Origin`. Worker ini menjawab dengan CORS terbuka, tapi
hanya untuk host yang ada di daftar izin `src/index.js` — jadi bukan open proxy.

Pengamanan yang sudah dipasang:

- hanya metode GET;
- hanya `https:`;
- tujuan wajib ada di `HOST_IZIN` (disalin dari `js/osint-situs.js`);
- redirect diikuti manual, tiap lompatan diperiksa host-nya (maks 3);
- respons dipotong di 200 KB, batas waktu 8 detik;
- cookie/authorization dari klien tidak pernah diteruskan;
- `Cache-Control: no-store`.

## Deploy

```bash
cd cloudflare/osint-relay
npx wrangler deploy
```

Salin URL hasil deploy (mis. `https://osint-relay.<akun>.workers.dev`), lalu
tempel di tool **Jejak Akun** → kolom "Relay sendiri". URL disimpan di
perangkat pengguna saja, tidak masuk repo.

## Menambah situs

1. Tambah entri di `js/osint-situs.js` (dan verifikasi dengan
   `node scripts/cek-situs-osint.mjs`).
2. Tambah host-nya di `HOST_IZIN` pada `src/index.js`.
3. `wrangler deploy` ulang.

Tanpa langkah 2, situs baru akan tampil "perlu relay" walau relay aktif.

## Biaya

Worker plan gratis sudah cukup untuk pemakaian pribadi: 100.000 permintaan
per hari. Tidak ada database, tidak ada state.
