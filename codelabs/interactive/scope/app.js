/* 作用域互動圖的畫面邏輯。所有結果都由 model.js 計算。 */
{
  'use strict';
  const S = globalThis.Scope;
  const $ = id => document.getElementById(id);
  const on = (id, type, run) => $(id).addEventListener(type, run);
  const escape = text => String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const code = text => `<code>${escape(text)}</code>`;

  /** 單選按鈕。choices 是 [值, 顯示文字]，回傳重畫的函式。 */
  function choose(id, choices, value, run) {
    const draw = now => {
      $(id).innerHTML = choices.map(([key, label], i) => `<button data-i="${i}" aria-pressed="${key === now}">${escape(label)}</button>`).join('');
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
  const LANGUAGES = [['go', 'Go'], ['rust', 'Rust']];
  const verdict = (id, { error, out, program }, language) => {
    const link = language === 'go' ? '' : `<p><a href="https://play.rust-lang.org/?version=stable&amp;edition=2024&amp;code=${encodeURIComponent(program)}" target="_blank" rel="noopener">在 Rust Playground 執行</a></p>`;
    $(id).innerHTML = `<div class="verdict ${error ? 'no' : ''}"><strong>編譯${error ? `不過${error.code ? `：${error.code}` : ''}` : '通過'}</strong>${error ? code(error.message)
      : out ? `<p>印出 ${out.map(code).join('、')}</p>` : ''}${link}</div>`;
  };

  /** 程式旁邊畫出每個變數的範圍。 */
  function lanes(id, { lines, bars, error }) {
    const cells = bars.map(({ name, parts }, column) => `<span style="grid-area:1/${column + 1}">${escape(name)}</span>${parts.map(([from, to, state], i) =>
      `<i class="${state} ${i ? '' : 'first'} ${i === parts.length - 1 ? 'last' : ''}" style="grid-area:${from + 2}/${column + 1}/${to + 3}"></i>`).join('')}`).join('');
    $(id).innerHTML = `<div class="lanes"><div class="gutter" aria-hidden="true" style="grid-template-rows:repeat(${lines.length + 1},var(--h))">${cells}</div>
      <div class="src" tabindex="0" role="group" aria-label="程式碼"><div class="head">程式</div>${lines.map((line, i) => `<div class="${error?.line === i ? 'wrong' : ''}"><b>${i + 1}</b><span>${escape(line)}</span></div>`).join('')}</div></div>`;
  }

  /* ---------- 首屏 ---------- */
  const hero = { language: 'rust', left: false };
  function heroDraw() {
    const { language, left } = hero, go = language === 'go', gone = left && !go;
    const status = [
      ['名字 conn', left ? '看不到了' : '看得到', left],
      ['連線', !left ? '開著' : go ? '還開著，等函式結束' : '自動關閉', gone],
      ['外面的參考 r', !left ? '可以用' : go ? '可以用，GC 留著資料' : '不准再用', gone],
    ];
    $('hero').innerHTML = `
      <rect x="120" y="14" width="420" height="190" rx="8" fill="${left ? 'none' : '#1622b0'}" stroke="#fff" stroke-width="3" ${left ? 'stroke-dasharray="9 8" opacity=".55"' : ''}/>
      <text class="m" x="136" y="48" font-size="24">{</text><text class="m" x="136" y="190" font-size="24">}</text>
      <g opacity="${gone ? .35 : 1}"><rect x="220" y="66" width="250" height="88" rx="6" fill="${left && go ? '#1622b0' : '#ffc21a'}" stroke="${left && go ? '#ffc21a' : '#14110f'}" stroke-width="3"/>
        <text class="m" x="240" y="118" font-size="24" style="fill:${left && go ? '#fff' : '#14110f'}">${left ? '（沒有名字）'.slice(0, go ? 6 : 0) : 'conn'}</text>
        <g color="${left && go ? '#ffc21a' : '#14110f'}"><use href="#plug" x="${left && go ? 392 : 380}" y="84" width="74" height="46"/></g></g>
      ${gone ? '<path d="M300 72l84 76m0-76l-84 76" stroke="#fff" stroke-width="9" stroke-linecap="round"/>' : ''}
      <text class="m" x="34" y="172" font-size="26">r</text><path d="M56 158L206 118" stroke="#fff" stroke-width="5" marker-end="url(#tip)" ${gone ? 'opacity=".35"' : ''}/>
      ${gone ? '<path d="M94 122l34 34m0-34l-34 34" stroke="#ffc21a" stroke-width="7" stroke-linecap="round"/>' : ''}
      ${status.map(([name, state, changed], i) => `<text x="34" y="${262 + i * 44}" font-size="21">${name}</text><text x="200" y="${262 + i * 44}" font-size="21" font-weight="700" style="fill:${changed ? '#ffc21a' : '#fff'}">${state}</text><path d="M34 ${274 + i * 44}H540" stroke="#fff" opacity=".3"/>`).join('')}`;
    $('hero-step').textContent = left ? '回到大括號裡' : '走到 }';
    $('hero-say').innerHTML = !left ? `${go ? 'Go' : 'Rust'} 的程式正在大括號裡，打開了一個連線，外面的 <code>r</code> 指著它。`
      : go ? '只有名字消失。連線要等 <code>defer</code> 執行，或你自己關。' : '名字、資料、連線一起結束。如果後面還用 <code>r</code>，程式就編譯不過。';
  }
  choose('hero-lang', LANGUAGES, hero.language, language => { hero.language = language; heroDraw(); });
  on('hero-step', 'click', () => { hero.left = !hero.left; heroDraw(); });
  heroDraw();

  /* ---------- 名字 ---------- */
  const names = { language: 'rust', where: 'inner', op: 'declare' };
  function namesOps() {
    const go = names.language === 'go';
    return [['declare', go ? 'total := …' : 'let total = …'], ['assign', 'total += …'], ['retype', '換成文字']];
  }
  function namesDraw() {
    const { language, where, op } = names, result = S.naming(language, where, op), go = language === 'go';
    [...$('names-op').children].forEach((button, i) => { button.textContent = namesOps()[i][1]; });
    lanes('names-lanes', result);
    verdict('names-verdict', result, language);
    $('names-say').innerHTML = result.error ? 'Go 不准在同一層用 <code>:=</code> 重複宣告，左邊至少要有一個新名字。Rust 可以，所以不用想 <code>portStr</code>、<code>portNum</code> 這種名字。'
      : op === 'assign' ? '沒有宣告新的變數，改的就是原本那一個。' + (go ? '' : '要能修改，宣告時必須寫 <code>let mut</code>。')
        : where === 'inner' ? `內層建立了<b>另一個</b> <code>total</code>。離開大括號後，外層那個又出現了，值還是 5。${go ? '這就是 <code>err :=</code> 蓋住外層 <code>err</code> 的那種 bug。' : '編譯器不會報錯，最多警告變數沒用到，所以要自己留意。'}`
          : `新的 <code>total</code> 蓋住舊的${op === 'retype' ? '，連型別都換了' : ''}。舊的值沒有馬上消失，只是再也叫不到，要等大括號結束才釋放。`;
  }
  choose('names-lang', LANGUAGES, names.language, language => { names.language = language; namesDraw(); });
  choose('names-where', [['inner', '在內層大括號'], ['same', '在同一層']], names.where, where => { names.where = where; namesDraw(); });
  choose('names-op', namesOps(), names.op, op => { names.op = op; namesDraw(); });
  namesDraw();

  /* ---------- 資源 ---------- */
  const closing = { style: 'defer' };
  function closingDraw() {
    const { style } = closing, count = +$('closing-count').value, { lines, events, bars, peak } = S.closing(style, count);
    const step = 410 / events.length, X = i => 92 + i * step, H = 32, bottom = 20 + count * H, done = events.indexOf('迴圈結束');
    $('closing-n').textContent = count;
    $('closing-code').innerHTML = lines.map(line => `<span>${escape(line)}</span>`).join('\n');
    $('closing-map').setAttribute('viewBox', `0 0 520 ${bottom + 54}`);
    $('closing-map').innerHTML = bars.map(({ id, from, to }, i) => `<text class="m" x="0" y="${20 + i * H + 21}" font-size="17">conn ${id}</text><path d="M92 ${20 + i * H + 15}H502" stroke="var(--line)" stroke-width="1.5"/>
      <rect x="${X(from)}" y="${20 + i * H + 4}" width="${(to - from + 1) * step}" height="22" rx="6" fill="var(--key)" stroke="var(--ink)" stroke-width="2.5"/>`).join('')
      + `<path d="M${X(done) + step / 2} 8V${bottom + 8}" stroke="var(--red)" stroke-width="3" stroke-dasharray="6 5"/><text x="${Math.min(460, X(done) + step / 2)}" y="${bottom + 30}" font-size="17" text-anchor="middle" style="fill:var(--red)">迴圈結束</text><text x="92" y="${bottom + 50}" font-size="15" style="fill:var(--soft)">時間 →</text>`;
    $('closing-peak').innerHTML = `同時最多開著 <b class="n ${peak > 1 ? 'bad' : ''}">${peak}</b> 個連線。`;
    $('closing-say').innerHTML = {
      defer: '<code>defer</code> 綁在<b>函式</b>上，不是大括號，所以會一直累積，最後才從後面往前關。圈數很多時，會把連線或檔案用光。',
      wrapped: '在 Go 裡的解法，是每一圈包一個函式，讓 <code>defer</code> 提早執行。多出來的 <code>func() { … }()</code> 就只為了這件事。',
      drop: '什麼都不用寫。<code>_conn</code> 在每一圈的大括號結束時就釋放，會自動呼叫它的 <code>drop</code>。檔案、鎖、<code>Vec</code> 都是這樣。',
    }[style];
  }
  choose('closing-style', [['defer', 'Go：defer'], ['wrapped', 'Go：包一層函式'], ['drop', 'Rust']], closing.style, style => { closing.style = style; closingDraw(); });
  on('closing-count', 'input', closingDraw);
  closingDraw();

  /* ---------- 參考 ---------- */
  const leaving = { language: 'rust', way: 'borrow', where: 'outside' };
  function escapingDraw() {
    const { language, way, where } = leaving, result = S.escaping(language, way, where), go = language === 'go', borrow = way === 'borrow';
    lanes('escaping-lanes', result);
    verdict('escaping-verdict', result, language);
    $('escaping-say').innerHTML = result.error ? '<code>value</code> 在大括號結束時就釋放了，第 6 行的 <code>r</code> 卻還想看它。Rust 沒有 GC 幫忙留著，所以直接不讓你編譯。<b>試試改成 <code>r = value</code>。</b>'
      : go ? (borrow ? `只要還有人用，GC 就會把資料留著${where === 'outside' ? '，就算 <code>value</code> 這個名字已經看不到' : ''}。方便，代價是由 GC 決定什麼時候回收。` : 'Go 的賦值是複製，<code>r</code> 和 <code>value</code> 各自獨立。')
        : borrow ? '在大括號裡用完就沒事。借用活到<b>最後一次使用</b>，資料活到<b>大括號結尾</b>，所以參考沒有活得比較久。'
          : '不是借用，而是把資料<b>整個搬給</b> <code>r</code>。現在擁有者是外面的 <code>r</code>，內層大括號結束時就沒有東西要釋放。';
  }
  choose('escaping-lang', LANGUAGES, leaving.language, language => { leaving.language = language; escapingDraw(); });
  choose('escaping-way', [['borrow', 'r = &value'], ['move', 'r = value']], leaving.way, way => { leaving.way = way; escapingDraw(); });
  choose('escaping-where', [['outside', '在外面使用'], ['inside', '在裡面使用']], leaving.where, where => { leaving.where = where; escapingDraw(); });
  escapingDraw();

  /* ---------- pub ---------- */
  const visible = { from: 'main', item: 'discount', shown: [] };
  const WHERE = { main: 'main', shop: 'shop 模組', vault: 'vault 模組' };
  function visibleDraw() {
    const { from, item, shown } = visible, result = S.visibility(shown, from, item), { error, at, lines } = result;
    const here = place => place === from ? '<em>從這裡呼叫</em>' : '', pub = name => shown.includes(name) || name === 'price' || name === 'open' ? 'pub ' : '';
    const button = name => { const blocked = S.access(shown, from, name);
      return `<button data-item="${name}" aria-pressed="${name === item}"><span>${pub(name)}fn ${name}</span><u class="${blocked ? 'bad' : ''}">${blocked ? '✕ 看不到' : '✓ 可以用'}</u></button>`; };
    $('visible-map').innerHTML = `<div class="mod ${from === 'main' ? 'here' : ''}"><b>整個 crate（fn main 在這一層） ${here('main')}</b>
      <div class="mod ${from === 'shop' ? 'here' : ''}"><b>mod shop ${here('shop')}</b>${button('price')}${button('discount')}
      <div class="mod ${from === 'vault' ? 'here' : ''}"><b>${pub('vault')}mod vault ${here('vault')}</b>${button('open')}${button('code')}</div></div></div>`;
    $('visible-code').innerHTML = lines.map((line, i) => `<span class="${i === at ? (error ? 'wrong' : 'now') : ''}">${escape(line) || ' '}</span>`).join('\n');
    verdict('visible-verdict', result);
    const path = S.ITEMS[item], deeper = path.length === 3;
    $('visible-say').innerHTML = error?.message.startsWith('module') ? `<code>${item}</code>${item === 'open' ? ' 自己有 <code>pub</code>，但' : ' 之前，'}外層的 <code>vault</code> 就沒有公開，路走到一半就斷了。整條路徑上每一層都要看得到。`
      : error ? (from === 'shop' ? '<code>code</code> 是 <code>vault</code> 自己的私事，連外層的 <code>shop</code> 也看不到。Go 沒有這種情況，同一個 package 裡全都看得到。' : `<code>${item}</code> 沒有 <code>pub</code>，只有它所在的模組和裡面的子模組能用。`)
        : from === 'vault' && item === 'discount' && !shown.includes('discount') ? '<b>裡面的看得到外面的。</b><code>vault</code> 在 <code>shop</code> 裡面，所以可以用 <code>shop</code> 沒公開的東西，反過來就不行。'
          : from === 'main' ? `從外面呼叫時，${deeper ? '<code>vault</code> 和 ' : ''}<code>${item}</code> ${deeper ? '都' : ''}要有 <code>pub</code>。<code>shop</code> 不用，因為它和 <code>main</code> 在同一層。` : '在看得到的範圍裡，可以直接使用。';
  }
  choose('visible-from', Object.entries(WHERE).map(([key, label]) => [key, `從 ${label} 呼叫`]), visible.from, from => { visible.from = from; visibleDraw(); });
  $('visible-pub').innerHTML = [['discount', 'fn discount'], ['vault', 'mod vault'], ['code', 'fn code']].map(([name, label]) => `<label class="check" for="pub-${name}"><input type="checkbox" id="pub-${name}" data-name="${name}">${label}</label>`).join('');
  on('visible-pub', 'change', () => { visible.shown = [...$('visible-pub').querySelectorAll('input:checked')].map(({ dataset }) => dataset.name); visibleDraw(); });
  on('visible-map', 'click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    visible.item = button.dataset.item;
    visibleDraw();
    $('visible-map').querySelector(`[data-item="${visible.item}"]`).focus();
  });
  visibleDraw();
}
