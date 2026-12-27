/* 互動圖解的畫面邏輯。所有計算都來自 crypto.js。 */
{
  'use strict';
  const E = globalThis.ES384, { P384, TOY } = E;
  const $ = id => document.getElementById(id);
  const on = (id, type, run) => $(id).addEventListener(type, run);
  const escape = text => String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const press = (id, state) => $(id).setAttribute('aria-pressed', state);

  /** 連續輸入時，每個畫面更新只算一次。 */
  const throttle = run => {
    let queued = false;
    return () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; run(); });
    };
  };

  const bit = (bytes, i) => bytes[i >> 3] >> (7 - (i & 7)) & 1;
  const cells = (bytes, columns, keep) => {
    let path = '';
    for (let i = 0; i < bytes.length * 8; i++) {
      if (keep(i)) path += `M${i % columns} ${Math.floor(i / columns)}h1v1h-1z`;
    }
    return path;
  };
  const xor = (a, b) => a.map((byte, i) => byte ^ b[i]);
  const ones = bytes => bytes.reduce((sum, byte) => sum + byte.toString(2).replaceAll('0', '').length, 0);

  /* ---------- 首屏 ---------- */
  const heroKey = E.keyPair();
  let heroLast = null;
  const heroDraw = throttle(() => {
    const message = E.utf8($('hero-msg').value);
    const signed = E.sign(heroKey.d, message);
    const r = signed.bytes.subarray(0, 48), s = signed.bytes.subarray(48);
    for (const [id, bytes, columns] of [['hero-hash', signed.hash, 48], ['hero-r', r, 24], ['hero-s', s, 24]]) {
      $(id).innerHTML = `<path class="on" d="${cells(bytes, columns, i => bit(bytes, i))}"/>`;
    }
    if (!heroLast) {
      $('hero-say').textContent = '圖上每一格，都是剛剛在你的瀏覽器裡算出來的。';
    } else {
      const hash = ones(xor(heroLast.hash, signed.hash)), sig = ones(xor(heroLast.bytes, signed.bytes));
      $('hero-say').textContent = hash
        ? `剛才的改動翻轉了指紋 ${hash} 個位元、簽章 ${sig} 個位元，都接近一半。`
        : '訊息相同，結果也完全相同。';
    }
    heroLast = signed;
  });
  on('hero-msg', 'input', heroDraw);
  on('hero-tweak', 'click', () => {
    const field = $('hero-msg'), had = field.value.includes('900');
    if (had) field.value = field.value.replace('900', '100');
    else field.value = field.value.includes('100') ? field.value.replace('100', '900') : field.value + '!';
    $('hero-tweak').textContent = field.value.includes('900') ? '改回 100' : '把 100 改成 900';
    heroDraw();
  });
  heroDraw();

  /* ---------- SHA-384 ---------- */
  const sha = { at: 12, bit: 7, a: null, b: null, diff: [], timer: 0 };
  function shaCompute() {
    const before = E.utf8($('sha-msg').value || ' ');
    sha.at = Math.min(sha.at, before.length - 1);
    const after = before.slice();
    after[sha.at] ^= 128 >> sha.bit;
    sha.before = before;
    sha.a = E.rounds(before);
    sha.b = E.rounds(after);
    sha.diff = sha.a.map((state, i) => ones(xor(state, sha.b[i])));
    const name = byte => byte > 32 && byte < 127 ? escape(String.fromCharCode(byte))
      : byte === 32 ? '␣' : byte.toString(16);
    $('sha-chars').innerHTML = Array.from(before, (byte, i) =>
      `<button data-i="${i}" aria-pressed="${i === sha.at}" aria-label="第 ${i + 1} 個位元組">${name(byte)}</button>`).join('');
    $('sha-bits').innerHTML = Array.from({ length: 8 }, (_, i) =>
      `<button data-i="${i}" aria-pressed="${i === sha.bit}" aria-label="第 ${i + 1} 個位元">${bit(after, sha.at * 8 + i)}</button>`).join('');
    const [x, y] = [E.sha384(before), E.sha384(after)], [hx, hy] = [E.toHex(x), E.toHex(y)];
    $('sha-a').textContent = hx;
    $('sha-b').innerHTML = Array.from(hy, (c, i) => c === hx[i] ? c : `<mark>${c}</mark>`).join('');
    const changed = ones(xor(x, y));
    $('sha-final').innerHTML = `384 個位元裡，有 <b class="n">${changed}</b> 個不同（${(changed / 3.84).toFixed(0)}%）。`;
    shaDraw();
  }
  function shaDraw() {
    const round = +$('sha-round').value, a = sha.a[round], delta = xor(a, sha.b[round]);
    $('sha-round-n').textContent = round;
    $('sha-state').innerHTML = `<rect width="64" height="8" fill="var(--grey)"/>`
      + `<path fill="var(--line)" d="${cells(a, 64, i => bit(a, i) && !bit(delta, i))}"/>`
      + `<path class="hot" d="${cells(delta, 64, i => bit(delta, i))}"/>`;
    $('sha-say').innerHTML = round === 0
      ? '第 0 回合：還沒開始，兩邊的狀態一樣。'
      : `第 ${round} 回合後，512 個位元裡有 <b class="n">${sha.diff[round]}</b> 個不同。`;
    const X = i => 40 + i * 5.3, Y = v => 140 - v * .4;
    $('sha-chart').innerHTML = `
      <line x1="40" x2="464" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--line)"/>
      <line x1="40" x2="464" y1="${Y(256)}" y2="${Y(256)}" stroke="var(--soft)" stroke-dasharray="4 4"/>
      <text x="464" y="${Y(256) + 26}" text-anchor="end" font-size="15">虛線：一半（256）</text>
      <text x="32" y="${Y(0) + 5}" text-anchor="end" font-size="15">0</text>
      <text x="40" y="164" font-size="15">第 0 回合</text><text x="464" y="164" text-anchor="end" font-size="15">第 80 回合</text>
      <polyline fill="none" stroke="var(--blue)" stroke-width="2.5" points="${sha.diff.map((v, i) => `${X(i)},${Y(v)}`).join(' ')}"/>
      <circle cx="${X(round)}" cy="${Y(sha.diff[round])}" r="7" fill="var(--blue)" stroke="var(--bg)" stroke-width="2"/>`;
  }
  const shaStop = () => { clearInterval(sha.timer); sha.timer = 0; $('sha-play').textContent = '從頭播放'; };
  on('sha-msg', 'input', throttle(shaCompute));
  on('sha-round', 'input', () => { shaStop(); shaDraw(); });
  const choose = (id, key) => on(id, 'click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    sha[key] = +button.dataset.i;
    shaCompute();
    $(id).children[sha[key]].focus();
  });
  choose('sha-chars', 'at');
  choose('sha-bits', 'bit');
  on('sha-play', 'click', () => {
    if (sha.timer) return shaStop();
    let round = 0;
    $('sha-play').textContent = '停止';
    sha.timer = setInterval(() => {
      $('sha-round').value = round;
      shaDraw();
      if (round++ >= 80) shaStop();
    }, round < 12 ? 140 : 60);
  });
  shaCompute();

  /* ---------- 曲線形狀：調整 a、b ---------- */
  const term = (value, x) => value === 0 ? '' : ` ${value < 0 ? '−' : '+'} ${x && Math.abs(value) === 1 ? '' : Math.abs(value)}${x}`;
  function shapeDraw() {
    const a = +$('shape-a').value, b = +$('shape-b').value, f = x => x ** 3 + a * x + b;
    const X = x => 190 + x * 58, Y = y => 200 - y * 32, minus = n => String(n).replace('-', '−');
    $('shape-a-n').textContent = minus(a);
    $('shape-b-n').textContent = minus(b);
    $('shape-eq').textContent = `y² = x³${term(a, 'x')}${term(b, '')}`;
    // 找出 f(x) ≥ 0 的區間，端點用二分法求到 y = 0。
    const root = (lo, hi) => { for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (f(m) < 0 === f(lo) < 0) lo = m; else hi = m; } return (lo + hi) / 2; };
    const spans = [];
    let from = f(-4) >= 0 ? -4 : null;
    for (let i = -400; i < 520; i++) {
      const x = i / 100, next = (i + 1) / 100;
      if (f(x) < 0 && f(next) >= 0) from = root(x, next);
      if (f(x) >= 0 && f(next) < 0 && from !== null) { spans.push([from, root(x, next)]); from = null; }
    }
    if (from !== null) spans.push([from, 5.2]);
    const lines = spans.flatMap(([l, r]) => [1, -1].map(sign => {
      const points = Array.from({ length: 161 }, (_, i) => {
        const x = l + (r - l) * (1 - Math.cos(Math.PI * i / 160)) / 2;
        return `${X(x).toFixed(1)},${Y(sign * Math.sqrt(Math.max(0, f(x)))).toFixed(1)}`;
      });
      return `<polyline points="${points.join(' ')}" fill="none" stroke="var(--blue)" stroke-width="4"/>`;
    }));
    $('shape').innerHTML = `<rect width="480" height="400" fill="var(--grey)"/>
      <line x1="0" x2="480" y1="200" y2="200" stroke="var(--line)"/><line x1="190" x2="190" y1="0" y2="400" stroke="var(--line)"/>
      <text x="468" y="192" text-anchor="end" font-size="17">x</text><text x="200" y="20" font-size="17">y</text>${lines.join('')}`;
    const bad = 4 * a ** 3 + 27 * b ** 2 === 0;
    $('shape-say').innerHTML = bad ? '<b class="bad">這一組不能用。</b>曲線有尖角或打結，下面的加法規則會失效。'
      : a === -3 && b === 3 ? '這就是下面例子用的曲線：a 和 P-384 相同，只是 b 小得多。'
        : spans.length > 1 ? '這一組會分成兩塊，仍然是一條合法的橢圓曲線。' : '這也是一條合法的橢圓曲線。';
  }
  on('shape-a', 'input', shapeDraw);
  on('shape-b', 'input', shapeDraw);
  shapeDraw();

  /* ---------- 實數曲線：拖曳 P、Q ---------- */
  const LEFT = -2.1038; // x³ − 3x + 3 = 0 的實根，曲線最左端
  const height = x => Math.sqrt(Math.max(0, x ** 3 - 3 * x + 3));
  const px = x => 160 + x * 72, py = y => 220 - y * 40;
  const real = { P: { x: -1.2, up: true }, Q: { x: .6, up: true }, double: false };
  const place = ({ x, up }) => ({ x, y: up ? height(x) : -height(x) });
  // 沿著曲線的參數：負數是下半部，正數是上半部，兩端在最左側相接。
  const along = ({ x, up }) => (up ? 1 : -1) * Math.sqrt(x - LEFT);
  const fromAlong = t => ({ x: LEFT + t * t, up: t >= 0 });

  const curvePath = (() => {
    const points = [];
    for (let t = -2.62; t <= 2.62; t += .02) {
      const { x, y } = place(fromAlong(t));
      points.push(`${px(x).toFixed(1)},${py(y).toFixed(1)}`);
    }
    return points.join(' ');
  })();

  $('real').innerHTML = `
    <defs><clipPath id="frame"><rect width="480" height="440"/></clipPath></defs>
    <rect width="480" height="440" fill="var(--grey)"/>
    <g clip-path="url(#frame)">
      <line x1="0" x2="480" y1="220" y2="220" stroke="var(--line)"/><line x1="160" x2="160" y1="0" y2="440" stroke="var(--line)"/>
      <polyline points="${curvePath}" fill="none" stroke="var(--blue)" stroke-width="4"/>
      <line id="chord" stroke="var(--ink)" stroke-width="1.5"/><line id="flip" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="5 5"/>
      <circle id="third" r="5" fill="var(--bg)" stroke="var(--ink)" stroke-width="2"/>
      <circle id="sum" r="10" fill="var(--red)"/><text id="sum-t" font-size="19" font-weight="600"></text>
      ${['P', 'Q'].map(name => `<g id="pt-${name}"><circle class="drag" data-name="${name}" r="13" fill="var(--ink)" tabindex="0" role="slider" aria-label="點 ${name}" aria-valuemin="-262" aria-valuemax="262"/><text font-size="19" font-weight="600">${name}</text></g>`).join('')}
    </g>`;

  function realDraw() {
    const P = place(real.P), Q = real.double ? P : place(real.Q);
    for (const name of ['P', 'Q']) {
      const at = place(real[name]), group = $(`pt-${name}`), [dot, text] = group.children;
      group.style.display = name === 'Q' && real.double ? 'none' : '';
      dot.setAttribute('cx', px(at.x)); dot.setAttribute('cy', py(at.y));
      dot.setAttribute('aria-valuenow', Math.round(along(real[name]) * 100));
      dot.setAttribute('aria-valuetext', `x ${at.x.toFixed(2)}，y ${at.y.toFixed(2)}`);
      text.setAttribute('x', px(at.x) - 8); text.setAttribute('y', py(at.y) + (at.y >= 0 ? -20 : 34));
    }
    const vertical = real.double ? Math.abs(P.y) < .02 : Math.abs(P.x - Q.x) < .004;
    const show = (id, visible) => { $(id).style.display = visible ? '' : 'none'; };
    const line = (id, x1, y1, x2, y2) => Object.entries({ x1, y1, x2, y2 })
      .forEach(([key, value]) => $(id).setAttribute(key, value));
    const name = real.double ? '2P' : 'P + Q';
    if (vertical) {
      line('chord', px(P.x), 0, px(P.x), 440);
      for (const id of ['flip', 'third', 'sum', 'sum-t']) show(id, false);
      $('real-say').textContent = '直線垂直，碰不到第三個點。這時答案是「無窮遠點」，相當於加法裡的 0。';
      return;
    }
    const slope = real.double ? (3 * P.x ** 2 - 3) / (2 * P.y) : (Q.y - P.y) / (Q.x - P.x);
    const x = slope ** 2 - P.x - Q.x, y = P.y + slope * (x - P.x);
    line('chord', 0, py(P.y + slope * (-160 / 72 - P.x)), 480, py(P.y + slope * (320 / 72 - P.x)));
    line('flip', px(x), py(y), px(x), py(-y));
    $('third').setAttribute('cx', px(x)); $('third').setAttribute('cy', py(y));
    $('sum').setAttribute('cx', px(x)); $('sum').setAttribute('cy', py(-y));
    $('sum-t').textContent = name;
    const nearEdge = px(x) > 390;
    $('sum-t').setAttribute('text-anchor', nearEdge ? 'end' : 'start');
    $('sum-t').setAttribute('x', px(x) + (nearEdge ? -16 : 16)); $('sum-t').setAttribute('y', py(-y) + 7);
    for (const id of ['flip', 'third', 'sum', 'sum-t']) show(id, true);
    const inside = px(x) < 480 && py(-y) > 30 && py(-y) < 410;
    $('real-say').textContent = inside
      ? `${name} = (${x.toFixed(2)}, ${(-y).toFixed(2)})，仍然在曲線上。`
      : `${name} = (${x.toFixed(2)}, ${(-y).toFixed(2)})，落在畫面外，但仍然在曲線上。`;
  }
  const clampAlong = t => Math.max(-2.5, Math.min(2.5, t));
  document.querySelectorAll('.drag').forEach(dot => {
    const name = dot.dataset.name;
    dot.addEventListener('pointerdown', event => { dot.setPointerCapture(event.pointerId); event.preventDefault(); dot.focus({ preventScroll: true }); });
    dot.addEventListener('pointermove', event => {
      if (!dot.hasPointerCapture(event.pointerId)) return;
      const box = $('real').getBoundingClientRect(), scale = 480 / box.width;
      const mx = (event.clientX - box.left) * scale, my = (event.clientY - box.top) * scale + 30;
      let best = 0, least = Infinity;
      for (let t = -2.5; t <= 2.5; t += .01) {
        const at = place(fromAlong(t)), gap = (px(at.x) - mx) ** 2 + (py(at.y) - my) ** 2;
        if (gap < least) [least, best] = [gap, t];
      }
      real[name] = fromAlong(best);
      realDraw();
    });
    dot.addEventListener('keydown', event => {
      const step = { ArrowRight: .05, ArrowUp: .05, ArrowLeft: -.05, ArrowDown: -.05 }[event.key];
      if (!step) return;
      event.preventDefault();
      real[name] = fromAlong(clampAlong(along(real[name]) + step));
      realDraw();
    });
  });
  for (const [id, value] of [['real-add', false], ['real-dbl', true]]) {
    on(id, 'click', () => { real.double = value; press('real-add', !value); press('real-dbl', value); realDraw(); });
  }
  realDraw();

  /* ---------- 小曲線 ---------- */
  const steps = [null];
  for (let k = 1; k < 73; k++) steps.push(E.add(TOY, steps[k - 1], TOY.G));
  const at = P => ({ x: Number(P.x), y: 60 - Number(P.y) });
  const tag = (P, text, color = 'var(--ink)') => {
    const { x, y } = at(P), end = x > 46;
    return `<text x="${x + (end ? -2.4 : 2.4)}" y="${y < 4 ? y + 3.6 : y - 1.2}" text-anchor="${end ? 'end' : 'start'}" font-size="3" font-weight="600" style="fill:${color};paint-order:stroke;stroke:var(--grey);stroke-width:1">${text}</text>`;
  };
  const board = `<rect x="-3" y="-3" width="67" height="67" fill="var(--grey)"/>`
    + steps.slice(1).map(P => `<circle cx="${at(P).x}" cy="${at(P).y}" r=".75" fill="var(--soft)"/>`).join('');
  const dot = (P, color, r = 1.5) => `<circle cx="${at(P).x}" cy="${at(P).y}" r="${r}" fill="${color}"/>`;
  const ring = (P, color, r = 2.4) => `<circle cx="${at(P).x}" cy="${at(P).y}" r="${r}" fill="none" stroke="${color}" stroke-width=".8"/>`;
  const show = P => `(${P.x}, ${P.y})`;

  /* ---------- 從 G 開始，一次加一個 ---------- */
  const count = { n: 3 };
  const times = n => n === 1 ? 'G' : `${n}G`;
  function stepsDraw() {
    const { n } = count, trail = steps.slice(Math.max(1, n - 4), n + 1);
    $('steps').innerHTML = board
      + trail.slice(1).map((P, i) => `<line x1="${at(trail[i]).x}" y1="${at(trail[i]).y}" x2="${at(P).x}" y2="${at(P).y}" stroke="var(--blue)" stroke-width=".5" opacity="${(i + 1) / trail.length}"/>`).join('')
      + dot(TOY.G, 'var(--ink)') + tag(TOY.G, 'G')
      + (n > 2 ? dot(steps[n - 1], 'var(--blue)', 1.2) + tag(steps[n - 1], times(n - 1), 'var(--soft)') : '')
      + (n > 1 ? dot(steps[n], 'var(--blue)', 1.9) + tag(steps[n], times(n), 'var(--blue)') : '');
    const rows = [];
    for (let k = Math.max(1, n - 3); k <= n; k++) {
      const rule = k === 1 ? '起點，寫在標準裡' : k === 2 ? '兩個點相同，用切線：P + P' : '兩個點不同，用直線：P + Q';
      rows.push(`<li>${rule}<code>${k === 1 ? 'G' : `${k}G = ${times(k - 1)} + G`} = ${show(steps[k])}</code></li>`);
    }
    $('steps-list').innerHTML = rows.join('');
    $('steps-next').disabled = n === 72;
  }
  on('steps-next', 'click', () => { count.n = Math.min(72, count.n + 1); stepsDraw(); });
  on('steps-reset', 'click', () => { count.n = 1; stepsDraw(); });
  stepsDraw();

  /** 知道私鑰的人怎麼走：先一路加倍，再把需要的幾個加起來。 */
  function shortcut(k) {
    const parts = [];
    for (let power = 64; power; power >>= 1) if (k & power) parts.push(power);
    const moves = Math.floor(Math.log2(k)) + parts.length - 1;
    return { parts, moves };
  }

  const walk = { secret: 47, timer: 0, tries: 0 };
  function walkDraw() {
    const k = +$('walk-k').value, trail = steps.slice(Math.max(1, k - 5), k + 1);
    $('walk-n').textContent = k;
    const found = k === walk.secret;
    $('walk').innerHTML = board
      + trail.slice(1).map((P, i) => `<line x1="${at(trail[i]).x}" y1="${at(trail[i]).y}" x2="${at(P).x}" y2="${at(P).y}" stroke="var(--blue)" stroke-width=".5" opacity="${(i + 1) / trail.length}"/>`).join('')
      + dot(TOY.G, 'var(--ink)') + ring(steps[walk.secret], 'var(--red)') + dot(steps[k], 'var(--blue)', 1.9)
      + (k === 1 ? tag(TOY.G, 'G') : tag(TOY.G, 'G') + tag(steps[k], `${k}·G`, 'var(--blue)'));
    const { parts, moves } = shortcut(k);
    $('walk-say').textContent = `公鑰是 ${k}·G = ${show(steps[k])}。`
      + (k > 3 ? `知道 d 的人只要算 ${moves} 次：一路加倍到 ${parts[0]}G${parts.length > 1 ? `，再把 ${parts.join(' + ')} 加起來` : ''}。` : '');
    if (found) {
      $('walk-game').innerHTML = `<b class="good">找到了，私鑰是 ${k}。</b>${walk.tries ? `試了 ${walk.tries} 次。` : ''}換成 P-384，這樣一步一步試，到宇宙結束也試不完。`;
    } else if (!walk.timer) {
      $('walk-game').textContent = `目標公鑰是 ${show(steps[walk.secret])}。`;
    }
    return found;
  }
  const walkStop = () => { clearInterval(walk.timer); walk.timer = 0; $('walk-force').textContent = '暴力破解'; };
  on('walk-k', 'input', () => { walkStop(); walk.tries = 0; walkDraw(); });
  on('walk-new', 'click', () => {
    walkStop();
    walk.tries = 0;
    const last = walk.secret;
    do walk.secret = 2 + Math.floor(Math.random() * 71); while (walk.secret === last);
    $('walk-k').value = 1;
    walkDraw();
  });
  on('walk-force', 'click', () => {
    if (walk.timer) { walkStop(); walkDraw(); return; }
    walk.tries = 0;
    $('walk-force').textContent = '停止';
    walk.timer = setInterval(() => {
      walk.tries++;
      $('walk-k').value = walk.tries;
      $('walk-game').textContent = `正在試 d = ${walk.tries}…`;
      if (walkDraw()) walkStop();
    }, still ? 20 : 70);
  });
  walkDraw();

  /* ---------- 安全餘裕 ---------- */
  function gapDraw() {
    const power = +$('gap').value / 100, quantum = $('quantum').checked;
    $('gap').disabled = quantum;
    $('gap-n').textContent = power.toFixed(2);
    const sup = n => String(n).replace(/\d/g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]);
    const rows = [['P-256', 256, '估計數十分鐘到數十天'], ['P-384', 384, '約為 P-256 的 3.6 倍時間']].map(([name, size, time]) => {
      const cost = Math.round(size * power);
      return { name, cost, time, broken: quantum || cost <= 80 };
    });
    $('gap-bars').innerHTML = rows.map(({ name, cost, time, broken }) => `<b>${name}</b><div class="track">
      <div class="${broken ? 'broken' : ''}" style="width:${quantum ? 100 : cost / 1.92}%"></div>
      <span>${quantum ? time : `2${sup(cost)} 步`}</span>${quantum ? '' : `<em style="left:${80 / 1.92}%"></em>`}</div>`).join('');
    const [small, large] = rows;
    $('gap-say').innerHTML = quantum
      ? '<b class="bad">兩條都倒。</b>Shor 演算法專門解這類問題，曲線加大只能稍微拖延。<b>這種機器目前還不存在</b>，時間是論文估算：256 位元曲線從 <a href="https://arxiv.org/abs/2603.28846">18～23 分鐘</a>到<a href="https://www.ionq.com/blog/the-first-full-stack-blueprint-for-breaking-256-bit-elliptic-curve-signatures">每次嘗試約 26 天</a>，看硬體而定；P-384 的運算量約為 <a href="https://arxiv.org/abs/1706.06752">3.6 倍</a>。要趕在機器出現前，換成 ML-DSA 這類後量子演算法。'
      : large.broken ? '<b class="bad">兩條都進入可破解的範圍。</b>'
        : small.broken ? '<b class="bad">P-256 倒了，P-384 還撐著。</b>這段差距就是換到 ES384 買到的安全餘裕。'
          : '兩條都離虛線很遠，目前都算不完。';
  }
  on('gap', 'input', gapDraw);
  on('quantum', 'change', gapDraw);
  gapDraw();

  /* ---------- ECDSA 小曲線 ---------- */
  function sigDraw() {
    const [d, k, z] = ['sig-d', 'sig-k', 'sig-z'].map(id => {
      $(`${id}-n`).textContent = $(id).value;
      return BigInt($(id).value);
    });
    const tampered = $('sig-tamper').checked, seen = tampered ? (z + 1n) % TOY.n : z;
    const Q = steps[Number(d)], { R, r, s, usable } = E.signStep(TOY, d, z, k);
    const item = (text, math) => `<li>${text}<code>${math}</code></li>`;
    $('sig-steps').innerHTML = item('從 G 走 k 步，得到點 R', `R = ${k}·G = ${show(R)}`)
      + item('取 R 的 x 座標', `r = ${r}`)
      + item('把指紋、私鑰和 k 綁在一起', `s = (z + r·d) ÷ k = (${z} + ${r}×${d}) ÷ ${k} = ${s}`)
      + item('送出簽章，k 立刻丟掉', `(r, s) = (${r}, ${s})`);
    if (!usable) {
      $('ver-steps').innerHTML = item('這組數字剛好讓 r 或 s 等於 0', '規則是換一個 k 重簽');
      $('sig-verdict').textContent = '這個 k 不能用，換一個試試。';
      $('sig').innerHTML = board + dot(TOY.G, 'var(--ink)') + tag(TOY.G, 'G');
      return;
    }
    const { u1, u2, X, ok } = E.verifyStep(TOY, Q, seen, r, s);
    $('ver-steps').innerHTML = item('拿到公鑰、訊息指紋和簽章', `Q = ${show(Q)}，z = ${seen}，(r, s) = (${r}, ${s})`)
      + item('都除以 s', `u₁ = z ÷ s = ${u1}，u₂ = r ÷ s = ${u2}`)
      + item('從兩個方向走', `X = ${u1}·G + ${u2}·Q = ${X ? show(X) : '無窮遠點'}`)
      + item('X 的 x 座標等於 r 嗎？', X ? `${X.x} ${ok ? '=' : '≠'} ${r}` : '沒有座標，不成立');
    $('sig-verdict').innerHTML = ok
      ? tampered ? '<span class="bad">剛好碰撞：只有 73 個點的曲線才會這樣。</span>' : '<span class="good">驗證通過：X 和 R 是同一個點。</span>'
      : '<span class="bad">驗證失敗：X 走到別的地方去了。</span>';
    const same = X && X.x === R.x && X.y === R.y;
    $('sig').innerHTML = board + dot(TOY.G, 'var(--ink)') + tag(TOY.G, 'G')
      + dot(Q, 'var(--soft)') + tag(Q, 'Q 公鑰') + dot(R, 'var(--blue)', 1.7)
      + (X ? ring(X, 'var(--red)') : '')
      + (same ? tag(R, 'R = X', 'var(--blue)') : tag(R, 'R', 'var(--blue)') + (X ? tag(X, 'X', 'var(--red)') : ''));
  }
  for (const id of ['sig-d', 'sig-k', 'sig-z', 'sig-tamper']) on(id, 'input', sigDraw);
  sigDraw();

  /* ---------- 重複使用 k ---------- */
  const reuse = { key: E.keyPair(), k: E.randomScalar(), same: true, first: null, second: null };
  const reuseDraw = throttle(() => {
    const signOne = id => E.sign(reuse.key.d, E.utf8($(id).value), reuse.same ? reuse.k : undefined);
    reuse.first = signOne('k-m1');
    reuse.second = signOne('k-m2');
    const [r1, r2] = [reuse.first, reuse.second].map(({ r }) => E.toHex(E.toBytes(r, 48)));
    $('k-r1').innerHTML = r1 === r2 ? `<mark>${r1}</mark>` : r1;
    $('k-r2').innerHTML = r1 === r2 ? `<mark>${r2}</mark>` : r2;
    $('k-hint').innerHTML = $('k-m1').value === $('k-m2').value
      ? '兩則訊息一樣，簽章也一樣，沒有洩漏新資訊。改掉其中一則試試。'
      : r1 === r2 ? '<b class="bad">兩個 r 完全相同。</b>攻擊者一看就知道 k 重複了。'
        : '兩個 r 沒有關聯。RFC 6979 用私鑰和訊息推導 k，訊息不同，k 就不同。';
    $('k-result').innerHTML = '';
  });
  for (const [id, same] of [['k-same', true], ['k-safe', false]]) {
    on(id, 'click', () => { reuse.same = same; press('k-same', same); press('k-safe', !same); reuseDraw(); });
  }
  on('k-m1', 'input', reuseDraw);
  on('k-m2', 'input', reuseDraw);
  on('k-steal', 'click', () => {
    const { first, second, key } = reuse;
    if (first.s === second.s) {
      $('k-result').innerHTML = '<p>兩個簽章相同，等於只有一條方程式，解不出來。</p>';
      return;
    }
    const guess = E.stealPrivateKey(first, second), hex = value => E.toHex(E.toBytes(value, 48));
    const hit = guess === key.d;
    $('k-result').innerHTML = `<label>算出來的值</label><div class="hex">${hex(guess)}</div>
      <label>真正的私鑰</label><div class="hex">${hex(key.d)}</div>
      <p class="verdict ${hit ? 'bad' : 'good'}">${hit ? '完全相同。現在你可以冒名簽任何東西。' : '對不上。k 不同，方程式就解不開。'}</p>`;
  });
  reuseDraw();

  /* ---------- 重複使用 k：在小曲線上逐步解 ---------- */
  function solveDraw() {
    const [d, k] = ['solve-d', 'solve-k'].map(id => {
      $(`${id}-n`).textContent = $(id).value;
      return BigInt($(id).value);
    });
    const { n } = TOY, z1 = 40n, z2 = 50n;
    const one = E.signStep(TOY, d, z1, k), two = E.signStep(TOY, d, z2, k);
    if (!one.usable || !two.usable) {
      $('solve-steps').innerHTML = '<li>這組數字剛好讓 r 或 s 等於 0<code>規則是換一個 k 重簽</code></li>';
      $('solve-say').textContent = '這個 k 不能用，換一個試試。';
      return;
    }
    // 從這裡開始只用公開的 z、r、s，不碰 d 和 k。
    const { r, s: s1 } = one, { s: s2 } = two;
    const zGap = E.mod(z1 - z2, n), sGap = E.mod(s1 - s2, n);
    const foundK = E.mod(zGap * E.inverse(sGap, n), n);
    const top = E.mod(s1 * foundK - z1, n), foundD = E.mod(top * E.inverse(r, n), n);
    const item = (text, ...math) => `<li>${text}${math.map(line => `<code>${line}</code>`).join('')}</li>`;
    $('solve-steps').innerHTML = item('攻擊者看到的兩個簽章，r 相同', `z₁ = ${z1}，r = ${r}，s₁ = ${s1}`, `z₂ = ${z2}，r = ${r}，s₂ = ${s2}`)
      + item('把公式的 ÷ k 移到左邊', 's₁·k = z₁ + r·d', 's₂·k = z₂ + r·d')
      + item('兩條相減，r·d 消失，先得到 k', 'k = (z₁ − z₂) ÷ (s₁ − s₂)', `= (${z1} − ${z2}) ÷ (${s1} − ${s2}) = ${zGap} ÷ ${sGap} = ${foundK}`)
      + item('代回第一條，得到私鑰 d', 'd = (s₁·k − z₁) ÷ r', `= (${s1}×${foundK} − ${z1}) ÷ ${r} = ${top} ÷ ${r} = ${foundD}`);
    $('solve-say').innerHTML = foundK === k && foundD === d
      ? `<span class="bad">算出 d = ${foundD}，和私鑰完全相同。</span>` : '算出來的值和私鑰不同。';
  }
  for (const id of ['solve-d', 'solve-k']) on(id, 'input', solveDraw);
  solveDraw();

  /* ---------- JWT ---------- */
  const jwtKey = E.keyPair(), HEADER = { alg: 'ES384', typ: 'at+jwt', kid: '2026-12-es384' };
  const encode = value => E.base64url(E.utf8(typeof value === 'string' ? value : JSON.stringify(value)));
  const jwt = { der: false, k: undefined, r: 0n, s: 0n };
  const jwtDraw = throttle(() => {
    const input = `${encode(HEADER)}.${encode($('jwt-body').value)}`;
    const signed = E.sign(jwtKey.d, E.utf8(input), jwt.k);
    Object.assign(jwt, { r: signed.r, s: signed.s });
    const [head, body] = input.split('.');
    $('jwt-token').innerHTML = `<span>${head}</span>.<span>${body}</span>.<span>${E.base64url(signed.bytes)}</span>`;
    bytesDraw();
  });
  function bytesDraw() {
    press('fmt-raw', !jwt.der);
    press('fmt-der', jwt.der);
    const box = (count, name = '') => `<i class="${name}"></i>`.repeat(count);
    if (!jwt.der) {
      $('fmt-bytes').innerHTML = box(48) + box(48, 's');
      $('fmt-say').innerHTML = '<b class="n">96</b> bytes：r 佔 48（藍），s 佔 48（黑）。前面的 0 不能省略，所以長度永遠一樣。';
      return;
    }
    const der = E.toDer(jwt.r, jwt.s), rSize = der[3], sSize = der[5 + rSize];
    $('fmt-bytes').innerHTML = box(4, 'x') + box(rSize) + box(2, 'x') + box(sSize, 's');
    $('fmt-say').innerHTML = `<b class="n">${der.length}</b> bytes：多了紅色的格式標記，數字太大時還會補一個 0，所以長度會變。多按幾次「換一個 k 再簽」就看得到。直接放進 JWT 會驗證失敗，要先轉成 96 bytes。`;
  }
  on('jwt-body', 'input', () => { jwt.k = undefined; jwtDraw(); });
  on('fmt-raw', 'click', () => { jwt.der = false; bytesDraw(); });
  on('fmt-der', 'click', () => { jwt.der = true; bytesDraw(); });
  on('fmt-again', 'click', () => { jwt.k = E.randomScalar(); jwtDraw(); });
  jwtDraw();

  /* ---------- 攻擊實驗 ---------- */
  const server = E.keyPair(), mallory = E.keyPair();
  const publicBytes = ({ Q }) => E.concat([4], E.toBytes(Q.x, 48), E.toBytes(Q.y, 48));
  const jwk = ({ Q }) => ({ kty: 'EC', crv: 'P-384', x: E.base64url(E.toBytes(Q.x, 48)), y: E.base64url(E.toBytes(Q.y, 48)) });
  const fromJwk = ({ x, y }) => ({ x: E.toInt(E.fromBase64url(x)), y: E.toInt(E.fromBase64url(y)) });
  const alice = { sub: 'alice', role: 'user' }, admin = { sub: 'alice', role: 'admin' };
  const es384 = (header, body, key) => {
    const input = `${encode(header)}.${encode(body)}`;
    return `${input}.${E.base64url(E.sign(key.d, E.utf8(input)).bytes)}`;
  };
  const good = es384(HEADER, alice, server);

  const attacks = [
    { name: '原本的 token', how: '沒有動手腳，兩邊都應該放行。', make: () => good },
    { name: '偷改內容', how: '把 role 改成 admin，簽章照舊。指紋變了，簽章就對不上。',
      make: () => { const [head, , sig] = good.split('.'); return `${head}.${encode(admin)}.${sig}`; } },
    { name: '宣稱不用簽章', how: '把 alg 改成 none，簽章留空。照單全收的驗證端會直接跳過檢查。',
      make: () => `${encode({ ...HEADER, alg: 'none' })}.${encode(admin)}.` },
    { name: '拿公鑰當密鑰', how: '把 alg 改成 HS384。HMAC 簽章和驗證用同一把密鑰，而你把人人都有的公鑰當成那把密鑰。',
      make: () => {
        const input = `${encode({ ...HEADER, alg: 'HS384' })}.${encode(admin)}`;
        return `${input}.${E.base64url(E.hmac(publicBytes(server), E.utf8(input)))}`;
      } },
    { name: '自帶公鑰', how: '用你自己的私鑰簽名，再把你的公鑰放進標頭，請驗證端用它來檢查。',
      make: () => es384({ ...HEADER, jwk: jwk(mallory) }, admin, mallory) },
    { name: '換一個等價簽章', how: '把 s 換成 n − s。不需要私鑰，數學上同樣成立。',
      make: () => {
        const [head, body, sig] = good.split('.'), bytes = E.fromBase64url(sig);
        const s = P384.n - E.toInt(bytes.subarray(48));
        return `${head}.${body}.${E.base64url(E.concat(bytes.subarray(0, 48), E.toBytes(s, 48)))}`;
      },
      after: '兩邊都放行，因為內容沒有被改，不算偽造。但 token 字串變了：如果撤銷名單記的是整串 token，就會被繞過。請改記 <code>jti</code>。' },
  ];
  const open = token => {
    const [head, body, sig] = token.split('.'), text = part => new TextDecoder().decode(E.fromBase64url(part));
    return { header: JSON.parse(text(head)), body: JSON.parse(text(body)), sig: E.fromBase64url(sig), input: E.utf8(`${head}.${body}`) };
  };

  function naive({ header, input, sig }) {
    if (header.alg === 'none') return [true, 'token 說不用簽章，那就不檢查。'];
    if (header.alg === 'HS384') {
      const expected = E.toHex(E.hmac(publicBytes(server), input));
      return [expected === E.toHex(sig), 'token 說用 HS384，就拿手上的公鑰當密鑰去算，結果相符。'];
    }
    const key = header.jwk ? fromJwk(header.jwk) : server.Q, ok = E.verify(key, input, sig);
    return [ok, ok ? header.jwk ? '用 token 附的公鑰檢查，當然相符。' : '簽章正確。' : '簽章和內容對不上。'];
  }
  function strict({ header, input, sig }) {
    if (header.alg !== 'ES384') return [false, `只接受 ES384，不接受 ${header.alg}。`];
    const ok = E.verify(server.Q, input, sig);
    return [ok, ok ? '用本機的公鑰檢查，簽章正確。' : header.jwk ? '忽略附帶的公鑰，用本機的公鑰檢查，對不上。' : '簽章和內容對不上。'];
  }

  function attack(index) {
    const { how, make, after } = attacks[index], parsed = open(make());
    [...$('atk-list').children].forEach((button, i) => button.setAttribute('aria-pressed', i === index));
    $('atk-how').textContent = how;
    const print = value => escape(JSON.stringify(value, null, 1).replace(/\n\s*/g, ' '));
    $('atk-head').innerHTML = print(parsed.header).replace(/(&#34;(?:none|HS384)&#34;|&#34;jwk&#34;: \{[^}]*\})/, '<mark>$1</mark>');
    $('atk-body').innerHTML = print(parsed.body).replace('&#34;admin&#34;', '<mark>&#34;admin&#34;</mark>');
    const forged = parsed.body.role === 'admin';
    for (const [id, title, [ok, why]] of [
      ['atk-naive', '照 token 說的做', naive(parsed)], ['atk-strict', '照自己的設定做', strict(parsed)],
    ]) {
      const breached = ok && forged;
      $(id).className = `judge ${breached ? 'pass' : 'fair'}`;
      $(id).innerHTML = `<label>${title}</label><p class="verdict ${breached ? 'bad' : 'good'}">${breached ? '被攻破' : ok ? '放行' : '擋下'}</p><p>${why}</p>`;
    }
    if (after) $('atk-how').innerHTML = `${how}${after}`;
  }
  $('atk-list').innerHTML = attacks.map(({ name }, i) => `<button data-i="${i}">${name}</button>`).join('');
  on('atk-list', 'click', event => {
    const button = event.target.closest('button');
    if (button) attack(+button.dataset.i);
  });
  attack(3);

  /* ---------- 代價：examples/cost.rs 的實測值 ---------- */
  const measured = [['ES256', 64, 50], ['ES384', 96, 200], ['ML-DSA-65', 3309, 45]];
  const bars = (title, index, unit, most) => `<h3>${title}</h3>` + measured.map(row => {
    const value = row[index], width = Math.max(.8, value / most * 100);
    return `<div><span>${row[0]}　<b>${value.toLocaleString('en-US')} ${unit}</b></span><div class="track"><div style="width:${width}%"></div></div></div>`;
  }).join('');
  $('cost').innerHTML = bars('簽章大小', 1, 'bytes', 3309) + bars('驗證一次的時間', 2, 'µs', 200)
    + '<p style="font-size:14px;color:var(--soft)">在 AMD Ryzen 5 3600 上以 AWS-LC 實測。用 <code>cargo run --release --example cost</code> 可以在你的機器重跑。</p>';

  /* ---------- 程式碼區塊 ---------- */
  document.querySelectorAll('code[data-src]').forEach(code => {
    const indent = code.textContent.match(/^ */)[0].length;
    const source = code.textContent.replace(new RegExp(`^ {${indent}}`, 'gm'), '');
    code.innerHTML = escape(source).replace(/^(\s*)(\/\/.*)$/gm, '$1<i>$2</i>');
    const button = code.closest('.code').querySelector('button');
    button.addEventListener('click', () => navigator.clipboard.writeText(source)
      .then(() => { button.textContent = '已複製'; }, () => { button.textContent = '無法複製'; })
      .then(() => setTimeout(() => { button.textContent = '複製'; }, 1500)));
  });
}
