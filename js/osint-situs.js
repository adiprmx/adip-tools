/* ============================================================
   osint-situs.js — dataset situs untuk tool jejak-akun.

   BUKAN tool (tidak masuk manifest). Berisi aturan deteksi per situs
   plus CATATAN VERIFIKASI: kapan diuji, dengan nama pengguna apa, dan
   apa hasilnya. Aturan yang belum terverifikasi TIDAK ditulis sebagai
   "ada/tidak ada" — mode `manual` dipakai supaya tool tidak berbohong.

   Cara baca satu entri:
     mode: 'status'  → ada bila status HTTP cocok `kodeAda`
     mode: 'json'    → ada bila `uji(data)` bernilai true
     mode: 'manual'  → tidak bisa dipastikan dari browser; tampilkan tautan
     relay: true     → situs menolak CORS, jadi butuh relay milik sendiri
     terverifikasi: 'YYYY-MM-DD' → tanggal uji terakhir (dua seed: ada & tidak ada)

   Aturan main saat menambah entri: jalankan scripts/cek-situs-osint.js.
   Kalau hasilnya SAMA (status seed ada == status seed tidak ada), entri
   itu TIDAK layak mode status — turunkan ke json/manual atau buang.
   ============================================================ */

export const VERIFIKASI_TERAKHIR = '2026-12-12';

export const SITUS = [
  {
    id: 'github', nama: 'GitHub', ikon: '🐙',
    url: (u) => 'https://api.github.com/users/' + encodeURIComponent(u),
    profil: (u) => 'https://github.com/' + encodeURIComponent(u),
    mode: 'status', kodeAda: [200], relay: false,
    seed: 'torvalds', terverifikasi: '2026-12-12',
  },
  {
    id: 'devto', nama: 'DEV Community', ikon: '👩‍💻',
    url: (u) => 'https://dev.to/api/users/by_username?url=' + encodeURIComponent(u),
    profil: (u) => 'https://dev.to/' + encodeURIComponent(u),
    mode: 'status', kodeAda: [200], relay: false,
    seed: 'ben', terverifikasi: '2026-12-12',
  },
  {
    id: 'chesscom', nama: 'Chess.com', ikon: '♟️',
    url: (u) => 'https://api.chess.com/pub/player/' + encodeURIComponent(u),
    profil: (u) => 'https://www.chess.com/member/' + encodeURIComponent(u),
    mode: 'status', kodeAda: [200], relay: false,
    seed: 'hikaru', terverifikasi: '2026-12-12',
  },
  {
    id: 'hn', nama: 'Hacker News', ikon: '🟠',
    url: (u) => 'https://hacker-news.firebaseio.com/v0/user/' + encodeURIComponent(u) + '.json',
    profil: (u) => 'https://news.ycombinator.com/user?id=' + encodeURIComponent(u),
    mode: 'json', uji: (data) => data !== null && typeof data === 'object', relay: false,
    seed: 'pg', terverifikasi: '2026-12-12',
  },
  {
    id: 'gitlab', nama: 'GitLab', ikon: '🦊',
    url: (u) => 'https://gitlab.com/api/v4/users?username=' + encodeURIComponent(u),
    profil: (u) => 'https://gitlab.com/' + encodeURIComponent(u),
    mode: 'json', uji: (data) => Array.isArray(data) && data.length > 0, relay: false,
    seed: 'gitlab', terverifikasi: '2026-12-12',
  },
  {
    id: 'bluesky', nama: 'Bluesky', ikon: '🦋',
    url: (u) => 'https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=' + encodeURIComponent(u.includes('.') ? u : u + '.bsky.social'),
    profil: (u) => 'https://bsky.app/profile/' + encodeURIComponent(u.includes('.') ? u : u + '.bsky.social'),
    mode: 'json', uji: (data) => Boolean(data && data.did), relay: false,
    seed: 'jay.bsky.social', terverifikasi: '2026-12-12',
  },
  {
    id: 'codeberg', nama: 'Codeberg', ikon: '🏔️',
    url: (u) => 'https://codeberg.org/api/v1/users/' + encodeURIComponent(u),
    profil: (u) => 'https://codeberg.org/' + encodeURIComponent(u),
    mode: 'status', kodeAda: [200], relay: false,
    seed: 'forgejo', terverifikasi: '2026-12-12',
  },
  {
    id: 'dockerhub', nama: 'Docker Hub', ikon: '🐳',
    url: (u) => 'https://hub.docker.com/v2/users/' + encodeURIComponent(u) + '/',
    profil: (u) => 'https://hub.docker.com/u/' + encodeURIComponent(u),
    mode: 'status', kodeAda: [200], relay: true,
    seed: 'docker', terverifikasi: '2026-12-12',
  },
  {
    id: 'huggingface', nama: 'Hugging Face', ikon: '🤗',
    url: (u) => 'https://huggingface.co/api/users/' + encodeURIComponent(u) + '/overview',
    profil: (u) => 'https://huggingface.co/' + encodeURIComponent(u),
    mode: 'status', kodeAda: [200], relay: false,
    seed: 'julien-c', terverifikasi: '2026-12-12',
  },
  {
    id: 'youtube', nama: 'YouTube', ikon: '▶️',
    url: (u) => 'https://www.youtube.com/@' + encodeURIComponent(u),
    profil: (u) => 'https://www.youtube.com/@' + encodeURIComponent(u),
    mode: 'status', kodeAda: [200], relay: true,
    seed: 'MrBeast', terverifikasi: '2026-12-12',
  },
  {
    id: 'replit', nama: 'Replit', ikon: '🧪',
    url: (u) => 'https://replit.com/@' + encodeURIComponent(u),
    profil: (u) => 'https://replit.com/@' + encodeURIComponent(u),
    mode: 'status', kodeAda: [200], relay: true,
    seed: 'amjad', terverifikasi: '2026-12-12',
  },
  {
    id: 'soundcloud', nama: 'SoundCloud', ikon: '🎵',
    url: (u) => 'https://soundcloud.com/oembed?format=json&url=' + encodeURIComponent('https://soundcloud.com/' + u),
    profil: (u) => 'https://soundcloud.com/' + encodeURIComponent(u),
    mode: 'status', kodeAda: [200], relay: false,
    seed: 'adele', terverifikasi: '2026-12-12',
  },
  {
    id: 'medium', nama: 'Medium', ikon: '✍️',
    url: (u) => 'https://medium.com/feed/@' + encodeURIComponent(u),
    profil: (u) => 'https://medium.com/@' + encodeURIComponent(u),
    mode: 'status', kodeAda: [200], relay: true,
    seed: 'medium', terverifikasi: '2026-12-12',
  },
  {
    id: 'telegram', nama: 'Telegram', ikon: '✈️',
    url: (u) => 'https://t.me/' + encodeURIComponent(u),
    profil: (u) => 'https://t.me/' + encodeURIComponent(u),
    mode: 'marker', penanda: 'tgme_page_title', relay: true,
    seed: 'telegram', terverifikasi: '2026-12-12',
  },
  {
    id: 'mastodon', nama: 'Mastodon (mastodon.social)', ikon: '🐘',
    url: (u) => 'https://mastodon.social/api/v1/accounts/lookup?acct=' + encodeURIComponent(u),
    profil: (u) => 'https://mastodon.social/@' + encodeURIComponent(u),
    mode: 'status', kodeAda: [200], relay: false,
    seed: 'Gargron', terverifikasi: '2026-12-12',
  },
  {
    id: 'exercism', nama: 'Exercism', ikon: '🎓',
    url: (u) => 'https://exercism.org/api/v2/users/' + encodeURIComponent(u),
    profil: (u) => 'https://exercism.org/profiles/' + encodeURIComponent(u),
    mode: 'status', kodeAda: [200], relay: false,
    seed: 'kytrinyx', terverifikasi: '2026-12-12',
  },
  {
    id: 'lichess', nama: 'Lichess', ikon: '♜',
    url: (u) => 'https://lichess.org/api/user/' + encodeURIComponent(u),
    profil: (u) => 'https://lichess.org/@/' + encodeURIComponent(u),
    mode: 'status', kodeAda: [200], relay: false,
    seed: 'DrNykterstein', terverifikasi: '2026-12-12',
  },
  {
    id: 'keybase', nama: 'Keybase', ikon: '🔑',
    url: (u) => 'https://keybase.io/_/api/1.0/user/lookup.json?username=' + encodeURIComponent(u),
    profil: (u) => 'https://keybase.io/' + encodeURIComponent(u),
    mode: 'json', uji: (d) => Boolean(d && d.status && d.status.code === 0), relay: false,
    seed: 'chris', terverifikasi: '2026-12-12',
  },
  {
    id: 'speedrun', nama: 'Speedrun.com', ikon: '⏱️',
    url: (u) => 'https://www.speedrun.com/api/v1/users?name=' + encodeURIComponent(u),
    profil: (u) => 'https://www.speedrun.com/user/' + encodeURIComponent(u),
    mode: 'json', uji: (d) => Boolean(d && Array.isArray(d.data) && d.data.length > 0), relay: false,
    seed: 'fitzroy', terverifikasi: '2026-12-12',
  },
  {
    id: 'sourcehut', nama: 'SourceHut', ikon: '🧰',
    url: (u) => 'https://git.sr.ht/~' + encodeURIComponent(u),
    profil: (u) => 'https://git.sr.ht/~' + encodeURIComponent(u),
    mode: 'status', kodeAda: [200], relay: true,
    seed: 'sircmpwn', terverifikasi: '2026-12-12',
  },
  {
    id: 'figma', nama: 'Figma', ikon: '🎛️',
    url: (u) => 'https://www.figma.com/@' + encodeURIComponent(u),
    profil: (u) => 'https://www.figma.com/@' + encodeURIComponent(u),
    mode: 'status', kodeAda: [200], relay: true,
    seed: 'figma', terverifikasi: '2026-12-12',
  },
  {
    id: 'codepen', nama: 'CodePen', ikon: '🖊️',
    url: (u) => 'https://codepen.io/' + encodeURIComponent(u),
    profil: (u) => 'https://codepen.io/' + encodeURIComponent(u),
    mode: 'status', kodeAda: [200], relay: true,
    seed: 'chriscoyier', terverifikasi: '2026-12-12',
  },
  {
    id: 'myanimelist', nama: 'MyAnimeList', ikon: '🌸',
    url: (u) => 'https://myanimelist.net/profile/' + encodeURIComponent(u),
    profil: (u) => 'https://myanimelist.net/profile/' + encodeURIComponent(u),
    mode: 'status', kodeAda: [200], relay: true,
    seed: 'Kirito', terverifikasi: '2026-12-12',
  },
  {
    id: 'openstreetmap', nama: 'OpenStreetMap', ikon: '🗺️',
    url: (u) => 'https://www.openstreetmap.org/user/' + encodeURIComponent(u),
    profil: (u) => 'https://www.openstreetmap.org/user/' + encodeURIComponent(u),
    mode: 'status', kodeAda: [200], relay: true,
    seed: 'harry', terverifikasi: '2026-12-12',
  },
  {
    id: 'indiehackers', nama: 'Indie Hackers', ikon: '🚀',
    url: (u) => 'https://www.indiehackers.com/' + encodeURIComponent(u),
    profil: (u) => 'https://www.indiehackers.com/' + encodeURIComponent(u),
    mode: 'status', kodeAda: [200], relay: true,
    seed: 'csallen', terverifikasi: '2026-12-12',
  },
  {
    id: 'substack', nama: 'Substack', ikon: '📰',
    url: (u) => 'https://' + encodeURIComponent(u) + '.substack.com',
    profil: (u) => 'https://' + encodeURIComponent(u) + '.substack.com',
    mode: 'status', kodeAda: [200], relay: true,
    seed: 'platformer', terverifikasi: '2026-12-12',
  },
  {
    id: 'vk', nama: 'VK', ikon: '🅥',
    url: (u) => 'https://vk.com/' + encodeURIComponent(u),
    profil: (u) => 'https://vk.com/' + encodeURIComponent(u),
    mode: 'status', kodeAda: [200], relay: true,
    seed: 'durov', terverifikasi: '2026-12-12',
  },
  {
    id: 'goodreads', nama: 'Goodreads', ikon: '📚',
    url: (u) => 'https://www.goodreads.com/' + encodeURIComponent(u),
    profil: (u) => 'https://www.goodreads.com/' + encodeURIComponent(u),
    mode: 'status', kodeAda: [200], relay: true,
    seed: 'stephenking', terverifikasi: '2026-12-12',
  },
  {
    id: 'linktree', nama: 'Linktree', ikon: '🔗',
    url: (u) => 'https://linktr.ee/' + encodeURIComponent(u),
    profil: (u) => 'https://linktr.ee/' + encodeURIComponent(u),
    mode: 'status', kodeAda: [200], relay: true,
    seed: 'linktree', terverifikasi: '2026-12-12',
  },
  {
    id: 'aboutme', nama: 'About.me', ikon: '👤',
    url: (u) => 'https://about.me/' + encodeURIComponent(u),
    profil: (u) => 'https://about.me/' + encodeURIComponent(u),
    mode: 'status', kodeAda: [200], relay: true,
    seed: 'aboutme', terverifikasi: '2026-12-12',
  },
  /* --- manual: halaman profil membalas 200 untuk nama apa pun (login
     wall / SPA), jadi status TIDAK bisa dipakai. Daftar ini jujur:
     pengguna dikirim ke halaman profil, bukan diberi klaim palsu. --- */
  { id: 'instagram', nama: 'Instagram', ikon: '📸', profil: (u) => 'https://www.instagram.com/' + encodeURIComponent(u) + '/', mode: 'manual', relay: false },
  { id: 'tiktok', nama: 'TikTok', ikon: '🎬', profil: (u) => 'https://www.tiktok.com/@' + encodeURIComponent(u), mode: 'manual', relay: false },
  { id: 'twitter', nama: 'X / Twitter', ikon: '✖️', profil: (u) => 'https://x.com/' + encodeURIComponent(u), mode: 'manual', relay: false },
  { id: 'pinterest', nama: 'Pinterest', ikon: '📌', profil: (u) => 'https://www.pinterest.com/' + encodeURIComponent(u) + '/', mode: 'manual', relay: false },
  { id: 'twitch', nama: 'Twitch', ikon: '🎮', profil: (u) => 'https://www.twitch.tv/' + encodeURIComponent(u), mode: 'manual', relay: false },
  { id: 'trello', nama: 'Trello', ikon: '🗂️', profil: (u) => 'https://trello.com/' + encodeURIComponent(u), mode: 'manual', relay: false },
  { id: 'lastfm', nama: 'Last.fm', ikon: '🎧', profil: (u) => 'https://www.last.fm/user/' + encodeURIComponent(u), mode: 'manual', relay: false },
  { id: 'genius', nama: 'Genius', ikon: '🎤', profil: (u) => 'https://genius.com/' + encodeURIComponent(u), mode: 'manual', relay: false },
  { id: 'bandcamp', nama: 'Bandcamp', ikon: '🎸', profil: (u) => 'https://bandcamp.com/' + encodeURIComponent(u), mode: 'manual', relay: false },
  { id: 'archiveorg', nama: 'Archive.org', ikon: '🏛️', profil: (u) => 'https://archive.org/details/@' + encodeURIComponent(u), mode: 'manual', relay: false },
];

/* Host yang boleh dihubungi saat relay TIDAK dipakai: hanya yang punya
   API CORS terbuka (sudah diukur, bukan diasumsikan). */
export const HOST_TANPA_RELAY = new Set([
  'api.github.com',
  'dev.to',
  'api.chess.com',
  'hacker-news.firebaseio.com',
  'gitlab.com',
  'public.api.bsky.app',
  'codeberg.org',
  'huggingface.co',
  'soundcloud.com',
  'mastodon.social',
  'exercism.org',
  'lichess.org',
  'keybase.io',
  'www.speedrun.com',
]);

/* Host berakhiran bebas (satu pengguna = satu subdomain). Dicocokkan lewat
   akhiran, bukan daftar penuh — mis. platformer.substack.com. */
export const SUFFIX_IZIN = ['.substack.com'];

/* Host seluruh entri — dipakai relay untuk membatasi tujuannya. */
export const HOST_DIIZINKAN = [...new Set(SITUS.filter((s) => s.url).map((s) => {
  try { return new URL(s.url('contoh')).hostname; } catch (e) { return null; }
}).filter(Boolean))];
