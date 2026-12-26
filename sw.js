// 時刻の言い方：オフライン用のサービスワーカー
// 画面、共通部品、教材データはネット優先。直したものがすぐ届き、つながらないときだけ控えを出す。
// 絵は一度読んだら控えから出す。差し替えたときは CACHE の番号を上げる。
// 音は大きいので控えに入れない。オフラインでは Kit の働きで端末の声に代わる。
// 画面を足したら CORE に1行足す（足し忘れは tools/check_pwa.js が調べる）。
const CACHE = 'jikoku-v1';
const CORE = [
  './',
  'index.html',
  'card.html',
  'quiz.html',
  'order.html',
  'cloze.html',
  'type.html',
  'listen.html',
  'speak.html',
  'game.html',
  'pitch.html',
  'pitch.js',
  'kit.js',
  'kit.css',
  'data/time.json',
  'data/py_table.json',
  'manifest.webmanifest',
  'icons/icon-180.png',
  'icons/icon-192.png',
];

self.addEventListener('install', e => {
  // cache: 'reload' で、ブラウザの控えを通さずサーバーから取り直す
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  // 番号の古い控えを消す。同じ場所に置く別のアプリの控えは消さない
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('jikoku-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;   // 外の相手には関わらない
  if (req.headers.has('range')) return;         // 音は途中から読む要求で届く。そのままネットへ

  const keep = res => {
    if (res.status === 200) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  };
  // 絵：一度読んだら控えから
  if (/\.(png|jpg|jpeg|webp|svg)$/i.test(url.pathname)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(keep)));
    return;
  }
  // それ以外：ネット優先。つながらないときは控え。控えもない画面はメニューへ
  e.respondWith(fetch(req).then(keep).catch(() =>
    caches.match(req, { ignoreSearch: true }).then(hit => {
      if (hit) return hit;
      return req.mode === 'navigate' ? caches.match('index.html') : Response.error();
    })));
});
