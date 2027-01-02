/* 互動圖解的畫面邏輯。所有結果都由 model.js 計算。 */
{
  'use strict';
  const D = globalThis.Diagrams;
  const $ = id => document.getElementById(id);
  const on = (id, type, run) => $(id).addEventListener(type, run);
  const escape = text => String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const code = text => `<code>${escape(text)}</code>`;
  const minus = n => String(n).replace('-', '−');

  /** 單選按鈕。choices 是 [值, 顯示文字]。 */
  function choose(id, choices, value, run, mono = true) {
    const draw = now => {
      $(id).innerHTML = choices.map(([key, label], i) =>
        `<button class="${mono ? 'm' : ''}" data-i="${i}" aria-pressed="${key === now}">${escape(label)}</button>`).join('');
    };
    draw(value);
    on(id, 'click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      const { i } = button.dataset;
      draw(choices[i][0]);
      $(id).children[i].focus();
      run(choices[i][0]);
    });
  }
  const source = (lines, mark = {}) => lines.map((line, i) => `<span class="${mark[i] ?? ''}">${escape(line) || ' '}</span>`).join('\n');
  const verdict = (id, ok, title, body = '') => {
    $(id).innerHTML = `<div class="verdict ${ok ? '' : 'no'}"><strong>${title}</strong>${body}</div>`;
  };
  const playground = program => `<p><a href="https://play.rust-lang.org/?version=stable&amp;edition=2024&amp;code=${encodeURIComponent(program)}" target="_blank" rel="noopener">在 Rust Playground 執行</a></p>`;
  const compiled = (id, { error, out, program }) => verdict(id, !error, error ? `編譯不過：${error.code}` : '編譯通過',
    (error ? code(error.message) : out ? `<p>印出 ${out.split('\n').map(code).join('、')}</p>` : '') + playground(program));

  /* ---------- 所有權 ---------- */
  const move = { type: 'String', op: 'assign' };
  const moveOps = Object.entries(D.MOVE_OPS);
  function moveDraw() {
    const { type, op } = move, result = D.ownership(type, op);
    $('move-code').innerHTML = source(result.lines, result.error ? { [result.error.line]: 'wrong' } : {});
    compiled('move-verdict', result);
    const { copy, moved, named } = result, other = named ? 'b' : op === 'pass' ? 'consume' : 'look', x = 20;
    const box = (y, name, text, dead) => `<g opacity="${dead ? .45 : 1}"><rect x="${x}" y="${y}" width="190" height="76" rx="4" fill="var(--grey)" stroke="var(--ink)" stroke-width="2.5" ${dead ? 'stroke-dasharray="7 6"' : ''}/>
      <text class="m" x="${x + 14}" y="${y + 30}" font-size="20" font-weight="700">${name}</text><text class="m" x="${x + 14}" y="${y + 58}" font-size="17">${text}</text></g>
      ${dead ? `<path d="M${x + 150} ${y + 14}l24 24m0-24l-24 24" stroke="var(--red)" stroke-width="5" stroke-linecap="round"/>` : ''}`;
    const heap = (y, owner) => `<rect x="330" y="${y}" width="170" height="76" rx="4" fill="var(--key)" stroke="var(--ink)" stroke-width="2.5"/>
      <text class="m" x="415" y="${y + 34}" font-size="21" text-anchor="middle" style="fill:#14110f">"hi"</text><text x="415" y="${y + 61}" font-size="16" text-anchor="middle" style="fill:#14110f">由 ${owner} 釋放</text>`;
    const arrow = (y1, y2, soft) => `<path d="M214 ${y1}L322 ${y2}" stroke="${soft ? 'var(--soft)' : 'var(--blue)'}" stroke-width="3.5" ${soft ? 'stroke-dasharray="7 6"' : ''} marker-end="url(#tip)"/>`;
    const borrowed = op === 'borrow' || op === 'lend';
    $('move-map').innerHTML = copy
      ? box(20, 'a', '7') + box(160, other, borrowed ? '指向 a' : '7') + (borrowed ? '<path d="M115 156V102" stroke="var(--soft)" stroke-width="3.5" stroke-dasharray="7 6" marker-end="url(#tip)"/>' : '')
      : box(20, 'a', moved ? '已經搬走' : '指標、長度、容量', moved) + box(160, other, borrowed ? '借用 a' : '指標、長度、容量')
        + (op === 'clone' ? heap(20, 'a') + arrow(58, 58) + heap(160, 'b') + arrow(198, 198)
          : moved ? heap(90, other) + arrow(198, 138) : heap(20, 'a') + arrow(58, 58) + '<path d="M115 156V102" stroke="var(--soft)" stroke-width="3.5" stroke-dasharray="7 6" marker-end="url(#tip)"/>');
    $('move-say').innerHTML = copy && !borrowed ? '<code>i32</code> 是 <code>Copy</code> 型別：直接複製一份數字，兩邊各自獨立，沒有東西需要釋放。'
      : borrowed ? '只是借來看。擁有者還是 <code>a</code>，用完自動歸還。'
        : op === 'clone' ? '真的複製了一份文字，所以有兩個擁有者，各自釋放自己那份。'
          : `文字沒有被複製，只是換了擁有者。如果 <code>a</code> 和 <code>${other}</code> 都算擁有者，同一塊記憶體就會被釋放兩次。Go 靠 GC 避免這件事，Rust 靠這條規則。`;
  }
  choose('move-type', Object.keys(D.MOVE_TYPES).map(type => [type, type]), move.type, type => { move.type = type; moveDraw(); });
  choose('move-op', moveOps, move.op, op => { move.op = op; moveDraw(); });
  moveDraw();

  /* ---------- UTF-8 ---------- */
  function utf8Draw() {
    const text = $('utf8-text').value, { length } = D.utf8(text, 0, 0);
    for (const id of ['utf8-from', 'utf8-to']) $(id).max = length;
    const from = +$('utf8-from').value, to = +$('utf8-to').value;
    const { chars, slice, badEdge } = D.utf8(text, from, to);
    $('utf8-from-n').textContent = from;
    $('utf8-to-n').textContent = to;
    $('utf8-bytes').innerHTML = chars.map(({ char, start, bytes }) => `<div class="glyph"><b>${char === ' ' ? '␣' : char === '\u200d' ? 'ZWJ' : escape(char)}</b><div>${bytes.map((byte, i) => {
      const at = start + i, cut = i > 0 && (at === from || at === to);
      return `<span class="byte ${at >= from && at < to ? 'in' : ''} ${cut ? 'cut' : ''}">${byte.toString(16).toUpperCase().padStart(2, '0')}<small>${at}</small></span>`;
    }).join('')}</div></div>`).join('');
    const seen = globalThis.Intl?.Segmenter ? [...new Intl.Segmenter('zh-TW').segment(text)].length : null;
    $('utf8-count').innerHTML = `<code>len()</code> 是 <b class="n">${length}</b>，<code>chars().count()</code> 是 <b class="n">${chars.length}</b>${seen === null ? '' : `，眼睛看到 <b class="n">${seen}</b> 個字`}。`;
    const range = `${from}..${to}`;
    if (slice !== null) verdict('utf8-verdict', true, `text.get(${range})`, `<p>得到 ${code(`Some(${JSON.stringify(slice)})`)}</p>`);
    else verdict('utf8-verdict', false, `text.get(${range})`, `<p>得到 <code>None</code>。${badEdge === null ? '起點在終點後面。' : `第 ${badEdge} 個 byte 在一個字的中間。`}改寫成 ${code(`&text[${range}]`)} 則會在執行時 panic。</p>`);
  }
  for (const id of ['utf8-text', 'utf8-from', 'utf8-to']) on(id, 'input', utf8Draw);
  on('utf8-family', 'click', () => { $('utf8-text').value = '👨‍👩‍👧'; utf8Draw(); $('utf8-from').value = 0; $('utf8-to').value = 4; utf8Draw(); });
  utf8Draw();

  /* ---------- ? ---------- */
  const portLines = D.PORT.split('\n'), stops = [1, 2, 4];
  function portDraw() {
    const line = $('port-text').value, { stop, error, port } = D.openPort(line), last = stop === null ? 6 : stops[stop];
    const mark = Object.fromEntries(portLines.map((_, i) => [i, i === last ? (error ? 'wrong' : 'now') : i > last && i < 7 ? 'past' : '']));
    if (stop === null) Object.assign(mark, { 4: 'past' });
    $('port-code').innerHTML = source(portLines, mark);
    if (error) verdict('port-verdict', false, `Err("${error}")`, `<p>第 ${last + 1} 行就離開了，後面淡掉的程式不會執行。</p>`);
    else verdict('port-verdict', true, `Ok(${port})`, '<p>每一關都通過，走到最後一行。</p>');
    $('port-go').innerHTML = stop === 2 ? '這一關沒有用 <code>?</code>，而是自己寫 <code>return Err(…)</code>。兩種寫法都會提早離開。'
      : '在 Go 裡，每個 <code>?</code> 都要寫成 <code>if err != nil { return 0, err }</code>。';
  }
  $('port-try').innerHTML = ['port=8080', 'port=http', '8080', 'port=70000', 'port=80'].map(text => `<button class="m">${text}</button>`).join('');
  on('port-try', 'click', event => { if (event.target.closest('button')) { $('port-text').value = event.target.textContent; portDraw(); } });
  on('port-text', 'input', portDraw);
  portDraw();

  /* ---------- 迭代器 ---------- */
  const NUMBERS = [1, 2, 3, 4, 5, 6], iter = { take: 2, consume: true, at: 3 };
  function iterDraw() {
    const { take, consume } = iter, { events, out } = D.pipeline(NUMBERS, take, consume);
    iter.at = Math.min(iter.at, events.length);
    const seen = events.slice(0, iter.at), now = seen.at(-1), full = iter.at === events.length;
    $('iter-code').innerHTML = source(D.pipelineCode(take, consume));
    const cell = (text, kind) => `<div class="${kind}">${text}</div>`;
    $('iter-pipe').innerHTML = ['元素', 'filter', 'map', '結果'].map(name => cell(name, 'h')).join('') + NUMBERS.map(n => {
      const filter = seen.find(e => e.step === 'filter' && e.n === n), map = seen.find(e => e.step === 'map' && e.n === n);
      const is = step => now?.step === step && now.n === n ? 'run' : '';
      return cell(n, filter ? '' : 'not') + cell(filter ? (filter.pass ? '留下' : '丟掉') : '', is('filter') || (filter && !filter.pass ? 'drop' : ''))
        + cell(map ? `${n} × ${n}` : '', is('map')) + cell(map ? n * n : '', map ? 'out' : '');
    }).join('');
    $('iter-next').disabled = $('iter-all').disabled = full;
    $('iter-say').innerHTML = !consume ? '沒有 <code>collect</code>，所以<b>一步都不會執行</b>。編譯器會警告：iterators are lazy and do nothing unless consumed。'
      : !full ? (now ? `第 ${iter.at} 步：對 ${now.n} 執行 <code>${now.step}</code>。${now.step === 'filter' && now.pass ? '留下來的元素馬上進到 <code>map</code>，不等其他元素。' : ''}` : '還沒開始。<code>collect</code> 會開始一個一個要元素。')
        : `總共 ${events.length} 步，得到 ${code(`[${out.join(', ')}]`)}。${events.length < 9 ? `已經拿到 ${take} 個，所以後面的元素連看都沒看。` : '六個元素都看過了。'}`;
  }
  choose('iter-take', [[1, 'take(1)'], [2, 'take(2)'], [3, 'take(3)'], [Infinity, '全部']], iter.take, take => { Object.assign(iter, { take, at: 0 }); iterDraw(); });
  choose('iter-end', [[true, '有 .collect()'], [false, '沒有 .collect()']], iter.consume, consume => { Object.assign(iter, { consume, at: 0 }); iterDraw(); });
  on('iter-next', 'click', () => { iter.at++; iterDraw(); });
  on('iter-all', 'click', () => { iter.at = Infinity; iterDraw(); });
  on('iter-reset', 'click', () => { iter.at = 0; iterDraw(); });
  iterDraw();

  /* ---------- 閉包 ---------- */
  const shut = { body: 'change', bound: 'Fn' };
  function closureDraw() {
    const result = D.closure(shut.body, shut.bound), lines = result.program.trimEnd().split('\n');
    $('closure-code').innerHTML = source(lines, result.error ? { [lines.findIndex(line => line.includes('call(||'))]: 'wrong' } : {});
    compiled('closure-verdict', result);
    const rings = [['FnOnce', '至少能呼叫一次', 10, 10, 500, 280], ['FnMut', '能呼叫很多次，可以改東西', 40, 78, 440, 196], ['Fn', '能呼叫很多次，什麼都不改', 70, 146, 380, 112]];
    const spot = { Fn: 226, FnMut: 124, FnOnce: 56 }[result.is];
    $('closure-map').innerHTML = rings.map(([name, note, x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${name === shut.bound ? 'var(--key)' : 'var(--bg)'}" stroke="var(--ink)" stroke-width="${name === shut.bound ? 4 : 2}"/>
      <text class="m" x="${x + 16}" y="${y + 29}" font-size="19" font-weight="700" ${name === shut.bound ? 'style="fill:#14110f"' : ''}>${name}</text><text x="${x + 104}" y="${y + 28}" font-size="16" ${name === shut.bound ? 'style="fill:#14110f"' : ''}>${note}</text>`).join('')
      + `<circle cx="428" cy="${spot}" r="13" fill="${result.fits ? 'var(--field)' : '#d1290f'}" stroke="#fff" stroke-width="3"/>`;
    const inner = { Fn: '只讀外面的變數', FnMut: '會修改外面的變數', FnOnce: '把外面的變數用掉了' }[result.is];
    $('closure-say').innerHTML = `黃色是函式要求的範圍，圓點是這個閉包。它${inner}，最多只做得到 <code>${result.is}</code>。${result.fits ? '圓點在範圍裡，所以可以傳進去。' : '圓點在範圍外，所以傳不進去。'}`;
  }
  choose('closure-body', Object.entries(D.BODIES).map(([key, body]) => [key, body.code]), shut.body, body => { shut.body = body; closureDraw(); });
  choose('closure-bound', ['FnOnce', 'FnMut', 'Fn'].map(name => [name, `impl ${name}()`]), shut.bound, bound => { shut.bound = bound; closureDraw(); });
  closureDraw();

  /* ---------- 轉型 ---------- */
  const number = { type: 'u8' };
  function castDraw() {
    const value = +$('cast-value').value, { type } = number, { bits, low, high, as, fits, clamped } = D.cast(value, type);
    const word = (BigInt.asUintN(32, BigInt(value))).toString(2).padStart(32, '0').slice(8), lost = 24 - bits;
    $('cast-n').textContent = minus(value);
    $('cast-bits').innerHTML = Array.from(word, (bit, i) => `<rect x="${4 + i * 21.4}" y="34" width="19" height="34" fill="${i < lost ? 'var(--grey)' : 'var(--key)'}" stroke="${i < lost ? 'var(--line)' : 'var(--ink)'}" stroke-width="1.5"/>
      <text class="m" x="${13.5 + i * 21.4}" y="57" font-size="16" text-anchor="middle" style="fill:${i < lost ? 'var(--soft)' : '#14110f'}">${bit}</text>`).join('')
      + `<text x="4" y="22" font-size="17" style="fill:var(--soft)">丟掉</text><text x="${4 + lost * 21.4}" y="22" font-size="17">留下 ${bits} 位元</text><text x="4" y="96" font-size="16" style="fill:var(--soft)">只畫出最後 24 位元，前面 8 個也會丟掉。</text>`;
    const row = (name, result, note, bad) => `<tr><td>${code(name)}</td><td class="${bad ? 'bad' : ''}" style="white-space:nowrap">${code(minus(result))}</td><td>${note}</td></tr>`;
    const goName = { u8: 'uint8', i8: 'int8', u16: 'uint16', i16: 'int16' }[type];
    $('cast-table').innerHTML = '<tr><th>寫法</th><th>結果</th><th>放不下時</th></tr>'
      + row(`Go：${goName}(x)`, as, '截斷，不提醒', !fits) + row(`x as ${type}`, as, '截斷，不提醒', !fits)
      + row(`${type}::try_from(x)`, fits ? `Ok(${value})` : 'Err(…)', '回傳 Err，由你處理') + row(`x.clamp(${low}, ${high}) as ${type}`, clamped, '停在最大或最小值');
    $('cast-say').innerHTML = fits ? `${minus(value)} 放得進 <code>${type}</code>，所以四種寫法結果相同。這也是 bug 難發現的原因：平常都對。`
      : `<code>${type}</code> 的範圍是 ${minus(low)} 到 ${minus(high)}。${minus(value)} 放不下，截斷後變成 <b class="bad">${minus(as)}</b>。`;
  }
  const castTry = () => { $('cast-try').innerHTML = [300, -1, 200, 44].map(n => `<button class="m" data-n="${n}">${minus(n)}</button>`).join(''); };
  castTry();
  on('cast-try', 'click', event => { const button = event.target.closest('button'); if (button) { $('cast-value').value = button.dataset.n; castDraw(); } });
  on('cast-value', 'input', castDraw);
  choose('cast-type', Object.keys(D.INTS).map(type => [type, type]), number.type, type => { number.type = type; castDraw(); });
  castDraw();

  /* ---------- 溢位 ---------- */
  const over = { type: 'u8', op: 'add', at: { u8: [200, 100], i8: [100, 50], u16: [60000, 20000] } };
  function overDraw(reset) {
    const { type, op } = over, { low, high } = D.cast(0, type), inputs = [$('over-a'), $('over-b')];
    if (reset) inputs.forEach((input, i) => { input.min = low; input.max = high; input.value = over.at[type][i]; });
    const [a, b] = inputs.map(input => +input.value), { sign } = D.OPERATORS[op];
    const { exact, fits, wrapped, saturated, panic } = D.arithmetic(type, op, a, b), span = high - low + 1;
    $('over-a-n').textContent = minus(a);
    $('over-b-n').textContent = minus(b);
    const CX = 260, CY = 152, R = 104, spot = (value, r = R) => { const turn = (value - low) / span * 2 * Math.PI; return [CX + r * Math.sin(turn), CY - r * Math.cos(turn)]; };
    const delta = exact - a, sweep = Math.max(-span * .97, Math.min(span * .97, delta)), [x1, y1] = spot(a), [x2, y2] = spot(a + sweep);
    const path = Math.abs(sweep) / span < .012 ? '' : `<path d="M${x1} ${y1}A${R} ${R} 0 ${Math.abs(sweep) > span / 2 ? 1 : 0} ${sweep > 0 ? 1 : 0} ${x2} ${y2}" fill="none" stroke="${fits ? 'var(--blue)' : 'var(--red)'}" stroke-width="12"/>`;
    const dot = (value, text, fill, ink) => { const [x, y] = spot(value), [tx, ty] = spot(value, R + 34); return `<circle cx="${x}" cy="${y}" r="11" fill="${fill}" stroke="var(--ink)" stroke-width="3"/><text class="m" x="${tx}" y="${ty + 6}" font-size="18" font-weight="700" text-anchor="${tx > CX + 30 ? 'start' : tx < CX - 30 ? 'end' : 'middle'}" ${ink}>${text}</text>`; };
    $('over-map').innerHTML = `<circle cx="${CX}" cy="${CY}" r="${R}" fill="none" stroke="var(--line)" stroke-width="12"/>${path}
      <path d="M${CX} ${CY - R - 15}v30" stroke="var(--ink)" stroke-width="4"/><text class="m" x="${CX - 12}" y="${CY - R + 32}" font-size="15" text-anchor="end">${minus(high)}</text><text class="m" x="${CX + 12}" y="${CY - R + 32}" font-size="15">${minus(low)}</text>
      <text x="${CX}" y="${CY + 8}" font-size="19" text-anchor="middle">${fits ? '放得下' : '繞過頭了'}</text><text class="m" x="${CX}" y="${CY + 34}" font-size="17" text-anchor="middle">${minus(a)} ${sign} ${b < 0 ? `(${minus(b)})` : b}</text>
      ${dot(a, `a=${minus(a)}`, 'var(--bg)', '')}${a === wrapped ? '' : dot(wrapped, minus(wrapped), fits ? 'var(--key)' : 'var(--red)', fits ? '' : 'style="fill:var(--red)"')}`;
    const name = D.OPERATORS[op].name, row = (left, result, bad) => `<tr><td>${left}</td><td class="${bad ? 'bad' : ''}"><code>${result}</code></td></tr>`;
    $('over-table').innerHTML = row('Go', minus(wrapped), !fits) + row('Rust，開發時（<code>cargo run</code>）', fits ? minus(exact) : `panic：${panic}`, !fits) + row('Rust，上線後（<code>--release</code>）', minus(wrapped), !fits)
      + row(`<code>a.checked_${name}(b)</code>`, fits ? `Some(${minus(exact)})` : 'None') + row(`<code>a.saturating_${name}(b)</code>`, minus(saturated)) + row(`<code>a.wrapping_${name}(b)</code>`, minus(wrapped));
    $('over-say').innerHTML = fits ? `答案是 ${minus(exact)}，在 ${minus(low)} 到 ${minus(high)} 之間，每一種寫法都一樣。把數字調大試試。`
      : `正確答案是 <b>${minus(exact)}</b>，但 <code>${type}</code> 只放得下 ${minus(low)} 到 ${minus(high)}。<b>同一行程式，開發時會當掉，上線後卻悄悄得到 ${minus(wrapped)}。</b>可能超過的地方，用 <code>checked_${name}</code> 明確處理。`;
  }
  choose('over-type', ['u8', 'i8', 'u16'].map(type => [type, type]), over.type, type => { over.type = type; overDraw(true); });
  choose('over-op', [['add', 'a + b'], ['subtract', 'a - b'], ['multiply', 'a * b']], over.op, op => { over.op = op; overDraw(); });
  for (const id of ['over-a', 'over-b']) on(id, 'input', () => overDraw());
  overDraw(true);

  /* ---------- 格式化 ---------- */
  const VALUES = { integer: 42, float: 3.14159, text: 'Rust', chinese: '你好' };
  const fmt = { value: 'float', align: '>', fill: '*', precision: 2, radix: '', zero: false, plus: false };
  function fmtDraw() {
    const value = VALUES[fmt.value], kind = typeof value === 'string' ? 'text' : fmt.value, number = kind !== 'text', width = +$('fmt-width').value;
    const { spec, out, go } = D.formatting({ ...fmt, kind, value, width });
    $('fmt-width-n').textContent = width || '不指定';
    $('fmt-precision-box').hidden = kind === 'integer';
    $('fmt-radix-box').hidden = kind !== 'integer';
    $('fmt-flags').hidden = !number;
    $('fmt-precision-label').textContent = number ? '小數點後幾位' : '最多幾個字';
    const shown = typeof value === 'string' ? `"${value}"` : value;
    $('fmt-code').innerHTML = source([`println!("${spec}", ${shown});`, go ? `fmt.Printf("${go}\\n", ${shown})  // Go` : '// Go 的 Printf 沒有置中，也不能自己選填充的字元'], { 0: 'now' });
    const chars = Array.from(out), core = Array.from(D.formatting({ ...fmt, kind, value, width: 0, zero: false }).out).length;
    const first = number && fmt.zero ? chars.length - core : fmt.align === '^' ? Math.floor((chars.length - core) / 2) : (fmt.align || (number ? '>' : '<')) === '>' ? chars.length - core : 0;
    $('fmt-out').innerHTML = chars.map((char, i) => `<i class="${i < first || i >= first + core ? 'pad' : ''}">${char === ' ' ? '␣' : escape(char)}</i>`).join('');
    $('fmt-say').innerHTML = fmt.value === 'chinese' && width ? '寬度算的是<b>字數</b>。中文字在終端機通常佔兩格，所以和英文混在一起時對不齊。表格的欄位名稱用英文，是最簡單的解法。'
      : number && fmt.zero && width ? '<code>0</code> 表示用零補滿寬度，正負號會留在最前面。這時對齊和填充的設定都不算數。'
        : fmt.fill && !fmt.align ? '填充字元一定要和 <code>&lt;</code>、<code>^</code>、<code>&gt;</code> 一起寫。沒有選對齊，就只會補空白。'
          : width && core > width ? '內容比寬度長，就照原樣印出來，<b>不會被切掉</b>。要切短文字，用 <code>.</code> 指定最多幾個字。'
            : !fmt.align && width ? `沒有指定對齊時，${number ? '數字靠右' : '文字靠左'}。`
              : '順序固定是：填充、對齊、正號、補零、寬度、小數位數。變數也能直接寫在裡面，例如 <code>{price:&gt;8.2}</code>。';
  }
  const fmtSet = key => value => { fmt[key] = value; fmtDraw(); };
  choose('fmt-value', [['float', '3.14159'], ['integer', '42'], ['text', '"Rust"'], ['chinese', '"你好"']], fmt.value, fmtSet('value'));
  choose('fmt-align', [['', '不指定'], ['<', '< 靠左'], ['^', '^ 置中'], ['>', '> 靠右']], fmt.align, fmtSet('align'));
  choose('fmt-fill', [['', '空白'], ['*', '*'], ['-', '-']], fmt.fill, fmtSet('fill'));
  choose('fmt-precision', [[null, '不指定'], [0, '.0'], [1, '.1'], [2, '.2'], [3, '.3']], fmt.precision, fmtSet('precision'));
  choose('fmt-radix', [['', '十進位'], ['x', 'x 十六進位'], ['b', 'b 二進位']], fmt.radix, fmtSet('radix'));
  $('fmt-flags').innerHTML = [['plus', '+ 顯示正號'], ['zero', '0 用零補滿']].map(([key, label]) => `<label class="check" for="fmt-${key}"><input type="checkbox" id="fmt-${key}" data-key="${key}">${label}</label>`).join('');
  on('fmt-flags', 'change', event => fmtSet(event.target.dataset.key)(event.target.checked));
  on('fmt-width', 'input', fmtDraw);
  fmtDraw();

  /* ---------- async ---------- */
  const tasks = { mode: 'sequence', durations: [300, 100, 200] };
  const MODES = {
    sequence: ['一個一個 await', ['a().await;', 'b().await;', 'c().await;'], '<code>.await</code> 會等到做完才往下走，所以時間加在一起。就像 Go 裡依序呼叫三個函式。'],
    join: ['join!', ['tokio::join!(a(), b(), c());'], '三個同時進行，等最慢的那個。對應 Go 的三個 goroutine 加 <code>WaitGroup</code>。'],
    select: ['select!', ['tokio::select! {', '    _ = a() => {}', '    _ = b() => {}', '    _ = c() => {}', '}'], '最快的做完，<b>其他的就被取消</b>，停在斜線那裡。Go 的 <code>select</code> 不會停掉其他 goroutine，它們會在背景跑完。'],
    lazy: ['只呼叫', ['a();', 'b();', 'c();'], '<b>什麼都沒發生</b>。呼叫 <code>async fn</code> 只會得到一個 future，沒有人 <code>await</code> 就不會開始。Go 的 <code>go f()</code> 一呼叫就開始跑。'],
  };
  function tasksDraw() {
    const { mode, durations } = tasks, { bars, total, tie } = D.timeline(durations, mode), scale = Math.max(600, durations.reduce((a, b) => a + b));
    $('tasks-code').innerHTML = source(MODES[mode][1]);
    $('tasks-life').innerHTML = bars.map(({ from, to, state }, i) => `<div><span>${'abc'[i]}()</span><div class="track">${state === 'never' ? '<em>沒有開始</em>'
      : `<i class="${state}" style="left:${from / scale * 100}%;width:${(to - from) / scale * 100}%"></i>${state === 'cancelled' ? `<em style="left:${to / scale * 100}%">取消</em>` : ''}`}</div></div>`).join('');
    $('tasks-total').innerHTML = `總共 <b class="n">${total}</b> 毫秒，做完 ${bars.filter(({ state }) => state === 'done').length} 個。`;
    $('tasks-say').innerHTML = tie ? '兩個同時做完時，<code>select!</code> 只會隨機選其中一個分支執行，另一個的結果會被丟掉。' : MODES[mode][2];
    durations.forEach((duration, i) => { $(`tasks-n-${i}`).textContent = duration; });
  }
  $('tasks-sliders').innerHTML = tasks.durations.map((duration, i) => `<label for="tasks-${i}">${'abc'[i]}() 要 <span id="tasks-n-${i}"></span> 毫秒</label><input id="tasks-${i}" type="range" min="50" max="500" step="50" value="${duration}">`).join('');
  tasks.durations.forEach((_, i) => on(`tasks-${i}`, 'input', event => { tasks.durations[i] = +event.target.value; tasksDraw(); }));
  choose('tasks-mode', Object.entries(MODES).map(([key, [label]]) => [key, label]), tasks.mode, mode => { tasks.mode = mode; tasksDraw(); }, false);
  tasksDraw();

  /* ---------- 單態化 ---------- */
  const picked = new Set(['f64', 'Celsius', '&Dog', '&Cat']);
  function monoDraw() {
    $('mono-types').innerHTML = D.GENERIC.map(({ rust, go }) => `<button class="m" data-type="${escape(rust)}" aria-pressed="${picked.has(rust)}">${escape(rust === 'Celsius' ? 'Celsius（底層是 f64）' : rust.startsWith('&') ? `${go} / ${rust}` : `${go} / ${rust}`)}</button>`).join('');
    const { shapes, copies } = D.instances([...picked]), types = D.GENERIC.filter(({ rust }) => picked.has(rust));
    const title = (text, n) => `<text x="0" y="24" font-size="20" font-weight="700">${text}</text><text x="520" y="24" font-size="20" text-anchor="end" style="fill:var(--blue)" font-weight="700">${n} 份程式碼</text>`;
    const row = i => 46 + i * 47;
    const left = (name, i) => `<rect x="2" y="${row(i)}" width="120" height="36" fill="var(--grey)" stroke="var(--ink)" stroke-width="2"/><text class="m" x="62" y="${row(i) + 24}" font-size="17" text-anchor="middle">${escape(name)}</text>`;
    const right = (y, height, name) => `<rect x="300" y="${y}" width="218" height="${height}" fill="var(--key)" stroke="var(--ink)" stroke-width="2"/><text class="m" x="409" y="${y + height / 2 + 6}" font-size="16" text-anchor="middle" style="fill:#14110f">${escape(name)}</text>`;
    const arrow = (y1, y2) => `<path d="M126 ${y1}L292 ${y2}" stroke="var(--blue)" stroke-width="3" marker-end="url(#tip)"/>`;
    const order = [...shapes.values()].flat();
    $('mono-go').innerHTML = title('Go', shapes.size) + order.map(({ go }, i) => left(go, i)).join('') + [...shapes].map(([shape, list]) => {
      const first = order.indexOf(list[0]), y = row(first), height = list.length * 47 - 11;
      return right(y, height, `go.shape.${shape}`) + list.map((_, i) => arrow(row(first + i) + 18, y + height / 2)).join('');
    }).join('');
    for (const id of ['mono-go', 'mono-rust']) $(id).setAttribute('viewBox', `0 0 520 ${row(Math.max(1, types.length)) + 2}`);
    $('mono-rust').innerHTML = title('Rust', copies) + types.map(({ rust }, i) => left(rust, i) + right(row(i), 36, `total::<${rust}>`) + arrow(row(i) + 18, row(i) + 18)).join('');
    const shared = [...shapes.values()].filter(list => list.length > 1).map(list => list.map(({ go }) => code(go)).join(' 和 '));
    $('mono-say').innerHTML = !picked.size ? '沒有用到任何型別，就一份都不會產生。兩個語言都一樣。'
      : `Rust 每種型別各一份，編譯器能針對型別最佳化，代價是執行檔比較大。Go ${shared.length ? `讓 ${shared.join('，')} 共用一份，因為它們的形狀相同` : '這次沒有形狀相同的型別，所以也是各一份'}，呼叫方法時再查字典（共 ${picked.size} 份字典）。`;
  }
  on('mono-types', 'click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const { type } = button.dataset, i = [...$('mono-types').children].indexOf(button);
    if (!picked.delete(type)) picked.add(type);
    monoDraw();
    $('mono-types').children[i].focus();
  });
  monoDraw();

  /* ---------- Drop ---------- */
  const items = [{ name: 'guard', fate: 'keep' }, { name: 'file', fate: 'keep' }, { name: 'timer', fate: 'keep' }];
  const FATES = { keep: '留到最後', early: '提早 drop', ignore: '綁到 let _' };
  function dropDraw() {
    const { lines, bars, out } = D.dropOrder(items), rows = lines.length + 1, h = 38;
    $('drop-map').setAttribute('viewBox', `0 0 520 ${40 + rows * h}`);
    $('drop-picks').innerHTML = items.map(({ name, fate }) => `<div><label for="drop-${name}">${name}</label><select id="drop-${name}" style="width:100%">${Object.entries(FATES).map(([key, label]) => `<option value="${key}" ${key === fate ? 'selected' : ''}>${label}</option>`).join('')}</select></div>`).join('');
    $('drop-code').innerHTML = source([...lines, '}  // 作用域結束']);
    $('drop-map').innerHTML = `${Array.from({ length: rows }, (_, i) => `<text class="m" x="8" y="${34 + i * h + h / 2 + 6}" font-size="17" style="fill:var(--soft)">${i + 1}</text><path d="M34 ${34 + i * h}H512" stroke="var(--line)"/>`).join('')}
      ${bars.map(({ name, from, to }, i) => { const gone = from === to, x = 70 + i * 160, top = 34 + from * h + 5;
        return `<text class="m" x="${x + 55}" y="22" font-size="19" text-anchor="middle">${name}</text><rect x="${x}" y="${top}" width="110" height="${Math.max(12, (to - from) * h + h - 10)}" rx="5" fill="${gone ? 'var(--red)' : 'var(--key)'}" stroke="var(--ink)" stroke-width="2"/>`; }).join('')}`;
    $('drop-out').innerHTML = out.map((text, i) => `${i ? '<span aria-hidden="true">→</span>' : ''}<code>${text}</code>`).join('');
    const ignored = items.some(({ fate }) => fate === 'ignore'), early = items.some(({ fate }) => fate === 'early');
    $('drop-say').innerHTML = ignored ? '<code>let _ =</code> 不會把值留下來，<b>當場就釋放</b>。鎖如果這樣寫，等於沒有鎖。要留著又不想用，請寫 <code>let _guard =</code>。'
      : early ? '<code>drop(x)</code> 把值拿走並釋放。其他的仍然照相反順序。'
        : '和 Go 的 <code>defer</code> 一樣，最後登記的最先執行。後面的值可能會用到前面的，所以要先收掉。';
  }
  on('drop-picks', 'change', event => {
    const { id, value } = event.target;
    items.find(({ name }) => id === `drop-${name}`).fate = value;
    dropDraw();
    $(id).focus();
  });
  dropDraw();

  /* ---------- 零拷貝 ---------- */
  const frames = { step: 1, broken: false };
  function framesDraw() {
    const words = $('frames-text').value.split(' ').filter(Boolean), bytes = D.encodeFrames(words);
    if (frames.broken && words.length) bytes[bytes.length - 1 - new TextEncoder().encode(words.at(-1)).length] += 6;
    const { frames: all, error } = D.readFrames(bytes), steps = all.length + (error ? 1 : 0);
    frames.step = Math.min(frames.step, steps);
    const read = all.slice(0, frames.step), failed = error && frames.step === steps, at = read.at(-1)?.to ?? 0;
    const heads = new Set([...all.map(({ from }) => from - 1), ...(error ? [all.at(-1)?.to ?? 0] : [])]);
    $('frames-bytes').innerHTML = bytes.map((byte, i) => `<div class="glyph"><b style="color:var(--blue);font-size:15px">${i === at ? 'buf' : ''}</b><span class="byte ${read.some(({ from, to }) => i >= from && i < to) ? 'in' : ''}" ${heads.has(i) ? 'style="border-color:var(--blue);border-width:2px"' : ''}>${heads.has(i) ? byte : byte > 32 && byte < 127 ? escape(String.fromCharCode(byte)) : byte.toString(16)}<small>${i}</small></span></div>`).join('')
      + (at === bytes.length ? '<div class="glyph"><b style="color:var(--blue);font-size:15px">buf</b><span class="byte" style="border-style:dashed">空<small>&nbsp;</small></span></div>' : '');
    const text = ({ from, to }) => new TextDecoder().decode(Uint8Array.from(bytes.slice(from, to)));
    $('frames-list').innerHTML = '<tr><th>讀到</th><th>其實是</th></tr>' + (read.map(frame => `<tr><td>${code(text(frame))}</td><td>${code(`&input[${frame.from}..${frame.to}]`)}</td></tr>`).join('') || '<tr><td colspan="2">還沒讀</td></tr>');
    $('frames-code').innerHTML = source(['let mut buf = input.as_slice();', ...read.map((_, i) => `let f${i + 1} = read_frame(&mut buf)?;`), ...(failed ? [`let f${steps} = read_frame(&mut buf)?;`] : [])], failed ? { [steps]: 'wrong' } : { [read.length]: 'now' });
    $('frames-next').disabled = frames.step === steps;
    $('frames-break').setAttribute('aria-pressed', frames.broken);
    const copied = read.reduce((sum, { from, to }) => sum + to - from, 0);
    $('frames-say').innerHTML = failed ? `<b class="bad">Err("${error}")</b>。長度說有 ${bytes[at]} 個 byte，後面卻不夠。因為先檢查才切，所以不會讀到別人的記憶體。`
      : `複製了 <b class="n">0</b> 個 byte。如果每段都做成 <code>String</code>，到目前為止要複製 ${copied} 個，配置 ${read.length} 次記憶體。${frames.step === steps && steps ? '<code>buf</code> 空了，讀完。' : ''}`;
  }
  on('frames-text', 'input', () => { frames.step = 0; framesDraw(); });
  on('frames-next', 'click', () => { frames.step++; framesDraw(); });
  on('frames-reset', 'click', () => { frames.step = 0; framesDraw(); });
  on('frames-break', 'click', () => { Object.assign(frames, { broken: !frames.broken, step: 0 }); framesDraw(); });
  framesDraw();

  /* ---------- 佈局 ---------- */
  const layout = [['a', 'u8'], ['b', 'u64'], ['c', 'u16'], ['d', 'u32']].map(([name, type], color) => ({ name, type, color }));
  function layoutDraw() {
    const types = layout.map(({ type }) => type), c = D.layoutC(types), rust = D.layoutRust(types);
    $('layout-fields').innerHTML = layout.map(({ name, type, color }, i) => `<div><b class="f${color}">${name}</b><select id="layout-${name}" aria-label="${name} 的型別">${Object.keys(D.SIZE).map(key => `<option ${key === type ? 'selected' : ''}>${key}</option>`).join('')}</select>${['↑', '↓'].map((mark, down) =>
      `<button data-i="${i}" data-down="${down}" aria-label="把 ${name} 往${down ? '下' : '上'}移" ${i + (down ? 1 : -1) in layout ? '' : 'disabled'}>${mark}</button>`).join('')}</div>`).join('');
    const draw = ({ size, offsets }) => Array.from({ length: size }, (_, byte) => {
      const i = offsets.findIndex((offset, f) => byte >= offset && byte < offset + D.SIZE[types[f]]);
      return i < 0 ? '<i class="pad"></i>' : `<i class="f${layout[i].color}">${layout[i].name}</i>`;
    }).join('');
    $('layout-mem-c').innerHTML = draw(c);
    $('layout-mem-rust').innerHTML = draw(rust);
    $('layout-c-label').innerHTML = `照宣告順序（C、Go、<code>#[repr(C)]</code>）：<b class="n">${c.size}</b> bytes，空 ${c.padding}`;
    $('layout-rust-label').innerHTML = `Rust 預設：<b class="n">${rust.size}</b> bytes，空 ${rust.padding}`;
    const saved = c.size - rust.size;
    $('layout-say').innerHTML = (saved ? `一百萬筆資料，Rust 少用 ${saved} MB。試著調整順序，讓上面也縮到 ${rust.size}。` : '現在的順序已經最省了，兩邊一樣大。')
      + ' 每個欄位的位置必須是自己大小的倍數，整個 struct 也要補到最大欄位的倍數。Rust 不保證實際的排列順序。';
  }
  on('layout-fields', 'change', event => { const { id, value } = event.target; layout.find(({ name }) => id === `layout-${name}`).type = value; layoutDraw(); $(id).focus(); });
  on('layout-fields', 'click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const from = +button.dataset.i, to = from + (+button.dataset.down ? 1 : -1);
    [layout[from], layout[to]] = [layout[to], layout[from]];
    layoutDraw();
    const moved = [...$('layout-fields').querySelectorAll(`button[data-i="${to}"]`)];
    (moved.find(b => b.dataset.down === button.dataset.down && !b.disabled) ?? moved.find(b => !b.disabled)).focus();
  });
  layoutDraw();

  /* ---------- 邊界檢查 ---------- */
  function boundsDraw(i) {
    const item = D.CHECKS[i], { where, bounds, asserts, simd, why, result } = item, fixed = !result && bounds !== 1 && item.name.startsWith('固定');
    $('bounds-code').innerHTML = source(D.checkSource(item).trimEnd().split('\n'));
    const gate = (x, n) => `<path d="M${x} 52v72" stroke="var(--red)" stroke-width="7"/><text x="${x}" y="40" font-size="18" text-anchor="middle" style="fill:var(--red)">${n}</text>`;
    const cell = (x, n, on) => `<rect x="${x}" y="62" width="54" height="52" fill="${on ? 'var(--key)' : 'var(--grey)'}" stroke="var(--ink)" stroke-width="2"/><text class="m" x="${x + 27}" y="95" font-size="19" text-anchor="middle" ${on ? 'style="fill:#14110f"' : ''}>${n}</text>`;
    const count = fixed ? 4 : 6, split = where === 'tail' ? 4 : 0;
    const gap = where === 'each' ? 74 : 58, X = k => (where === 'each' ? 84 : 96) + k * gap + (split && k >= split ? 24 + (k - split) * 16 : 0), lanes = split || Math.min(4, count);
    $('bounds-map').innerHTML = `${where === 'before' ? gate(66, asserts ? `查 ${asserts} 次` : '查 1 次') : ''}
      ${Array.from({ length: count }, (_, k) => cell(X(k), k, simd && (!split || k < split)) + (where === 'each' || (split && k >= split) ? gate(X(k) - 10, fixed ? '2 次' : '查') : '')).join('')}
      ${simd ? `<path d="M${X(0)} 128v10H${X(lanes - 1) + 54}v-10" fill="none" stroke="var(--ink)" stroke-width="2"/><text x="${(X(0) + X(lanes - 1) + 54) / 2}" y="166" font-size="18" text-anchor="middle">SIMD 一次處理四個</text>` : `<text x="${X(0)}" y="156" font-size="18">一個一個處理</text>`}`;
    const title = { none: '<b>一個檢查都沒有。</b>', before: '<b>只在最前面檢查，迴圈裡沒有。</b>', tail: '<b>大部分不用查，只有尾段逐個檢查。</b>', each: '<b class="bad">每一次都檢查。</b>' }[where];
    $('bounds-say').innerHTML = (fixed && where === 'before' ? '<b>只在最前面檢查兩次。</b>' : title) + why;
  }
  choose('bounds-pick', D.CHECKS.map(({ name }, i) => [i, name]), 0, boundsDraw, false);
  boundsDraw(0);
}
