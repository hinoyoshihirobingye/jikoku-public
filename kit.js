// 共通部品。カード、クイズ、並べ替え、穴埋め、打つ練習のすべてが読み込む。
// 2つ以上の画面で使うものだけをここに置き、1つの画面でしか使わないものは各 HTML に書く。
// 外へ送る処理は入れない。文字は textContent で画面に出し、innerHTML を使わない。
window.Kit = (() => {
  // 端末に残すときの名前。同じ場所に置く別のアプリとぶつからないよう、アプリごとに変える
  const STORE = 'jikoku_progress';

  // メニューの中身。練習を足すときは、ここに1行足す
  const MENU = [
    { href: 'card.html', label: 'カード', desc: '時刻を見て言ってみて、めくって確かめる', parts: [['card', '']] },
    { href: 'quiz.html', label: 'クイズ', desc: '時刻に合う言い方を選ぶ', parts: [['quiz', '']] },
    { href: 'order.html', label: '並べ替え', desc: '語を並べて文にする', parts: [['order', '']] },
    { href: 'cloze.html', label: '穴埋め', desc: '空いたところに入る字を選ぶ', parts: [['cloze', '']] },
    { href: 'type.html', label: '打つ', desc: 'ピンインを打つ、文を打つ', parts: [['typePy', 'ピンイン'], ['typeZh', '作文']] },
    { href: 'listen.html', label: '聞く', desc: '音声を聞いて書き取る。速さを変えられる', parts: [['listen', '']] },
    { href: 'speak.html', label: '話す', desc: '声に出して台本と比べる。声調は判定しない', parts: [['speak', '']] },
  ];

  // ---------- 小さな道具 ----------
  function el(tag, attrs = {}, kids = []) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'text') e.textContent = v;
      else if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) e.setAttribute(k, v);
    }
    for (const kid of kids) if (kid) e.append(kid);
    return e;
  }
  function shuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const pick = (list, n) => shuffle(list).slice(0, n);

  // ---------- 教材のデータ ----------
  let lang = 'zh-CN';
  async function load() {
    try {
      const res = await fetch('data/time.json');
      if (!res.ok) throw new Error(`data/time.json: ${res.status}`);
      const data = await res.json();
      lang = data.lang || lang;
      return data;
    } catch (e) {
      document.body.replaceChildren(el('main', { class: 'k-main' }, [
        el('p', { class: 'k-note', text: '教材のデータを読めませんでした。ファイルをダブルクリックで開いたときは、手元のサーバーで開き直してください。data/time.json を直したあとなら、かっこやカンマが崩れていないかを確かめてください。' }),
      ]));
      throw e;
    }
  }
  // 学習する言語の文字。lang を付けると、端末がその言語の字体で表示する
  const lz = (text, cls = 'zh') => el('span', { class: cls, lang, text });
  // 中国語、ピンイン、日本語の3行
  function trio(item) {
    return el('div', { class: 'k-trio' }, [
      lz(item.zh), item.py ? el('span', { class: 'py', text: item.py }) : null,
      item.ja ? el('span', { class: 'ja', text: item.ja }) : null,
    ]);
  }

  // ---------- 画面の骨組み ----------
  let main, sheet, bar, score;
  function page(title) {
    score = el('span', { class: 'k-score' });
    bar = el('i');
    main = el('main', { class: 'k-main' });
    sheet = el('section', { class: 'k-sheet', hidden: true });
    document.body.append(
      el('header', { class: 'k-head' }, [
        el('a', { class: 'k-back', href: 'index.html', text: 'もどる' }),
        el('h1', { text: title }), score,
      ]),
      el('div', { class: 'k-bar' }, [bar]), main, sheet,
    );
    return main;
  }
  // 問題の数え方。answer(true) で1問進む
  function session(total) {
    const s = { i: 0, correct: 0, total, answer(ok) { s.i++; if (ok) s.correct++; show(); }, get done() { return s.i >= total; } };
    const show = () => { score.textContent = `${s.correct} / ${total}`; bar.style.width = `${s.i / total * 100}%`; };
    show();
    return s;
  }

  // ---------- 正誤の表示 ----------
  // どちらのときも、正しい言い方、ピンイン、日本語を必ず出す
  function feedback(ok, { item, note, yours, next, nextLabel = '次へ' }) {
    let used = false;   // 「次へ」の連打で問題が飛ばないよう、1回だけ受け付ける
    sheet.className = `k-sheet ${ok ? 'ok' : 'ng'}`;
    sheet.replaceChildren(...[
      el('p', { class: 'k-verdict', text: ok ? '正解' : 'ちがいます' }),
      yours ? el('p', { class: 'k-yours' }, ['あなたの答え：', lz(yours, 'yours')]) : null,
      trio(item),
      ...(item.alts || []).filter(a => a.zh).map(a => el('p', { class: 'k-alt' }, ['ほかの言い方：', lz(a.zh, 'alt'), a.py ? `  ${a.py}` : ''])),
      note ? el('p', { class: 'k-sheet-note', text: note }) : null,
      el('button', { class: 'k-btn primary', type: 'button', text: nextLabel, onclick() {
        if (used) return;
        used = true;
        hideFeedback();
        next();
      } }),
    ].filter(Boolean));
    sheet.hidden = false;
    main.classList.add('with-sheet');
  }
  function hideFeedback() {
    sheet.hidden = true;
    main.classList.remove('with-sheet');
  }

  // ---------- 結果の画面 ----------
  function finish({ key, correct, total, note }) {
    hideFeedback();
    const saved = save(key, correct, total);
    main.replaceChildren(el('div', { class: 'k-result' }, [
      el('p', { class: 'k-big', text: `${correct} / ${total}` }),
      note ? el('p', { text: note }) : null,
      saved ? null : el('p', { class: 'k-note', text: 'この端末では記録を残せませんでした。練習はこのまま続けられます。' }),
      el('button', { class: 'k-btn primary', type: 'button', text: 'もう一度', onclick: () => location.reload() }),
      el('a', { class: 'k-btn', href: 'index.html', text: 'メニューへ' }),
    ]));
    window.scrollTo(0, 0);
  }

  // ---------- 進み具合。この端末のブラウザにだけ残る ----------
  function readAll() {
    try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; }
  }
  function writeAll(all) {
    try { localStorage.setItem(STORE, JSON.stringify(all)); return true; } catch (e) { return false; }
  }
  function save(key, correct, total) {
    const all = readAll();
    const old = all[key] || {};
    all[key] = { ...old, tries: (old.tries || 0) + 1, best: Math.max(old.best || 0, correct), total, last: new Date().toISOString().slice(0, 10) };
    return writeAll(all);
  }
  function clearAll() {
    try { localStorage.removeItem(STORE); } catch (e) { /* 消せなくても画面は動かす */ }
  }

  return { MENU, el, shuffle, pick, load, lz, trio, page, session, feedback, finish, readAll, writeAll, clearAll };
})();

// ---------- 第7章で足したもの（音）。聞く、話す、ミニゲームの3つの画面が使う ----------
// 入力をそろえる。全角と半角、大文字と小文字、空白、句読点の違いは誤りにしない
Kit.plainZh = text => String(text).normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu, '');
// ピンインから声調を外して比べる形にする。bā diǎn は badian に、ba1 dian3 も badian になる
Kit.noTonePy = text => String(text).normalize('NFKC').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[\d'’\s.,?!。，？！]/g, '');

// 音を鳴らす。事前に作ったファイル（audio/id.wav）を先に使い、なければ端末の声で読む。
// 端末に中国語の声がなければ、読まない（既定の声のまま読ませると、日本語で読んでしまう）
Kit.sound = (() => {
  const player = new Audio();   // 1つを使い回す。スマートフォンは、指で押して鳴らした部品なら続けて鳴らせる
  let rate = 1;
  const zhVoice = () => {
    const voices = window.speechSynthesis ? speechSynthesis.getVoices() : [];
    const other = v => /HK|TW|yue|Cantonese|Hong ?Kong|Taiwan/i.test(`${v.lang} ${v.name}`);
    return voices.find(v => /^(zh|cmn)[-_](CN|Hans)/i.test(v.lang) && !other(v)) || null;
  };
  // 声の一覧は、あとから届くことがある。少しだけ待つ
  const waitVoice = () => new Promise(done => {
    if (!window.speechSynthesis || zhVoice()) return done();
    const timer = setTimeout(done, 1500);
    speechSynthesis.addEventListener('voiceschanged', () => { clearTimeout(timer); done(); }, { once: true });
  });
  async function deviceVoice(text) {
    await waitVoice();
    const voice = zhVoice();
    if (!voice) return 'none';
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice; u.lang = voice.lang; u.rate = rate;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
    return 'voice';
  }
  function stop() {
    player.pause();
    if (window.speechSynthesis) speechSynthesis.cancel();
  }
  // 鳴らした方法を返す。'file'（作った音声）、'voice'（端末の声）、'blocked'（押してから鳴らす）、'none'（鳴らせない）
  async function play(item) {
    stop();
    player.src = `audio/${item.id}.wav`;
    player.playbackRate = rate;
    player.preservesPitch = true;   // 速さを変えても、音の高さは変えない
    player.webkitPreservesPitch = true;
    try {
      await player.play();
      return 'file';
    } catch (e) {
      if (e.name === 'NotAllowedError') return 'blocked';
      return deviceVoice(item.zh);
    }
  }
  // 速さのボタン
  function speedBar(rates = [0.6, 0.75, 0.9, 1], onChange) {
    const box = Kit.el('div', { class: 'k-speed', role: 'group', 'aria-label': '再生の速さ' }, [Kit.el('span', { class: 'k-speed-label', text: '速さ' })]);
    for (const r of rates) {
      box.append(Kit.el('button', {
        class: `k-speed-btn${r === rate ? ' on' : ''}`, type: 'button', 'aria-pressed': String(r === rate), text: String(r),
        onclick(ev) {
          rate = r;
          player.playbackRate = r;
          box.querySelectorAll('button').forEach(b => { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); });
          ev.currentTarget.classList.add('on');
          ev.currentTarget.setAttribute('aria-pressed', 'true');
          if (onChange) onChange(r);
        },
      }));
    }
    return box;
  }
  return { play, stop, speedBar };
})();
