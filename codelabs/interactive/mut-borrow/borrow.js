/* 迷你借用檢查器，以及頁面上的所有範例程式。
 * 只處理沒有分支的程式，判斷方式和 rustc 相同：借用從建立那一行活到最後一次使用。
 * scripts/check_mut_borrow.mjs 會把每一個判斷拿去和真正的 rustc 比對。 */
globalThis.Borrow = (() => {
  'use strict';

  const indent = code => code.length - code.trimStart().length;
  const overlaps = (a, b) => a === b || a.startsWith(`${b}.`) || b.startsWith(`${a}.`);

  /* 每一行可以有：
   *   borrow: { name, place, mut, drop }  建立一個有名字的借用；drop 表示離開作用域時還會用到它
   *   touch:  { place, mut }              只在這一行直接碰原本的資料
   *   uses:   [name]                      用到先前的借用 */
  function lifetimes(lines) {
    return lines.flatMap(({ code, borrow }, from) => {
      if (!borrow) return [];
      let to = from;
      lines.forEach((line, i) => { if (i > from && line.uses?.includes(borrow.name)) to = i; });
      if (borrow.drop) {
        const close = lines.findIndex((line, i) => i > from && indent(line.code) < indent(code));
        to = close < 0 ? lines.length : close;
      }
      return [{ ...borrow, from, to }];
    });
  }

  const describe = (held, want) => want.mut && held.mut
    ? { code: 'E0499', message: `cannot borrow \`${want.place}\` as mutable more than once at a time` }
    : {
      code: 'E0502',
      message: `cannot borrow \`${want.place}\` as ${want.mut ? 'mutable' : 'immutable'} `
        + `because it is also borrowed as ${held.mut ? 'mutable' : 'immutable'}`,
    };

  /** 兩個借用能不能同時存在。能就回傳 null。 */
  const conflict = (held, want) =>
    overlaps(held.place, want.place) && (held.mut || want.mut) ? describe(held, want) : null;

  function check(lines) {
    const live = lifetimes(lines);
    const errors = lines.flatMap(({ borrow, touch }, line) => {
      const want = borrow ?? touch;
      const held = want && live.find(b => b.from < line && b.to > line && conflict(b, want));
      return held ? [{ line, held, want, ...conflict(held, want) }] : [];
    });
    return { live, errors };
  }

  /** 完整、可以直接編譯的程式。 */
  const toRust = ({ prelude = '', lines }) =>
    `${prelude && `${prelude}\n\n`}fn main() {\n${lines.map(({ code }) => `    ${code}\n`).join('')}}\n`;

  const read = place => ({ place, mut: false });
  const write = place => ({ place, mut: true });
  const named = (name, access, drop = false) => ({ name, ...access, drop });

  /* ---------- 排順序 ---------- */
  const PUZZLE = {
    start: { code: 'let mut data = vec![1, 2, 3];' },
    view: { code: 'let view = &data;', borrow: named('view', read('data')) },
    print: { code: 'println!("{view:?}");', uses: ['view'] },
    writer: { code: 'let writer = &mut data;', borrow: named('writer', write('data')) },
    push: { code: 'writer.push(4);', uses: ['writer'] },
  };
  /** 先宣告才能使用，所以這兩對不能對調。 */
  const canSwap = (upper, lower) =>
    !(upper === 'view' && lower === 'print') && !(upper === 'writer' && lower === 'push');
  const puzzle = order => ({
    lines: [PUZZLE.start, ...order.map(key => PUZZLE[key])],
    out: order.indexOf('push') < order.indexOf('print') ? '[1, 2, 3, 4]' : '[1, 2, 3]',
  });

  /* ---------- 先讀再寫 ---------- */
  const PHASE = {
    mixed: {
      lines: [
        { code: 'let mut data = vec![3, 8, 2];' },
        { code: 'for n in &data {', borrow: named('走訪', read('data')) },
        { code: '    if *n > 5 {' },
        { code: '        data.push(0);', touch: write('data') },
        { code: '    }' },
        { code: '}', uses: ['走訪'] },
      ],
    },
    phased: {
      lines: [
        { code: 'let mut data = vec![3, 8, 2];' },
        { code: 'let found = data.iter().any(|n| *n > 5);', touch: read('data') },
        { code: 'if found {' },
        { code: '    data.push(0);', touch: write('data') },
        { code: '}' },
        { code: 'println!("{data:?}");', touch: read('data') },
      ],
      out: '[3, 8, 2, 0]',
    },
    collected: {
      lines: [
        { code: 'let mut data = vec![3, 8, 2];' },
        { code: 'let extra: Vec<i32> = data.iter().filter(|n| **n > 5).map(|n| n * 10).collect();', touch: read('data') },
        { code: 'data.extend(extra);', touch: write('data') },
        { code: 'println!("{data:?}");', touch: read('data') },
      ],
      out: '[3, 8, 2, 80]',
    },
  };
  /** any() 找到就停，所以回傳實際看過幾個。 */
  function readThenWrite(data) {
    const hit = data.findIndex(n => n > 5), found = hit >= 0;
    return { found, looked: found ? hit + 1 : data.length, result: found ? [...data, 0] : data };
  }

  /* ---------- 借用什麼時候結束 ---------- */
  const packet = { code: 'let mut packet = vec![1, 2, 3];' };
  const queue = { code: 'let mut queue = vec![1, 2, 3];' };
  const SCOPE = {
    braces: {
      lines: [
        packet,
        { code: '{' },
        { code: '    let payload = &mut packet[1..];', borrow: named('payload', write('packet')) },
        { code: '    payload[0] = 9;', uses: ['payload'] },
        { code: '}' },
        { code: 'println!("{packet:?}");', touch: read('packet') },
      ],
      out: '[1, 9, 3]',
    },
    plain: {
      lines: [
        packet,
        { code: 'let payload = &mut packet[1..];', borrow: named('payload', write('packet')) },
        { code: 'payload[0] = 9;', uses: ['payload'] },
        { code: 'println!("{packet:?}");', touch: read('packet') },
      ],
      out: '[1, 9, 3]',
    },
    late: {
      lines: [
        packet,
        { code: 'let payload = &mut packet[1..];', borrow: named('payload', write('packet')) },
        { code: 'println!("{packet:?}");', touch: read('packet') },
        { code: 'payload[0] = 9;', uses: ['payload'] },
      ],
    },
    drain: {
      lines: [
        queue,
        { code: 'let mut taken = queue.drain(..1);', borrow: named('taken', write('queue'), true) },
        { code: 'println!("{:?}", taken.next());', uses: ['taken'] },
        { code: 'println!("{queue:?}");', touch: read('queue') },
      ],
    },
    drained: {
      lines: [
        queue,
        { code: '{' },
        { code: '    let mut taken = queue.drain(..1);', borrow: named('taken', write('queue'), true) },
        { code: '    println!("{:?}", taken.next());', uses: ['taken'] },
        { code: '}' },
        { code: 'println!("{queue:?}");', touch: read('queue') },
      ],
      out: 'Some(1)\n[2, 3]',
    },
  };

  /* ---------- 切成兩塊 ---------- */
  const four = { code: 'let mut data = vec![1, 2, 3, 4];' };
  const SPLIT = {
    index: {
      lines: [
        four,
        { code: 'let a = &mut data[0];', borrow: named('a', write('data')) },
        { code: 'let b = &mut data[2];', borrow: named('b', write('data')) },
        { code: '*a = 10;', uses: ['a'] },
        { code: '*b = 30;', uses: ['b'] },
      ],
    },
    split: {
      lines: [
        four,
        { code: 'let (left, right) = data.split_at_mut(2);', borrow: named('left, right', write('data')) },
        { code: 'left[0] = 10;', uses: ['left, right'] },
        { code: 'right[0] = 30;', uses: ['left, right'] },
        { code: 'println!("{data:?}");', touch: read('data') },
      ],
      out: '[10, 2, 30, 4]',
    },
    disjoint: {
      lines: [
        four,
        { code: 'if let Ok([a, b]) = data.get_disjoint_mut([0, 2]) {', borrow: named('a, b', write('data')) },
        { code: '    *a = 10;', uses: ['a, b'] },
        { code: '    *b = 30;', uses: ['a, b'] },
        { code: '}' },
        { code: 'println!("{data:?}");', touch: read('data') },
      ],
      out: '[10, 2, 30, 4]',
    },
  };

  /* ---------- 只借一個欄位 ---------- */
  const STATS = `#[derive(Debug)]
struct Stats {
    rx: u64,
    tx: u64,
}`;
  const stats = { code: 'let mut stats = Stats { rx: 0, tx: 0 };' };
  const METHODS = `${STATS}

impl Stats {
    fn rx(&self) -> &u64 {
        &self.rx
    }

    fn rx_mut(&mut self) -> &mut u64 {
        &mut self.rx
    }
}`;
  /** 方法的簽名只寫了 self，所以借走的是整個 stats。 */
  const ACCESS = {
    '&stats.rx': read('stats.rx'), '&mut stats.rx': write('stats.rx'),
    '&stats.tx': read('stats.tx'), '&mut stats.tx': write('stats.tx'),
    '&stats': read('stats'), '&mut stats': write('stats'),
    'stats.rx()': read('stats'), 'stats.rx_mut()': write('stats'),
  };
  const fields = (a, b) => ({
    prelude: METHODS,
    lines: [
      stats,
      { code: `let a = ${a};`, borrow: named('a', ACCESS[a]) },
      { code: `let b = ${b};`, borrow: named('b', ACCESS[b]) },
      { code: 'println!("{a:?} {b:?}");', uses: ['a', 'b'] },
    ],
  });
  const caller = call => [
    stats,
    { code: 'let tx = &stats.tx;', borrow: named('tx', read('stats.tx')) },
    call,
    { code: 'println!("{tx}");', uses: ['tx'] },
  ];
  const FIELD = {
    whole: {
      prelude: `${STATS}\n\nfn update_stats(stats: &mut Stats) {\n    stats.rx += 1;\n}`,
      lines: caller({ code: 'update_stats(&mut stats);', touch: write('stats') }),
    },
    part: {
      prelude: `${STATS}\n\nfn update_rx(rx: &mut u64) {\n    *rx += 1;\n}`,
      lines: caller({ code: 'update_rx(&mut stats.rx);', touch: write('stats.rx') }),
      out: '0',
    },
  };

  /* ---------- Go 的 append：容量決定 view 看到什麼 ---------- */
  function goAppend(capacity) {
    const old = [1, 2, 3], moved = capacity < 4;
    const data = [...old, 4];
    data[0] = 9;
    return { moved, data, view: moved ? old : data.slice(0, 3) };
  }

  return {
    check, conflict, toRust, puzzle, canSwap, fields, readThenWrite, goAppend,
    ACCESS, PROGRAMS: { PHASE, SCOPE, SPLIT, FIELD },
  };
})();
