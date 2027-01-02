/* 互動頁共用的元件：單選按鈕、程式碼、編譯結果、變數範圍，以及嵌入模式。 */
globalThis.UI = (() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const on = (id, type, run) => $(id).addEventListener(type, run);
  const escape = text => String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const code = text => `<code>${escape(text)}</code>`;

  /** 單選按鈕。choices 是 [值, 顯示文字]。 */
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

  /** mark 是 { 行號: 樣式 }。 */
  const source = (id, lines, mark = {}) => {
    $(id).innerHTML = lines.map((line, i) => `<span class="${mark[i] ?? ''}">${escape(line) || ' '}</span>`).join('\n');
  };

  /** 編譯結果。title 可以換掉預設的標題。 */
  function verdict(id, { error, out, program }, { title, bad = Boolean(error), note = '' } = {}) {
    $(id).innerHTML = `<div class="verdict ${bad ? 'no' : ''}"><strong>${title ?? (error ? `編譯不過：${error.code}` : '編譯通過')}</strong>${error ? code(error.message) : ''}${note}${
      !error && out?.length ? `<p>印出 ${out.map(code).join('、')}</p>` : ''}<p><a href="https://play.rust-lang.org/?version=stable&amp;edition=2024&amp;code=${encodeURIComponent(program)}" target="_blank" rel="noopener">在 Rust Playground 執行</a></p></div>`;
  }

  /** 程式旁邊畫出每個變數的範圍。bars 的 parts 是 [從哪一行, 到哪一行, 狀態]。 */
  function lanes(id, { lines, bars, error }) {
    const cells = bars.map(({ name, parts }, column) => `<span style="grid-area:1/${column + 1}">${escape(name)}</span>${parts.map(([from, to, state], i) =>
      `<i class="${state} ${i ? '' : 'first'} ${i === parts.length - 1 ? 'last' : ''}" style="grid-area:${from + 2}/${column + 1}/${to + 3}"></i>`).join('')}`).join('');
    $(id).innerHTML = `<div class="lanes"><div class="gutter" aria-hidden="true" style="grid-template-rows:repeat(${lines.length + 1},var(--h))">${cells}</div>
      <div class="src" tabindex="0" role="group" aria-label="程式碼"><div class="head">程式</div>${lines.map((line, i) => `<div class="${error?.line === i ? 'wrong' : ''}"><b>${i + 1}</b><span>${escape(line)}</span></div>`).join('')}</div></div>`;
  }

  /** 網址有 ?part= 時，只留下那一段，給教學嵌入。 */
  function embed() {
    const part = new URLSearchParams(location.search).get('part');
    if (!part || !document.querySelector(`section[data-part="${CSS.escape(part)}"]`)) return;
    document.body.classList.add('embed');
    for (const block of document.querySelectorAll('body>section,body>header,body>nav,body>footer')) block.hidden = block.dataset.part !== part;
  }

  return { $, on, escape, code, choose, source, verdict, lanes, embed };
})();
