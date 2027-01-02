/* 生命週期互動圖的畫面邏輯。所有結果都由 model.js 計算。 */
{
  'use strict';
  const L = globalThis.Lifetimes, { $, on, escape, choose, source, verdict, lanes, embed } = globalThis.UI;

  /* ---------- 首屏：能用多久，看標了 'a 的參數 ---------- */
  function heroDraw(marked) {
    const both = marked === 'both', end = both ? 330 : 540;
    const bar = (y, name, from, to, fill, stroke, note, tag) => `<text class="m" x="0" y="${y + 29}" font-size="21">${name}</text>
      <rect x="${from}" y="${y}" width="${to - from}" height="44" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="3"/>
      <text x="${from + 14}" y="${y + 29}" font-size="18" style="fill:${fill === '#ffc21a' ? '#14110f' : '#fff'}">${note}</text>${tag ? `<text class="m" x="${to - 34}" y="${y + 30}" font-size="21" font-weight="700" style="fill:${fill === '#ffc21a' ? '#14110f' : '#fff'}">'a</text>` : ''}`;
    $('hero').innerHTML = `<text x="100" y="22" font-size="17">時間 →</text>
      ${bar(40, 'title', 100, 540, '#ffc21a', '#14110f', '活得比較久', true)}
      ${bar(104, 'backup', 150, 330, '#ffc21a', '#14110f', '比較早消失', both)}
      <path d="M${end} 30V290" stroke="#fff" stroke-width="3" stroke-dasharray="8 7"/>
      ${bar(200, 'chosen', 190, end, '#1622b0', '#fff', '可以用', true)}
      <text x="${Math.min(end, 490)}" y="318" font-size="18" text-anchor="middle">最晚用到這裡</text>`;
    $('hero-say').innerHTML = both ? '兩個都標了 <code>\'a</code>，代表 <code>chosen</code> 可能借自任何一個，所以只能用到<b>比較早消失的那個</b>為止。'
      : '只有 <code>title</code> 標了 <code>\'a</code>，<code>chosen</code> 就和 <code>backup</code> 沒有關係，可以用到 <code>title</code> 消失。';
  }
  choose('hero-pick', [['both', "兩個參數都標 'a"], ['first', '只標 title']], 'both', heroDraw);
  heroDraw('both');

  /* ---------- 簽名 ---------- */
  const sig = { signature: 'both', body: 'first', where: 'outside' };
  function sigDraw() {
    const { signature, body, where } = sig, result = L.picking(signature, body, where), { sources, error } = result;
    lanes('sig-lanes', result);
    verdict('sig-verdict', result);
    const box = (y, name, on) => `<rect x="4" y="${y}" width="130" height="50" rx="5" fill="var(--key)" stroke="var(--ink)" stroke-width="2.5" opacity="${on ? 1 : .35}"/><text class="m" x="69" y="${y + 32}" font-size="19" text-anchor="middle" style="fill:#14110f">${name}</text>
      ${on ? `<path d="M140 ${y + 25}L312 ${y < 60 ? 84 : 106}" stroke="var(--blue)" stroke-width="4" marker-end="url(#tip)"/><text class="m" x="212" y="${y < 60 ? 44 : 158}" font-size="20" font-weight="700" style="fill:var(--blue)">'a</text>` : ''}`;
    $('sig-map').innerHTML = `${box(20, 'title', sources.includes('title'))}${box(120, 'backup', sources.includes('backup'))}
      <rect x="320" y="70" width="136" height="50" rx="5" fill="var(--bg)" stroke="var(--blue)" stroke-width="3"/><text class="m" x="388" y="102" font-size="19" text-anchor="middle">chosen</text>
      ${sources.length ? '' : '<text x="222" y="102" font-size="30" text-anchor="middle" font-weight="700" style="fill:var(--red)">?</text>'}`;
    $('sig-say').innerHTML = error?.code === 'E0106' ? '兩個參考進來，一個出去。編譯器不知道回傳的借自哪一個，也不會替你猜。'
      : error?.code === 'E0621' ? '簽名說「只會借自 <code>first</code>」，函式卻可能回傳 <code>second</code>。說的和做的不一樣，所以錯在函式裡面，不是呼叫的人。'
        : error ? `依照簽名，<code>chosen</code> 可能借自 <code>backup</code>，而 <code>backup</code> 在大括號結束時就不在了。${body === 'first' ? '<br><b>函式明明只回傳 first，為什麼還是不行？</b>因為編譯器檢查呼叫的地方時只看簽名，不看函式內容。試試「只標 first」。' : ''}`
          : signature === 'first' ? `簽名說只會借自 <code>first</code>，所以 <code>backup</code> 什麼時候消失都沒關係。${where === 'outside' ? '這就是只標需要的參數的好處。' : ''}`
            : '在兩個都還活著的時候用完，就沒有問題。';
  }
  choose('sig-sig', [['none', '都不寫'], ['both', "兩個都標 'a"], ['first', '只標 first']], sig.signature, signature => { sig.signature = signature; sigDraw(); });
  choose('sig-body', [['first', '回傳 first'], ['second', '回傳 second'], ['longer', '回傳比較長的']], sig.body, body => { sig.body = body; sigDraw(); });
  choose('sig-where', [['outside', '在大括號外使用'], ['inside', '在大括號裡使用']], sig.where, where => { sig.where = where; sigDraw(); });
  sigDraw();

  /* ---------- 測驗 ---------- */
  const answers = L.QUIZ.map(() => null);
  /** 簽名太長要換行時，不要從 -> 中間斷開。 */
  const signature = text => escape(text).replaceAll('-&#62;', '<span style="white-space:nowrap">-&#62;</span>');
  function quizDraw() {
    $('quiz-list').innerHTML = L.QUIZ.map(({ code: text, needs, full, why }, i) => {
      const answer = answers[i], right = answer === needs;
      return `<div class="${answer === null ? '' : right ? 'right' : 'miss'}"><code class="q">${signature(text)}</code>${answer === null
        ? `<div class="row"><button data-i="${i}" data-needs="1">要自己寫</button><button data-i="${i}" data-needs="">不用寫</button></div>`
        : `<p><b>${right ? '答對了' : '答錯了'}，${needs ? '要自己寫' : '不用寫'}。</b>${why}</p>${full === text ? '' : `<p>${needs ? '寫成' : '編譯器看到的其實是'}：<code>${signature(full)}</code></p>`}`}</div>`;
    }).join('');
    const done = answers.filter(answer => answer !== null).length, score = answers.filter((answer, i) => answer === L.QUIZ[i].needs).length;
    $('quiz-score').innerHTML = !done ? '' : done < answers.length ? `答了 ${done} 題，對 ${score} 題。`
      : `全部答完，對了 <b class="n">${score}</b> 題。記住一件事就好：<b>有參考出去，而且看不出借自誰，才需要寫。</b> <button id="quiz-again">再玩一次</button>`;
  }
  on('quiz-list', 'click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    answers[button.dataset.i] = Boolean(button.dataset.needs);
    quizDraw();
  });
  on('quiz-score', 'click', event => { if (event.target.id === 'quiz-again') { answers.fill(null); quizDraw(); } });
  quizDraw();

  /* ---------- struct ---------- */
  const hold = { kind: 'borrowed', action: 'release' };
  function holdDraw() {
    const { kind, action } = hold, result = L.holding(kind, action), { error, lines } = result, owned = kind === 'owned';
    source('hold-code', lines, error ? { [error.line]: 'wrong' } : {});
    verdict('hold-verdict', result);
    const gone = action === 'release', cell = (x, y, text, mine) => `<rect x="${x}" y="${y}" width="${text.length * 15 + 22}" height="44" fill="${mine ? 'var(--key)' : 'var(--grey)'}" stroke="var(--ink)" stroke-width="2.5"/><text class="m" x="${x + 11}" y="${y + 29}" font-size="20" ${mine ? 'style="fill:#14110f"' : ''}>${text}</text>`;
    $('hold-map').innerHTML = `<text class="m" x="0" y="48" font-size="20">text</text><g opacity="${gone ? .35 : 1}">${cell(120, 20, 'hello', true)}${cell(217, 20, action === 'change' ? ' world!' : ' world', true)}</g>
      ${gone ? '<path d="M200 14l60 56m0-56l-60 56" stroke="var(--red)" stroke-width="6" stroke-linecap="round"/>' : ''}
      <text class="m" x="0" y="148" font-size="20">note</text>${owned ? cell(120, 120, 'hello', true) : `<rect x="120" y="120" width="97" height="44" fill="var(--bg)" stroke="var(--blue)" stroke-width="3"/><text x="168" y="148" font-size="17" text-anchor="middle">${kind === 'missing' ? '借自誰？' : '只記位置'}</text><path d="M168 114V72" stroke="${error ? 'var(--red)' : 'var(--blue)'}" stroke-width="4" marker-end="url(#tip)"/>`}`;
    $('hold-say').innerHTML = kind === 'missing' ? 'struct 裡只要有參考，就要用 <code>&lt;\'a&gt;</code> 說明。意思是：「<code>Note</code> 不能活得比它借的東西久」。'
      : owned ? '<code>note</code> 有自己的一份，<code>text</code> 怎麼變都不影響。代價是複製一次。<b>初學時先這樣寫就好</b>，等到真的在意複製的成本，再改成參考。'
        : error ? `<code>note</code> 還借著 <code>text</code>，後面又要用，所以這時不能${action === 'change' ? '修改' : '丟掉'} <code>text</code>。`
          : '<code>note</code> 只記位置，沒有複製。只要 <code>text</code> 還在而且沒被修改，就能一直用。';
  }
  choose('hold-kind', [['missing', '存 &str，不寫 \'a'], ['borrowed', "存 &'a str"], ['owned', '存 String']], hold.kind, kind => { hold.kind = kind; holdDraw(); });
  choose('hold-action', [['nothing', '什麼都不做'], ['change', '修改 text'], ['release', '丟掉 text']], hold.action, action => { hold.action = action; holdDraw(); });
  holdDraw();

  embed();
}
