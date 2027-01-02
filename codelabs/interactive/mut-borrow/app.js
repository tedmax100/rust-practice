/* &mut 互動圖解的畫面邏輯。借用判斷和範例程式都來自 borrow.js。 */
{
  'use strict';
  const B = globalThis.Borrow, { PHASE, SCOPE, SPLIT, FIELD } = B.PROGRAMS;
  const $ = id => document.getElementById(id);
  const on = (id, type, run) => $(id).addEventListener(type, run);
  const escape = text => String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const code = text => `<code>${escape(text)}</code>`;
  const press = (id, state) => $(id).setAttribute('aria-pressed', state);
  const use = (id, x, y, width, height) => `<use href="#${id}" x="${x}" y="${y}" width="${width}" height="${height}"/>`;
  const arrow = (d, color = 'var(--blue)') =>
    `<path d="${d}" fill="none" stroke="${color}" stroke-width="3.5" marker-end="url(#tip)"/>`;

  /* ---------- 程式加上借用範圍 ---------- */
  const sign = ({ mut }) => mut ? '&mut' : '&';

  function explain({ line, held, want }, { lines }) {
    const until = held.to === lines.length ? '離開作用域執行 Drop 時還會用到'
      : held.name === '走訪' ? '下一圈還要繼續走' : `第 ${held.to + 1} 行還要用`;
    return `第 ${line + 1} 行要對 ${code(want.place)} 取得 ${code(sign(want))}，`
      + `但第 ${held.from + 1} 行借出去的 ${code(held.name)}（${code(sign(held))}）還沒歸還：${until}。`;
  }

  function lanes({ lines }, { live, errors }, buttons) {
    const rows = lines.length + (live.some(({ to }) => to === lines.length) ? 1 : 0);
    const touches = lines.flatMap(({ touch }, i) => touch ? [{ ...touch, i }] : []);
    const bars = live.map(({ name, mut, from, to }, column) =>
      `<span style="grid-area:1/${column + 1}">${escape(name)}</span>`
      + `<i class="${mut ? 'mut' : ''}" style="grid-area:${from + 2}/${column + 1}/${to + 3}"></i>`).join('');
    const column = live.length + 1;
    const dots = touches.map(({ mut, i }) =>
      `<i class="once ${mut ? 'mut' : ''}" style="grid-area:${i + 2}/${column}"></i>`).join('');
    const end = rows > lines.length ? `<div>${buttons ? '' : `<b>${rows}</b>`}}  ← main 結束，這裡執行 Drop</div>` : '';
    return `<div class="lanes"><div class="gutter" aria-hidden="true" style="grid-template-rows:repeat(${rows + 1},var(--h))">
      ${bars}${touches.length ? `<span style="grid-area:1/${column}">當行</span>${dots}` : ''}</div>
      <div class="src" tabindex="0" role="group" aria-label="程式碼"><div class="head">${buttons ? '用箭頭調換順序' : '程式'}</div>${lines.map(({ code: text }, i) =>
        `<div class="${errors.some(({ line }) => line === i) ? 'wrong' : ''}"><b>${i + 1}</b>${buttons ? `<em>${buttons(i)}</em>` : ''}<span>${escape(text)}</span></div>`).join('')}${end}</div></div>`;
  }

  /** 在 `box` 畫出一支程式。回傳檢查結果。 */
  function show(box, program, buttons) {
    const result = B.check(program.lines), [first] = result.errors;
    const link = `https://play.rust-lang.org/?version=stable&edition=2024&code=${encodeURIComponent(B.toRust(program))}`;
    if (!box.children.length) box.innerHTML = '<div></div><div aria-live="polite"></div><p></p>';
    const [view, verdict, play] = box.children;
    view.innerHTML = lanes(program, result, buttons);
    verdict.className = first ? 'verdict no' : 'verdict';
    verdict.innerHTML = first
      ? `<strong>編譯不過：${first.code}</strong><code>${escape(first.message)}</code><p>${explain(first, program)}</p>`
      : `<strong>編譯通過</strong>${program.out ? `<p>印出 ${program.out.split('\n').map(code).join('、')}</p>` : ''}`;
    play.innerHTML = `<a href="${escape(link)}" target="_blank" rel="noopener">在 Rust Playground 執行這一段</a>`;
    return result;
  }

  /** 幾支程式用按鈕切換。 */
  function tabs(id, choices, changed = () => {}) {
    const row = document.createElement('div'), box = document.createElement('div');
    row.className = 'row';
    box.className = 'lab';
    $(id).append(row, box);
    const pick = index => {
      row.innerHTML = choices.map(([label], i) =>
        `<button data-i="${i}" aria-pressed="${i === index}">${escape(label)}</button>`).join('');
      show(box, choices[index][1]);
      changed(choices[index][2] ?? '');
    };
    row.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      pick(+button.dataset.i);
      row.children[button.dataset.i].focus();
    });
    pick(0);
  }

  /* ---------- 首屏 ---------- */
  const hero = { held: [{ place: 'data', mut: true }], refused: null };
  function heroDraw(say) {
    const { held, refused } = hero, shown = refused ? [...held, refused] : held;
    const gap = 560 / Math.max(shown.length, 1);
    const cells = [1, 2, 3, 4, 5].map((n, i) => `<rect x="${55 + i * 90}" y="236" width="90" height="84" fill="#1622b0" stroke="#fff" stroke-width="3"/>
      <text class="m" x="${100 + i * 90}" y="289" font-size="30" text-anchor="middle">${n}</text>`).join('');
    const people = shown.map((borrow, i) => {
      const x = gap * (i + .5), no = borrow === refused, size = Math.min(1, gap / 130);
      const target = 100 + 360 * (shown.length === 1 ? .5 : i / (shown.length - 1));
      const picture = borrow.mut ? use('key', x - 62 * size, 52, 124 * size, 53) : use('eye', x - 45 * size, 44, 90 * size, 60);
      return `<g color="${borrow.mut ? '#14110f' : '#fff'}" opacity="${no ? .55 : 1}">${picture}</g>
        <text class="m" x="${x}" y="30" font-size="${size < .8 ? 17 : 21}" text-anchor="middle">${borrow.mut ? '&amp;mut' : '&amp;'}</text>
        ${no ? `<path d="M${x - 22} 128l44 44m0-44l-44 44" stroke="#fff" stroke-width="9" stroke-linecap="round"/>`
          : `<path d="M${x} 118L${target} 226" stroke="${borrow.mut ? '#ffc21a' : '#fff'}" stroke-width="${borrow.mut ? 6 : 3}" marker-end="url(#tip)"/>`}`;
    }).join('');
    $('hero').innerHTML = `${people}${cells}<text class="m" x="55" y="350" font-size="22">data</text>`;
    if (say) $('hero-say').innerHTML = say;
  }
  function heroAsk(mut) {
    const want = { place: 'data', mut };
    const problem = hero.held.map(held => B.conflict(held, want)).find(Boolean);
    hero.refused = problem ? want : null;
    if (problem) return heroDraw(`<b>編譯器拒絕：${problem.code}</b><br>${code(problem.message)}`);
    if (hero.held.length >= 6) return heroDraw('<code>&amp;</code> 要借幾個都可以，只是這張圖畫不下了。');
    hero.held.push(want);
    return heroDraw(mut ? '鑰匙只有一把，現在在你手上。別人要等你歸還。'
      : `現在有 ${hero.held.length} 個人在看。大家都只讀，所以可以同時存在。`);
  }
  on('hero-read', 'click', () => heroAsk(false));
  on('hero-write', 'click', () => heroAsk(true));
  on('hero-back', 'click', () => {
    Object.assign(hero, { held: [], refused: null });
    heroDraw('全部歸還了。現在可以借出很多個 <code>&amp;</code>，或剛好一個 <code>&amp;mut</code>。');
  });
  heroDraw('<code>&amp;mut</code> 已經借出去了。現在再借一個 <code>&amp;</code> 看看。');

  /* ---------- 為什麼：Go 的 append ---------- */
  const why = { capacity: 3, step: 1 };
  const whyLines = () => [`data := make([]int, 3, ${why.capacity})`, 'copy(data, []int{1, 2, 3})', 'view := data',
    'data = append(data, 4)', 'data[0] = 9', 'fmt.Println(view[0])'];
  function whyDraw() {
    const { capacity, step } = why, end = B.goAppend(capacity), lines = whyLines();
    $('why-code').innerHTML = lines.map((text, i) => i === step ? `<span class="now">${escape(text)}</span>` : escape(text)).join('\n');
    const appended = step >= 3, written = step >= 4, moved = appended && end.moved;
    const block = (y, values, slots, label, dim) => `<g opacity="${dim ? .6 : 1}"><text x="170" y="${y - 12}" font-size="20">${label}</text>${
      Array.from({ length: slots }, (_, i) => `<rect x="${170 + i * 80}" y="${y}" width="80" height="62" fill="var(--grey)" stroke="var(--ink)" stroke-width="2.5" ${values[i] === undefined ? 'stroke-dasharray="6 5"' : ''}/>
        <text class="m" x="${210 + i * 80}" y="${y + 40}" font-size="24" text-anchor="middle" ${values[i] === 9 ? 'style="fill:var(--red);font-weight:700"' : ''}>${values[i] ?? ''}</text>`).join('')}</g>`;
    const first = step < 1 ? [0, 0, 0] : [1, 2, 3];
    const shared = [...first, ...(appended && !moved ? [4] : [])];
    if (written && !moved) shared[0] = 9;
    const fresh = [written ? 9 : 1, 2, 3, 4];
    $('why-map').innerHTML = block(54, shared, capacity, moved ? '舊的記憶體，只剩 view 在用' : '記憶體')
      + (moved ? block(204, fresh, 4, '新的記憶體，append 複製過來的') : '')
      + `<text class="m" x="20" y="${moved ? 242 : 78}" font-size="20">data</text>${arrow(moved ? 'M78 235H160' : 'M78 71H160')}`
      + (step >= 2 ? `<text class="m" x="20" y="112" font-size="20">view</text>${arrow('M78 105H160', 'var(--soft)')}` : '');
    $('why-say').innerHTML = [
      '建立一個長度 3 的 slice。',
      '放進 1、2、3。',
      '<code>view</code> 和 <code>data</code> 指向同一塊記憶體。',
      moved ? '滿了，所以 <code>append</code> 搬到新的記憶體。<code>view</code> 還留在舊的那塊。' : '還有空位，所以 <code>append</code> 直接寫在原地。兩個變數仍然共用。',
      moved ? '只改到新的那塊，<code>view</code> 不知道。' : '<code>view</code> 看到的也跟著變了。',
      `印出 <b class="bad">${end.view[0]}</b>。${moved ? '換成容量 4，同一段程式會印出 9。' : '換成容量 3，同一段程式會印出 1。'}`,
    ][step];
    $('why-next').disabled = step === lines.length - 1;
    for (const n of [3, 4]) press(`cap-${n}`, n === capacity);
  }
  for (const n of [3, 4]) on(`cap-${n}`, 'click', () => { why.capacity = n; whyDraw(); });
  on('why-next', 'click', () => { why.step++; whyDraw(); });
  on('why-reset', 'click', () => { why.step = 0; whyDraw(); });
  why.step = 3;
  whyDraw();

  /* ---------- 排順序 ---------- */
  let order = ['view', 'writer', 'print', 'push'];
  const solved = new Set();
  function puzzleDraw() {
    const allowed = i => i >= 0 && i + 1 < order.length && B.canSwap(order[i], order[i + 1]);
    const { errors } = show($('puzzle'), B.puzzle(order), i => i === 0 ? '' : ['↑', '↓'].map((mark, down) =>
      `<button data-i="${i - 1}" data-down="${down}" aria-label="把第 ${i + 1} 行${down ? '往下' : '往上'}移" ${allowed(i - 2 + down) ? '' : 'disabled'}>${mark}</button>`).join(''));
    if (!errors.length) solved.add(order[0]);
    $('puzzle-say').innerHTML = errors.length
      ? '提示：讓兩條長條不要同時出現在同一行。灰掉的箭頭表示那一行用到上一行的變數，不能對調。'
      : solved.size === 2 ? '兩種都找到了。先看再改，印出舊的內容；先改再看，印出新的內容。你得自己決定要哪一種，這正是 Go 那段程式沒有逼你想清楚的事。'
        : '找到一種了：兩段借用前後錯開。另一種順序也可以，試試看。';
  }
  on('puzzle', 'click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const from = +button.dataset.i, to = from + (+button.dataset.down ? 1 : -1);
    [order[from], order[to]] = [order[to], order[from]];
    puzzleDraw();
    const moved = [...$('puzzle').querySelectorAll(`button[data-i="${to}"]`)];
    (moved.find(b => b.dataset.down === button.dataset.down && !b.disabled) ?? moved.find(b => !b.disabled))?.focus();
  });
  puzzleDraw();

  /* ---------- 先讀再寫 ---------- */
  const numbers = [3, 8, 2, 7, 1];
  function phaseDraw() {
    const { found, looked, result } = B.readThenWrite(numbers);
    $('phase-cells').innerHTML = numbers.map((n, i) => `<button data-i="${i}" aria-label="第 ${i + 1} 個數字，${n}">${n}</button>`).join('');
    const row = (y, values, mark) => values.map((n, i) => {
      const [fill, stroke] = mark(i);
      return `<rect x="${130 + i * 62}" y="${y}" width="62" height="54" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/>
        <text class="m" x="${161 + i * 62}" y="${y + 35}" font-size="21" text-anchor="middle" ${fill === '#ffc21a' ? 'style="fill:#14110f"' : ''}>${n}</text>`;
    }).join('');
    $('phase-map').innerHTML = `
      <g color="var(--blue)">${use('eye', 24, 34, 72, 48)}</g><g>${use('pen', 34, 158, 52, 52)}</g>
      <text x="130" y="22" font-size="20">讀：any() 看了 ${looked} 個${found ? '就停' : ''}，found = ${found}</text>
      ${row(32, numbers, i => i < looked ? ['var(--bg)', 'var(--blue)'] : ['var(--grey)', 'var(--line)'])}
      ${arrow('M285 96V128')}
      <text x="130" y="150" font-size="20">${found ? '寫：push(0)' : '不用寫'}</text>
      ${row(160, result, i => i >= numbers.length ? ['#ffc21a', 'var(--ink)'] : ['var(--grey)', 'var(--line)'])}`;
    $('phase-say').innerHTML = found
      ? '「讀」在得到 <code>found</code> 的那一刻就結束了，所以後面能放心地寫。'
      : '沒有大於 5 的數字。不過「邊走邊改」的版本<b>還是編譯不過</b>，因為編譯器檢查的是程式碼，不是這次的資料。';
  }
  on('phase-cells', 'click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const i = +button.dataset.i;
    numbers[i] += numbers[i] > 5 ? -5 : 5;
    phaseDraw();
    $('phase-cells').children[i].focus();
  });
  phaseDraw();
  tabs('phase-lab', [['邊走邊改', PHASE.mixed], ['先讀，再寫', PHASE.phased], ['先收集，再一次加', PHASE.collected]]);

  /* ---------- 借用何時結束 ---------- */
  tabs('scope-lab', [['加大括號', SCOPE.braces], ['不加大括號', SCOPE.plain], ['後面還要用', SCOPE.late],
    ['有 Drop，不加', SCOPE.drain], ['有 Drop，加', SCOPE.drained]]);

  /* ---------- 切成兩塊 ---------- */
  const START = [1, 2, 3, 4, 5, 6];
  const split = { values: [...START], writes: [] };
  function splitDraw(say) {
    const mid = +$('split-mid').value, broken = mid > START.length;
    $('split-n').textContent = mid;
    $('split-cells').innerHTML = split.values.map((n, i) => `<button data-i="${i}" class="${broken ? '' : i < mid ? 'left' : 'right'}" ${broken ? 'disabled' : ''}
      aria-label="${broken ? '' : i < mid ? `left[${i}]` : `right[${i - mid}]`}，值是 ${n}">${n}</button>`).join('');
    $('split-code').textContent = [`let mut data = [${START.join(', ')}];`, `let (left, right) = data.split_at_mut(${mid});`,
      ...split.writes].join('\n');
    $('split-say').innerHTML = say ?? (broken ? '<b class="bad">執行時 panic：mid &gt; len。</b>只有 6 個元素，不能切在 7。想自己處理這種情況，就用 <code>split_at_mut_checked</code>，它會回傳 <code>Option</code>。'
      : mid === 0 ? '切在 0：<code>left</code> 是空的，全部都在 <code>right</code>。'
        : mid === START.length ? '切在最後面：<code>right</code> 是空的。這是合法的。'
          : `黃底是 <code>left</code>，有 ${mid} 個。黑底是 <code>right</code>，有 ${START.length - mid} 個。`);
  }
  on('split-mid', 'input', () => { Object.assign(split, { values: [...START], writes: [] }); splitDraw(); });
  on('split-cells', 'click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const i = +button.dataset.i, mid = +$('split-mid').value;
    const name = i < mid ? `left[${i}]` : `right[${i - mid}]`, value = START[i] * 10;
    const text = `${name} = ${value};`;
    if (!split.writes.includes(text)) split.writes.push(text);
    split.values[i] = value;
    splitDraw(i < mid ? `改了 <code>${name}</code>，也就是 <code>data[${i}]</code>。`
      : `改了 <code>${name}</code>，也就是 <code>data[${i}]</code>。<code>right</code> 的索引從 0 重新算起。`);
    $('split-cells').children[i].focus();
  });
  splitDraw();
  tabs('split-lab', [
    ['直接用索引', SPLIT.index, '0 和 2 明明不同，為什麼不行？因為編譯器只記得「<code>data</code> 被借走了」，不會去比較索引的值。'],
    ['split_at_mut', SPLIT.split, '一次借用，得到兩個保證不重疊的 slice。要切成很多等長的小塊，就用 <code>chunks_mut</code>。'],
    ['get_disjoint_mut', SPLIT.disjoint, 'Rust 1.86 起可以直接給幾個索引。它在執行時檢查，索引重複或超出範圍就回傳 <code>Err</code>。'],
  ], note => { $('split-note').innerHTML = note; });

  /* ---------- 只借欄位 ---------- */
  for (const [id, value] of [['field-a', '&mut stats.rx'], ['field-b', '&mut stats.tx']]) {
    $(id).innerHTML = Object.keys(B.ACCESS).map(name => `<option>${escape(name)}</option>`).join('');
    $(id).value = value;
    on(id, 'change', fieldDraw);
  }
  function fieldDraw() {
    const picks = [$('field-a').value, $('field-b').value], [a, b] = picks.map(name => B.ACCESS[name]);
    const { errors } = show($('field-pick'), B.fields(...picks));
    const mark = ({ place, mut }, x, name) => {
      const [y, height] = { stats: [16, 188], 'stats.rx': [62, 56], 'stats.tx': [134, 56] }[place];
      const left = x < 260, edge = left ? 168 : 352, middle = y + height / 2;
      return `<text class="m" x="${x}" y="${middle - 26}" font-size="22" text-anchor="middle">${name}</text>
        <g color="${mut ? 'var(--ink)' : 'var(--blue)'}">${mut ? use('key', x - 36, middle - 16, 72, 32) : use('eye', x - 30, middle - 18, 60, 40)}</g>
        ${arrow(left ? `M${x + 42} ${middle}H${edge - 8}` : `M${x - 42} ${middle}H${edge + 8}`, errors.length ? 'var(--red)' : 'var(--blue)')}
        <rect x="${left ? 162 : 168}" y="${y + (left ? 0 : 6)}" width="${left ? 196 : 184}" height="${height - (left ? 0 : 12)}" rx="6" fill="none" stroke="${errors.length ? 'var(--red)' : mut ? '#c48a00' : 'var(--blue)'}" stroke-width="4"/>`;
    };
    const box = (y, name) => `<rect x="180" y="${y}" width="160" height="36" fill="var(--bg)" stroke="var(--line)" stroke-width="2"/><text class="m" x="260" y="${y + 25}" font-size="19" text-anchor="middle">${name}</text>`;
    $('field-map').innerHTML = `<rect x="162" y="16" width="196" height="188" rx="6" fill="var(--grey)"/><text class="m" x="260" y="46" font-size="18" text-anchor="middle">stats</text>
      ${box(72, 'rx')}${box(144, 'tx')}${mark(a, 72, 'a')}${mark(b, 448, 'b')}`;
    const method = picks.find(name => name.includes('('));
    $('field-say').innerHTML = (errors.length ? '兩個範圍重疊，而且有人要寫，所以不行。'
      : a.place === b.place || a.place === 'stats' || b.place === 'stats' ? '範圍重疊，但兩邊都只是讀，所以可以。' : '兩個範圍沒有重疊，所以可以同時存在。')
      + (method ? ` ${code(method)} 雖然只回傳 <code>rx</code>，簽名卻是 <code>${method.includes('mut') ? '&amp;mut ' : '&amp;'}self</code>，所以借走整個 <code>stats</code>。` : '');
  }
  fieldDraw();
  tabs('field-lab', [['借整個 stats', FIELD.whole], ['只借 rx', FIELD.part]]);
}
