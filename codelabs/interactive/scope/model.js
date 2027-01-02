/* 作用域互動圖的計算核心，不碰畫面。
 * scripts/check_scope.mjs 會把這裡的結果拿去和真正的 rustc、go 比對。 */
globalThis.Scope = (() => {
  'use strict';

  const pad = (lines, by = '    ') => lines.map(line => line && by + line).join('\n');
  const rustMain = (lines, before = '') => `${before && `${before}\n\n`}fn main() {\n${pad(lines)}\n}\n`;
  const goMain = (lines, before = '') => `package main\n\nimport "fmt"\n\n${before && `${before}\n\n`}func main() {\n${pad(lines, '\t')}\n}\n`;

  /* ---------- 名字：新的變數，還是改原本的？ ----------
   * bars 的 parts 是 [從哪一行, 到哪一行, 狀態]：on 看得到，hidden 還活著但被蓋住。 */
  const DECLARE = {
    rust: {
      first: { declare: 'let total = 5;', assign: 'let mut total = 5;', retype: 'let total = 5;' },
      next: { declare: 'let total = total + 10;', assign: 'total += 10;', retype: 'let total = format!("{total} 元");' },
      print: text => `println!("${text} {total}");`,
    },
    go: {
      first: { declare: 'total := 5', assign: 'total := 5', retype: 'total := 5' },
      next: { declare: 'total := total + 10', assign: 'total += 10', retype: 'total := fmt.Sprintf("%d 元", total)' },
      print: text => `fmt.Println("${text}", total)`,
    },
  };
  function naming(language, where, op) {
    const { first, next, print } = DECLARE[language], tab = language === 'go' ? '\t' : '    ';
    const made = { declare: '15', assign: '15', retype: '5 元' }[op], fresh = op !== 'assign', inner = where === 'inner';
    const lines = inner
      ? [first[op], '{', tab + next[op], tab + print('裡面'), '}', print('外面')]
      : [first[op], next[op], print('現在')];
    const error = language === 'go' && !inner && fresh ? { line: 1, message: 'no new variables on left side of :=' } : null;
    const last = lines.length - 1;
    const bars = error ? [{ name: 'total', parts: [[0, 0, 'on']] }]
      : !fresh ? [{ name: 'total', parts: [[0, last, 'on']] }]
        : inner ? [{ name: '外層', parts: [[0, 1, 'on'], [2, 3, 'hidden'], [4, 5, 'on']] }, { name: '內層', parts: [[2, 3, 'on']] }]
          : [{ name: '第一個', parts: [[0, 0, 'on'], [1, last, 'hidden']] }, { name: '第二個', parts: [[1, last, 'on']] }];
    return {
      lines, bars, error, fresh,
      out: error ? null : inner ? [`裡面 ${made}`, `外面 ${fresh ? 5 : made}`] : [`現在 ${made}`],
      program: (language === 'go' ? goMain : rustMain)(lines),
    };
  }

  /* ---------- 資源：什麼時候關閉？ ---------- */
  const CONN = {
    rust: `struct Conn(i32);

impl Conn {
    fn open(id: i32) -> Conn {
        println!("open {id}");
        Conn(id)
    }
}

impl Drop for Conn {
    fn drop(&mut self) {
        println!("close {}", self.0);
    }
}`,
    go: `type Conn struct{ id int }

func open(id int) Conn {
	fmt.Println("open", id)
	return Conn{id}
}

func (c Conn) Close() { fmt.Println("close", c.id) }`,
  };
  const LOOPS = {
    defer: count => [`for i := 1; i <= ${count}; i++ {`, '\tconn := open(i)', '\tdefer conn.Close()', '}', 'fmt.Println("迴圈結束")'],
    wrapped: count => [`for i := 1; i <= ${count}; i++ {`, '\tfunc() {', '\t\tconn := open(i)', '\t\tdefer conn.Close()', '\t}()', '}', 'fmt.Println("迴圈結束")'],
    drop: count => [`for i in 1..=${count} {`, '    let _conn = Conn::open(i);', '}', 'println!("迴圈結束");'],
  };
  function closing(style, count) {
    const ids = Array.from({ length: count }, (_, i) => i + 1), lines = LOOPS[style](count);
    const events = style === 'defer'
      ? [...ids.map(id => `open ${id}`), '迴圈結束', ...ids.toReversed().map(id => `close ${id}`)]
      : [...ids.flatMap(id => [`open ${id}`, `close ${id}`]), '迴圈結束'];
    return {
      lines, events, peak: style === 'defer' ? count : 1,
      bars: ids.map(id => ({ id, from: events.indexOf(`open ${id}`), to: events.indexOf(`close ${id}`) })),
      program: style === 'drop' ? rustMain(lines, CONN.rust) : goMain(lines, CONN.go),
    };
  }

  /* ---------- 參考：能不能帶出大括號？ ---------- */
  function escaping(language, way, where) {
    const go = language === 'go', borrow = way === 'borrow', inside = where === 'inside';
    const show = go ? `fmt.Println(${borrow ? '*r' : 'r'})` : 'println!("{r}");';
    const lines = [
      go ? `var r ${borrow ? '*string' : 'string'}` : 'let r;', '{',
      go ? '\tvalue := "hi"' : '    let value = String::from("hi");',
      go ? `\tr = ${borrow ? '&' : ''}value` : `    r = ${borrow ? '&' : ''}value;`,
      ...(inside ? [`${go ? '\t' : '    '}${show}`] : []), '}', ...(inside ? [] : [show]),
    ];
    const close = lines.lastIndexOf('}'), used = inside ? 4 : lines.length - 1, bad = !go && borrow && !inside;
    // Go 的資料活到沒有人用為止；Rust 的資料活到擁有者離開作用域。
    const data = go ? Math.max(close, used) : borrow ? close : 3;
    const bars = [
      { name: 'value', parts: go && used > close ? [[2, close, 'on'], [close + 1, used, 'kept']] : [[2, data, 'on']] },
      { name: 'r', parts: bad ? [[3, close, 'borrow'], [close + 1, used, 'bad']] : [[3, borrow ? used : lines.length - 1, borrow ? 'borrow' : 'on']] },
    ];
    return {
      lines, bars, out: bad ? null : ['hi'],
      error: bad ? { line: 3, code: 'E0597', message: '`value` does not live long enough' } : null,
      program: (go ? goMain : rustMain)(lines),
    };
  }

  /* ---------- pub：誰看得到？ ---------- */
  const ITEMS = {
    price: ['shop', 'price'], discount: ['shop', 'discount'], open: ['shop', 'vault', 'open'], code: ['shop', 'vault', 'code'],
  };
  const PLACES = { main: [], shop: ['shop'], vault: ['shop', 'vault'] };
  const ALWAYS = ['price', 'open'];
  /** `shown` 是加了 pub 的名字。能用就回傳 null，否則是第一個擋住的名字。 */
  function access(shown, from, item) {
    const here = PLACES[from], path = ITEMS[item];
    const blocked = path.findIndex((name, depth) => depth > 0 && !shown.includes(name) && !ALWAYS.includes(name)
      && !path.slice(0, depth).every((part, i) => here[i] === part)); // 私有的東西，只有所在模組和它的子模組看得到。
    return blocked < 0 ? null : { code: 'E0603', message: `${path[blocked] === 'vault' ? 'module' : 'function'} \`${path[blocked]}\` is private` };
  }
  function visibility(shown, from, item) {
    const pub = name => shown.includes(name) ? 'pub ' : '', call = `crate::${ITEMS[item].join('::')}();`;
    const caller = (place, by) => from === place ? ['', `${by}pub fn caller() {`, `${by}    ${call}`, `${by}}`] : [];
    const lines = ['mod shop {', '    pub fn price() {}', '', `    ${pub('discount')}fn discount() {}`, '',
      `    ${pub('vault')}mod vault {`, '        pub fn open() {}', '', `        ${pub('code')}fn code() {}`, ...caller('vault', '        '), '    }',
      ...caller('shop', '    '), '}', '', 'fn main() {', ...(from === 'main' ? [`    ${call}`] : []), '}'];
    if (from !== 'main') lines.splice(-2, 2, 'fn main() {}');
    return { lines, error: access(shown, from, item), at: lines.findIndex(line => line.trim() === call), program: `${lines.join('\n')}\n` };
  }

  return { naming, closing, escaping, access, visibility, ITEMS, PLACES, LOOPS };
})();
