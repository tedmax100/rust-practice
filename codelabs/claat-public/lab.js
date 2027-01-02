/* 教學頁的互動功能：
 *   1. 完整的 Rust 範例可以直接在頁面上編輯、執行，由 play.rust-lang.org 編譯。
 *   2. 只含一個 ?part= 連結的段落，換成嵌入的互動圖。
 * 由 apply_devsite_theme.py 加進每一頁。程式碼區塊的外框來自 codelab-elements.js。 */
(() => {
  'use strict';

  const SITE = 'https://tedmax100.github.io/rust-practice/';
  const SOURCE = 'https://github.com/tedmax100/rust-practice/blob/main/';
  const PLAYGROUND = 'https://play.rust-lang.org/';
  const EDITION = '2021'; // 和 scripts/check_snippets.py 相同。
  const element = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
  /** 輸出用的 pre。標上 data-enhanced，codelab-elements.js 才不會替它加工具列。 */
  const output = text => {
    const pre = element('pre', '', text);
    pre.dataset.enhanced = 'true';
    return pre;
  };
  const button = text => Object.assign(element('button', 'lab-btn', text), { type: 'button' });

  /* ---------- 執行 Rust ---------- */
  const NOISE = /^\s*(Compiling|Finished|Running|Downloading|Downloaded|Doc-tests) .*$|^error: could not compile .*$|^For more information about .*$|^warning: `playground` .*$|^Some errors have detailed explanations.*$|^error: test failed.*$|^note: run with `RUST_BACKTRACE.*$|^\s*= note: `#\[warn\(.*$/;
  const tidy = text => text.split('\n').filter(line => !NOISE.test(line)).join('\n').replace(/\n{3,}/g, '\n\n').trim();

  /** 把 Playground 的回應整理成標題和內容。 */
  function read({ success, stdout, stderr, exitDetail }, tests) {
    const log = tidy(stderr), codes = [...new Set(stderr.match(/^error\[E\d+\]/gm) ?? [])].map(text => text.slice(6, -1));
    const panicked = /^thread '.*' .*panicked at/m.test(stderr);
    if (tests && /^test result:/m.test(stdout)) {
      const count = name => stdout.match(new RegExp(`(\\d+) ${name}`))[1];
      return { ok: success, title: success ? `${count('passed')} 個測試全部通過` : `${count('failed')} 個測試失敗`, body: success ? '' : tidy(stdout) };
    }
    if (success) return { ok: true, title: stdout ? '執行結果' : '執行完成，沒有印出任何東西', body: stdout.trimEnd(), warnings: log };
    if (panicked) return { ok: false, title: '執行時 panic', body: [stdout.trimEnd(), log].filter(Boolean).join('\n\n') };
    if (/^error/m.test(stderr)) return { ok: false, title: `編譯不過${codes.length ? `：${codes.join('、')}` : ''}`, body: log };
    return { ok: false, title: `程式沒有正常結束：${exitDetail}`, body: [stdout.trimEnd(), log].filter(Boolean).join('\n\n') };
  }

  async function execute(code, tests) {
    const response = await fetch(`${PLAYGROUND}execute`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ channel: 'stable', mode: 'debug', edition: EDITION, crateType: 'bin', tests, backtrace: false, code }),
      signal: AbortSignal.timeout(40_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }

  function makeRunnable(wrapper, code) {
    const original = code.innerHTML, text = () => code.textContent;
    const counter = /^\/\/ 反例/.test(text());
    const bar = element('div', 'lab-bar'), out = element('div', 'lab-out');
    const run = button(counter ? '執行，看編譯器怎麼說' : '執行'), edit = button('編輯'), reset = button('還原');
    const open = Object.assign(element('a', 'lab-link', '在 Playground 開啟'), { target: '_blank', rel: 'noopener' });
    run.classList.add('lab-main');
    run.title = '程式會送到 play.rust-lang.org 編譯並執行';
    reset.hidden = true;
    out.hidden = true;
    out.setAttribute('role', 'status');
    const actions = [[run, false]];
    bar.append(run);
    if (/#\[test\]/.test(text())) {
      const test = button('跑測試');
      test.title = run.title;
      actions.push([test, true]);
      bar.append(test);
    }
    bar.append(edit, reset, open);
    wrapper.append(bar, out);

    const link = () => { open.href = `${PLAYGROUND}?version=stable&edition=${EDITION}&code=${encodeURIComponent(text())}`; };
    link();
    for (const [trigger, tests] of actions) trigger.addEventListener('click', async () => {
      const all = actions.map(([item]) => item);
      all.forEach(item => { item.disabled = true; });
      out.hidden = false;
      out.className = 'lab-out';
      out.replaceChildren(element('strong', '', '正在 play.rust-lang.org 編譯…'));
      try {
        const { ok, title, body, warnings } = read(await execute(text(), tests), tests);
        out.classList.add(ok ? 'lab-ok' : 'lab-bad');
        out.replaceChildren(element('strong', '', ok && counter && !tests && code.dataset.edited ? `${title}（你修好了）` : title));
        if (body) out.append(output(body));
        if (warnings) {
          const details = element('details', '');
          details.open = !body;
          details.append(element('summary', '', '編譯器警告'), output(warnings));
          out.append(details);
        }
      } catch (error) {
        out.classList.add('lab-bad');
        out.replaceChildren(element('strong', '', error.name === 'TimeoutError' ? '等太久了，請再試一次' : '連不上 Rust Playground'),
          element('p', '', '可以改用右邊的「在 Playground 開啟」，或複製到自己的電腦執行。'));
      }
      all.forEach(item => { item.disabled = false; });
    });

    const editing = on => {
      // 不支援 plaintext-only 的瀏覽器會丟出 SyntaxError。
      try { code.contentEditable = on ? 'plaintext-only' : 'false'; } catch { code.contentEditable = on; }
      code.classList.toggle('lab-editing', on);
      edit.textContent = on ? '完成' : '編輯';
      if (on) {
        Object.assign(code, { spellcheck: false });
        code.setAttribute('role', 'textbox');
        code.setAttribute('aria-multiline', 'true');
        code.setAttribute('aria-label', '編輯程式，按 Esc 結束');
        code.focus();
      }
    };
    edit.addEventListener('click', () => editing(!code.classList.contains('lab-editing')));
    reset.addEventListener('click', () => {
      code.innerHTML = original;
      delete code.dataset.edited;
      reset.hidden = true;
      link();
    });
    code.addEventListener('input', () => {
      code.dataset.edited = 'true';
      reset.hidden = false;
      link();
    });
    code.addEventListener('keydown', event => {
      if (!code.classList.contains('lab-editing')) return;
      event.stopPropagation(); // 避免方向鍵切換章節。
      if (event.key === 'Escape') { editing(false); edit.focus(); }
      if (event.key === 'Tab' && !event.shiftKey) { event.preventDefault(); document.execCommand('insertText', false, '    '); }
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); run.click(); }
    });
  }

  function enhanceCode(wrapper) {
    wrapper.dataset.lab = 'true';
    const code = wrapper.querySelector('pre code.language-rust');
    if (!code) return;
    const excerpt = code.textContent.match(/^\/\/ excerpt: (\S+)/);
    if (excerpt) {
      const bar = element('div', 'lab-bar');
      bar.append(Object.assign(element('a', 'lab-link', '在 GitHub 看完整檔案'), { href: SOURCE + excerpt[1], target: '_blank', rel: 'noopener' }));
      wrapper.append(bar);
    } else if (/\bfn main\(/.test(code.textContent)) makeRunnable(wrapper, code);
  }

  /* ---------- 嵌入互動圖 ---------- */
  function enhanceLink(link) {
    const paragraph = link.closest('p');
    if (!paragraph || paragraph.textContent.trim() !== link.textContent.trim() || !link.href.startsWith(SITE)) return;
    const title = link.textContent.trim().replace(/^互動圖：/, ''), local = new URL(`../${link.href.slice(SITE.length)}`, location.href);
    const figure = element('figure', 'lab-figure'), frame = element('iframe', '');
    Object.assign(frame, { title, loading: 'lazy', src: local.href });
    frame.addEventListener('load', () => {
      const page = frame.contentDocument;
      if (!page?.body) return;
      page.documentElement.dataset.theme = 'light'; // 教學頁只有淺色。
      for (const anchor of page.querySelectorAll('a[href^="http"]')) anchor.target = '_blank';
      const fit = () => { const height = page.body.offsetHeight; if (height) frame.style.height = `${height}px`; };
      new frame.contentWindow.ResizeObserver(fit).observe(page.body);
      fit();
    });
    const caption = element('figcaption', '', `${title}　`);
    link.textContent = '在新分頁開啟';
    caption.append(link);
    figure.append(frame, caption);
    paragraph.replaceWith(figure);
  }

  function enhance() {
    document.querySelectorAll('.codelab-code-wrapper:not([data-lab])').forEach(enhanceCode);
    document.querySelectorAll(`google-codelab-step p > a[href^="${SITE}"][href*="?part="]`).forEach(enhanceLink);
  }
  const start = () => {
    enhance();
    let queued = false;
    new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; enhance(); });
    }).observe(document.body, { childList: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
