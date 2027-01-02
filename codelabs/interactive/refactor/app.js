/* 「重構後編譯不過」的畫面邏輯。案例都來自 model.js。 */
{
  'use strict';
  const { CASES } = globalThis.Refactor, { $, choose, source, verdict, embed } = globalThis.UI;

  /* ---------- 首屏 ---------- */
  function heroDraw(after) {
    const field = (y, name, borrowed) => `<rect x="250" y="${y}" width="270" height="62" rx="6" fill="${borrowed === 'write' ? '#ffc21a' : borrowed === 'read' ? '#fff' : '#1622b0'}" stroke="${borrowed === 'write' ? '#14110f' : '#fff'}" stroke-width="3"/><text class="m" x="385" y="${y + 39}" font-size="23" text-anchor="middle" style="fill:${borrowed === 'read' ? '#1d2bd8' : '#14110f'}">${name}</text>`;
    const note = (y, text, who) => `<text class="m" x="0" y="${y}" font-size="19">${text}</text><text x="0" y="${y + 26}" font-size="17" opacity=".85">${who}</text>`;
    $('hero').innerHTML = `<rect x="226" y="20" width="318" height="246" rx="10" fill="${after ? '#ffc21a' : '#1622b0'}" fill-opacity="${after ? .28 : 1}" stroke="${after ? '#ffc21a' : '#fff'}" stroke-width="${after ? 7 : 3}"/><text class="m" x="246" y="54" font-size="21">Player</text>
      ${field(76, 'name', 'read')}${field(170, 'score', 'write')}
      ${note(100, 'let name = …', '借 name 來看')}${note(196, after ? 'self.add(5)' : 'self.score += 5', after ? '借走整個 Player' : '只改 score')}
      ${after ? '<path d="M506 66l28 28m0-28l-28 28" stroke="#fff" stroke-width="8" stroke-linecap="round"/>' : ''}
      <text x="385" y="310" font-size="22" text-anchor="middle" font-weight="700" style="fill:${after ? '#ffc21a' : '#fff'}">${after ? '兩個範圍撞在一起' : '兩個範圍沒有重疊'}</text>`;
    $('hero-say').innerHTML = after ? '<code>add</code> 只改了 <code>score</code>，簽名卻寫著 <code>&amp;mut self</code>。編譯器照簽名辦事，所以連 <code>name</code> 也一起借走了。' : '一個人看 <code>name</code>，一個人改 <code>score</code>。各管各的，沒有衝突。';
  }
  choose('hero-step', [[false, '重構前'], [true, '抽成方法 add']], true, heroDraw);
  heroDraw(true);

  /* ---------- 四個案例 ---------- */
  for (const box of document.querySelectorAll('[data-case]')) {
    const name = box.dataset.case, { steps } = CASES[name];
    box.innerHTML = `<div class="stack"><div class="row" id="${name}-steps" role="group" aria-label="步驟"></div><pre><code id="${name}-code"></code></pre></div>
      <div class="stack"><div id="${name}-verdict" aria-live="polite"></div><p id="${name}-why"></p></div>`;
    const draw = i => {
      const { lines, mark, error, why } = steps[i];
      const marks = Object.fromEntries(lines.flatMap((line, at) => mark.some(text => line.trim().startsWith(text)) ? [[at, 'now']] : []));
      source(`${name}-code`, lines, error ? { ...marks, [error.line]: 'wrong' } : marks);
      verdict(`${name}-verdict`, steps[i]);
      $(`${name}-why`).innerHTML = why;
    };
    choose(`${name}-steps`, steps.map(({ label }, i) => [i, label]), 1, draw);
    draw(1);
  }

  embed();
}
