// ホーム画面に置くための準備。index.html だけが読み込む。
// 登録できなくても練習は動くので、画面には何も出さない。
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(e => console.warn('sw.js を登録できませんでした', e));
  });
}
