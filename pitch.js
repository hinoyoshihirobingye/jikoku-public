// 音声ファイルから波形と音の高さ（ピッチ）を取り出して描く（第7章 7-6）。すべて端末の中で計算し、外へ送らない。
// 点数は出さない。声の高さは人によって違うので、その人の真ん中の高さからの上がり下がりに直して描く。
window.Pitch = (() => {
  // 音声ファイルの中身を波の数値にする。音は鳴らさない
  async function decode(arrayBuffer) {
    const ctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 24000);
    return ctx.decodeAudioData(arrayBuffer);
  }

  // 音の高さを 10ms ごとに調べる（正規化自己相関法）。声のないところは null
  function track(buffer) {
    const rate0 = buffer.sampleRate, src = buffer.getChannelData(0);
    const step = Math.max(1, Math.floor(rate0 / 12000)), rate = rate0 / step;
    const n = Math.floor(src.length / step), x = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < step; j++) s += src[i * step + j]; x[i] = s / step; }
    const hop = Math.round(rate * 0.010), win = Math.round(rate * 0.040);
    const lagMin = Math.max(2, Math.floor(rate / 600)), lagMax = Math.min(Math.ceil(rate / 60), win - 1);
    const corr = (at, lag, d0) => {
      let num = 0, d2 = 0;
      for (let i = 0, m = win - lag; i < m; i++) { const b = x[at + i + lag]; num += x[at + i] * b; d2 += b * b; }
      return num / Math.sqrt(d0 * d2 + 1e-12);
    };
    const frames = [];
    let loudest = 0;
    for (let at = 0; at + win <= n; at += hop) {
      let e = 0;
      for (let i = 0; i < win; i++) e += x[at + i] * x[at + i];
      const rms = Math.sqrt(e / win);
      frames.push({ at, e, rms });
      if (rms > loudest) loudest = rms;
    }
    // 各時点で、高さの候補をいくつか挙げる。声のないところは候補なし
    const cands = frames.map(({ at, e, rms }) => {
      if (!loudest || rms < loudest * 0.04) return [];
      let cross = 0;
      for (let i = 1; i < win; i++) if ((x[at + i] >= 0) !== (x[at + i - 1] >= 0)) cross++;
      if (cross * rate / win / 2 > 1200) return [];   // 息や摩擦の音は高さがない
      const rs = [];
      for (let lag = lagMin; lag <= lagMax; lag++) rs[lag] = corr(at, lag, e);
      const list = [];
      for (let lag = lagMin + 1; lag < lagMax; lag++) {
        if (rs[lag] > 0.3 && rs[lag] >= rs[lag - 1] && rs[lag] >= rs[lag + 1]) list.push({ f: rate / lag, r: rs[lag] });
      }
      return list.sort((a, b) => b.r - a.r).slice(0, 6);
    });
    // 急に1オクターブ飛ばないよう、声のつながりごとに一番なめらかな道を選ぶ（動的計画法）
    const out = frames.map(({ at }) => ({ t: (at + win / 2) / rate, f: null }));
    for (let i = 0; i < cands.length;) {
      if (!cands[i].length) { i++; continue; }
      let j = i;
      while (j < cands.length && cands[j].length) j++;
      const costs = [cands[i].map(c => 1 - c.r)], back = [cands[i].map(() => -1)];
      for (let k = i + 1; k < j; k++) {
        const row = [], from = [];
        cands[k].forEach(c => {
          let bestCost = Infinity, bestFrom = 0;
          cands[k - 1].forEach((p, a) => {
            const v = costs[k - i - 1][a] + 1.5 * Math.abs(Math.log2(c.f / p.f));
            if (v < bestCost) { bestCost = v; bestFrom = a; }
          });
          row.push(bestCost + (1 - c.r));
          from.push(bestFrom);
        });
        costs.push(row);
        back.push(from);
      }
      let a = costs[costs.length - 1].indexOf(Math.min(...costs[costs.length - 1]));
      for (let k = j - 1; k >= i; k--) {
        out[k].f = cands[k][a].f;
        a = back[k - i][a];
      }
      i = j;
    }
    // 5点の真ん中をとってならす。短すぎる断片は捨てる
    const smooth = out.map((p, i) => {
      const near = [out[i - 2], out[i - 1], p, out[i + 1], out[i + 2]].filter(q => q?.f).map(q => q.f).sort((a, b) => a - b);
      return p.f && near.length >= 3 ? { t: p.t, f: near[Math.floor(near.length / 2)] } : p;
    });
    for (let i = 0; i < smooth.length;) {
      if (!smooth[i].f) { i++; continue; }
      let j = i;
      while (j < smooth.length && smooth[j].f) j++;
      if (j - i < 4) for (let k = i; k < j; k++) smooth[k] = { t: smooth[k].t, f: null };
      i = j;
    }
    return smooth;
  }

  // その人の真ん中の高さ（中央値）を 0 にして、半音の数で表す
  function relative(points) {
    const voiced = points.filter(p => p.f).map(p => p.f).sort((a, b) => a - b);
    const mid = voiced[Math.floor(voiced.length / 2)] || 1;
    return { mid, points: points.map(p => ({ t: p.t, v: p.f ? 12 * Math.log2(p.f / mid) : null })) };
  }

  function waveOf(buffer, bins) {
    const d = buffer.getChannelData(0), size = Math.max(1, Math.floor(d.length / bins)), out = [];
    for (let b = 0; b < bins; b++) {
      let lo = 0, hi = 0;
      for (let i = b * size; i < Math.min(d.length, (b + 1) * size); i++) { if (d[i] < lo) lo = d[i]; if (d[i] > hi) hi = d[i]; }
      out.push([lo, hi]);
    }
    return out;
  }

  // series = [{ name, buffer, dashed }]、labels = [{ t, text }]（音節の名札。なくてもよい）
  function draw(canvas, series, { labels = [], range = 12, ink = '#1f2933', sub = '#55606b', line = '#c7ced5', width, plotH = 220, fontSize = 13 } = {}) {
    const W = width || canvas.parentElement.clientWidth || 340;
    const waveH = 74 * series.length, axis = 26, left = 44, right = 8, top = 6;
    const H = top + waveH + 14 + plotH + axis + (labels.length ? 24 : 0);
    const dpr = window.devicePixelRatio || 1;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
    const c = canvas.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
    const seconds = Math.max(...series.map(s => s.buffer.duration));
    const X = t => left + (W - left - right) * (t / seconds);
    c.font = `${fontSize}px "Yu Gothic UI", "Hiragino Sans", "Noto Sans JP", sans-serif`;

    // 波形
    series.forEach((s, k) => {
      const y0 = top + 74 * k, mid = y0 + 34, wave = waveOf(s.buffer, Math.floor(W - left - right));
      const peak = Math.max(0.001, ...wave.map(([lo, hi]) => Math.max(-lo, hi)));
      const end = X(s.buffer.duration);
      c.strokeStyle = s.dashed ? sub : ink;
      c.lineWidth = 1;
      c.beginPath();
      wave.forEach(([lo, hi], i) => {
        const x = left + i * ((end - left) / wave.length);
        c.moveTo(x, mid - hi / peak * 30); c.lineTo(x, mid - lo / peak * 30);
      });
      c.stroke();
      c.fillStyle = sub;
      c.fillText(k === 0 ? '波形' : '', 4, mid + 4);
    });

    // 音の高さ
    const plotTop = top + waveH + 14, Y = v => plotTop + plotH * (0.5 - v / (2 * range));
    c.strokeStyle = line; c.lineWidth = 1;
    c.strokeRect(left, plotTop, W - left - right, plotH);
    c.setLineDash([3, 4]);
    c.beginPath(); c.moveTo(left, Y(0)); c.lineTo(W - right, Y(0)); c.stroke();
    c.setLineDash([]);
    c.fillStyle = sub;
    c.fillText('高い', 4, plotTop + 14);
    c.fillText('真ん中', 2, Y(0) + 4);
    c.fillText('低い', 4, plotTop + plotH - 4);
    for (const s of series) {
      const { points } = relative(track(s.buffer));
      c.strokeStyle = s.dashed ? sub : ink;
      c.lineWidth = s.dashed ? 3 : 4;
      c.setLineDash(s.dashed ? [8, 6] : []);
      c.lineJoin = 'round';
      c.beginPath();
      // 枠の外（かすれた声など）と、点のように短い切れ端は描かない
      let run = [];
      const flush = () => {
        if (run.length >= 3) run.forEach((p, i) => (i ? c.lineTo(X(p.t), Y(p.v)) : c.moveTo(X(p.t), Y(p.v))));
        run = [];
      };
      for (const p of points) {
        if (p.v == null || Math.abs(p.v) > range) flush();
        else run.push(p);
      }
      flush();
      c.stroke();
      c.setLineDash([]);
    }
    // 時間の目盛り
    c.fillStyle = sub;
    c.textAlign = 'center';
    for (let t = 0; t <= seconds; t += seconds > 3 ? 1 : 0.5) {
      c.textAlign = X(t) > W - 20 ? 'right' : 'center';
      c.fillText(`${t}秒`, Math.min(X(t), W - 2), plotTop + plotH + 18);
    }
    c.textAlign = 'center';
    if (labels.length) {
      c.fillStyle = ink;
      c.font = `${fontSize + 3}px "Yu Gothic UI", "Hiragino Sans", "Noto Sans", sans-serif`;
      for (const l of labels) c.fillText(l.text, X(l.t), plotTop + plotH + 40);
    }
    c.textAlign = 'left';
  }

  return { decode, track, relative, draw };
})();
