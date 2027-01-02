/* 生命週期互動圖的計算核心，不碰畫面。
 * scripts/check_lifetimes.mjs 會把這裡的結果拿去和真正的 rustc 比對。 */
globalThis.Lifetimes = (() => {
  'use strict';

  /* ---------- 簽名：回傳的參考借自誰？ ---------- */
  const SIGNATURES = {
    none: 'fn pick(first: &str, second: &str) -> &str {',
    both: "fn pick<'a>(first: &'a str, second: &'a str) -> &'a str {",
    first: "fn pick<'a>(first: &'a str, second: &str) -> &'a str {",
  };
  const BODIES = {
    first: ['    first'],
    second: ['    second'],
    longer: ['    if first.len() > second.len() {', '        first', '    } else {', '        second', '    }'],
  };
  /** 編譯器看呼叫端時只看簽名，所以「可能借自誰」和函式內容無關。 */
  const SOURCES = { none: [], both: ['title', 'backup'], first: ['title'] };

  function picking(signature, body, where) {
    const inside = where === 'inside', show = 'println!("{chosen}");';
    const head = [SIGNATURES[signature], ...BODIES[body], '}', ''];
    const caller = [
      'fn main() {', '    let title = String::from("Rust");', '    let chosen;', '    {',
      '        let backup = String::from("Programming");', '        chosen = pick(&title, &backup);',
      ...(inside ? [`        ${show}`] : []), '    }', ...(inside ? [] : [`    ${show}`]), '}',
    ];
    const lines = [...head, ...caller], at = text => lines.findIndex(line => line.trim().startsWith(text));
    const call = at('chosen = '), print = at('println!'), close = lines.lastIndexOf('    }');
    const sources = SOURCES[signature], dangling = sources.includes('backup') && !inside;
    const error = signature === 'none' ? { line: 0, code: 'E0106', message: 'missing lifetime specifier' }
      : signature === 'first' && body !== 'first' ? { line: lines.findIndex(line => line.trim() === 'second'), code: 'E0621', message: 'explicit lifetime required in the type of `second`' }
        : dangling ? { line: call, code: 'E0597', message: '`backup` does not live long enough' } : null;
    return {
      lines, sources, error, start: head.length,
      bars: [
        { name: 'title', parts: [[at('let title'), lines.length - 1, 'on']] },
        { name: 'backup', parts: [[at('let backup'), close, 'on']] },
        { name: 'chosen', parts: dangling ? [[call, close, 'borrow'], [close + 1, print, 'bad']] : [[call, print, 'borrow']] },
      ],
      out: error ? null : [{ first: 'Rust', second: 'Programming', longer: 'Programming' }[body]],
      program: `${lines.join('\n')}\n`,
    };
  }

  /* ---------- 什麼時候可以省略？ ---------- */
  const QUIZ = [
    { code: 'fn first_word(text: &str) -> &str', needs: false, full: "fn first_word<'a>(text: &'a str) -> &'a str",
      why: '只有一個參考進來，回傳的只可能借自它，編譯器會自動補上。',
      program: 'fn first_word(text: &str) -> &str {\n    text.split(\' \').next().unwrap_or(text)\n}\n\nfn main() {\n    println!("{}", first_word("hello world"));\n}\n' },
    { code: 'fn longer(a: &str, b: &str) -> &str', needs: true, full: "fn longer<'a>(a: &'a str, b: &'a str) -> &'a str",
      why: '有兩個參考進來，編譯器不知道回傳的借自哪一個，要由你說清楚。',
      program: 'fn longer(a: &str, b: &str) -> &str {\n    if a.len() > b.len() { a } else { b }\n}\n\nfn main() {\n    println!("{}", longer("hi", "hello"));\n}\n' },
    { code: 'fn shared(a: &str, b: &str) -> usize', needs: false, full: 'fn shared(a: &str, b: &str) -> usize',
      why: '回傳的是數字，不是參考。沒有借東西出去，就沒有關係要說明。',
      program: 'fn shared(a: &str, b: &str) -> usize {\n    a.len().min(b.len())\n}\n\nfn main() {\n    println!("{}", shared("hi", "hello"));\n}\n' },
    { code: 'fn title(&self, prefix: &str) -> &str', needs: false, full: "fn title<'a>(&'a self, prefix: &str) -> &'a str",
      why: '方法有 <code>&amp;self</code> 時，預設回傳的參考借自 <code>self</code>。',
      program: 'struct Book {\n    name: String,\n}\n\nimpl Book {\n    fn title(&self, prefix: &str) -> &str {\n        println!("{prefix}");\n        &self.name\n    }\n}\n\nfn main() {\n    let book = Book {\n        name: String::from("Rust"),\n    };\n    println!("{}", book.title("書名"));\n}\n' },
    { code: 'struct Excerpt { part: &str }', needs: true, full: "struct Excerpt<'a> { part: &'a str }",
      why: 'struct 裡有參考時一定要寫。這樣編譯器才知道，它不能活得比 <code>part</code> 指向的資料久。',
      program: 'struct Excerpt {\n    part: &str,\n}\n\nfn main() {\n    let excerpt = Excerpt { part: "hi" };\n    println!("{}", excerpt.part);\n}\n' },
    { code: 'fn label(done: bool) -> &str', needs: true, full: "fn label(done: bool) -> &'static str",
      why: '沒有參考進來，所以不是借自參數。這裡回傳的是寫死在程式裡的文字，整個執行期間都在，寫成 <code>\'static</code>。',
      program: 'fn label(done: bool) -> &str {\n    if done { "完成" } else { "進行中" }\n}\n\nfn main() {\n    println!("{}", label(true));\n}\n' },
  ];

  /* ---------- struct 裡放參考 ---------- */
  const HOLDERS = {
    missing: { type: 'struct Note {\n    part: &str,\n}', make: '&text[..5]' },
    borrowed: { type: "struct Note<'a> {\n    part: &'a str,\n}", make: '&text[..5]' },
    owned: { type: 'struct Note {\n    part: String,\n}', make: 'text[..5].to_string()' },
  };
  const ACTIONS = { nothing: null, change: "text.push('!');", release: 'drop(text);' };
  function holding(kind, action) {
    const { type, make } = HOLDERS[kind], does = ACTIONS[action];
    const lines = [...type.split('\n'), '', 'fn main() {', `    let ${action === 'change' ? 'mut ' : ''}text = String::from("hello world");`,
      ...(kind === 'owned' ? ['    let note = Note {', `        part: ${make},`, '    };'] : [`    let note = Note { part: ${make} };`]), ...(does ? [`    ${does}`] : []), '    println!("{}", note.part);', '}'];
    const at = lines.indexOf(`    ${does}`);
    const error = kind === 'missing' ? { line: 1, code: 'E0106', message: 'missing lifetime specifier' }
      : kind === 'owned' || !does ? null
        : action === 'change' ? { line: at, code: 'E0502', message: 'cannot borrow `text` as mutable because it is also borrowed as immutable' }
          : { line: at, code: 'E0505', message: 'cannot move out of `text` because it is borrowed' };
    return { lines, error, out: error ? null : ['hello'], program: `${lines.join('\n')}\n` };
  }

  return { SIGNATURES, BODIES, picking, QUIZ, HOLDERS, ACTIONS, holding };
})();
