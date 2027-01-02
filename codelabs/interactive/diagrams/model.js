/* 互動圖解的計算核心，不碰畫面。
 * scripts/check_diagrams.mjs 會把這裡的結果拿去和真正的 rustc、go 比對。 */
globalThis.Diagrams = (() => {
  'use strict';

  const main = (lines, prelude = '') =>
    `${prelude && `${prelude}\n\n`}fn main() {\n${lines.map(line => line && `    ${line}`).join('\n')}\n}\n`;

  /* ---------- 所有權：移動、複製、借用 ---------- */
  const MOVE_TYPES = {
    String: { init: 'String::from("hi")', shown: 'hi', copy: false, view: 'str' },
    i32: { init: '7', shown: '7', copy: true, view: 'i32' },
  };
  const MOVE_OPS = {
    assign: 'let b = a;',
    clone: 'let b = a.clone();',
    borrow: 'let b = &a;',
    pass: 'consume(a);',
    lend: 'look(&a);',
  };
  function ownership(type, op) {
    const { init, shown, copy, view } = MOVE_TYPES[type];
    const moved = !copy && (op === 'assign' || op === 'pass');
    const named = ['assign', 'clone', 'borrow'].includes(op);
    const lines = [`let a = ${init};`, MOVE_OPS[op], ...(named ? ['println!("b = {b}");'] : []), 'println!("a = {a}");'];
    const prelude = op === 'pass' ? `fn consume(value: ${type}) {\n    println!("收到 {value}");\n}`
      : op === 'lend' ? `fn look(value: &${view}) {\n    println!("看到 {value}");\n}` : '';
    return {
      lines, moved, copy, named,
      program: main(lines, prelude),
      error: moved ? { line: lines.length - 1, code: 'E0382', message: 'borrow of moved value: `a`' } : null,
      out: moved ? null : [named ? `b = ${shown}` : `${op === 'pass' ? '收到' : '看到'} ${shown}`, `a = ${shown}`].join('\n'),
    };
  }

  /* ---------- UTF-8 ---------- */
  function utf8(text, from, to) {
    const encoder = new TextEncoder();
    let at = 0;
    const chars = Array.from(text, char => {
      const bytes = [...encoder.encode(char)], start = at;
      at += bytes.length;
      return { char, start, bytes };
    });
    const edges = new Set([...chars.map(({ start }) => start), at]);
    const valid = from <= to && edges.has(from) && edges.has(to);
    return {
      chars, length: at,
      slice: valid ? chars.filter(({ start }) => start >= from && start < to).map(({ char }) => char).join('') : null,
      badEdge: from > to ? null : [from, to].find(edge => !edges.has(edge)) ?? null,
    };
  }

  /* ---------- ? 提早離開 ---------- */
  const PORT = `fn open_port(line: &str) -> Result<u16, &'static str> {
    let text = line.strip_prefix("port=").ok_or("缺少 port=")?;
    let port: u16 = text.parse().map_err(|_| "不是 0 到 65535 的整數")?;
    if port < 1024 {
        return Err("1024 以下需要管理員權限");
    }
    Ok(port)
}`;
  /** `stop` 是提早離開的那一步，走完全程是 null。 */
  function openPort(line) {
    if (!line.startsWith('port=')) return { stop: 0, error: '缺少 port=' };
    const text = line.slice(5);
    if (!/^\+?[0-9]+$/.test(text) || Number(text) > 65535) return { stop: 1, text, error: '不是 0 到 65535 的整數' };
    const port = Number(text);
    if (port < 1024) return { stop: 2, text, port, error: '1024 以下需要管理員權限' };
    return { stop: null, text, port };
  }

  /* ---------- 迭代器是惰性的 ---------- */
  function pipeline(numbers, take, consume) {
    const events = [], out = [];
    if (consume) {
      for (const n of numbers) {
        if (out.length === take) break;
        const pass = n % 2 === 0;
        events.push({ step: 'filter', n, pass });
        if (!pass) continue;
        events.push({ step: 'map', n });
        out.push(n * n);
      }
    }
    return { events, out };
  }
  const pipelineCode = (take, consume) => [
    'let numbers = [1, 2, 3, 4, 5, 6];',
    `let ${consume ? 'squares: Vec<i32>' : 'squares'} = numbers`,
    '    .iter()',
    '    .filter(|n| *n % 2 == 0)',
    '    .map(|n| n * n)',
    ...(take === Infinity ? [] : [`    .take(${take})`]),
    ...(consume ? ['    .collect();'] : []),
  ].map((line, i, all) => i === all.length - 1 && !line.endsWith(';') ? `${line};` : line);

  /* ---------- 閉包 ---------- */
  const BODIES = {
    read: { code: '|| println!("{note}")', setup: 'let note = String::from("hi");', is: 'Fn' },
    change: { code: '|| count += 1', setup: 'let mut count = 0;', is: 'FnMut' },
    use_up: { code: '|| drop(note)', setup: 'let note = String::from("hi");', is: 'FnOnce' },
  };
  const BOUNDS = { FnOnce: 'f();', FnMut: 'f();\n    f();', Fn: 'f();\n    f();' };
  const RANK = { Fn: 0, FnMut: 1, FnOnce: 2 };
  function closure(body, bound) {
    const { code, setup, is } = BODIES[body];
    const prelude = `fn call(${bound === 'FnMut' ? 'mut ' : ''}f: impl ${bound}()) {\n    ${BOUNDS[bound]}\n}`;
    const fits = RANK[is] <= RANK[bound];
    return {
      fits, is, prelude, lines: [setup, `call(${code});`], program: main([setup, `call(${code});`], prelude),
      error: fits ? null : body === 'change'
        ? { code: 'E0594', message: 'cannot assign to `count`, as it is a captured variable in a `Fn` closure' }
        : { code: 'E0507', message: `cannot move out of \`note\`, a captured variable in an \`${bound}\` closure` },
    };
  }

  /* ---------- 數字轉型 ---------- */
  const INTS = { u8: [8, false], i8: [8, true], u16: [16, false], i16: [16, true] };
  function cast(value, type) {
    const [bits, signed] = INTS[type];
    const [low, high] = signed ? [-(2 ** (bits - 1)), 2 ** (bits - 1) - 1] : [0, 2 ** bits - 1];
    return {
      bits, low, high,
      as: Number(signed ? BigInt.asIntN(bits, BigInt(value)) : BigInt.asUintN(bits, BigInt(value))),
      fits: value >= low && value <= high,
      clamped: Math.min(high, Math.max(low, value)),
    };
  }

  /* ---------- async：時間花在哪裡 ---------- */
  function timeline(durations, mode) {
    const first = Math.min(...durations);
    let clock = 0;
    const bars = durations.map(duration => {
      if (mode === 'lazy') return { from: 0, to: 0, state: 'never' };
      if (mode === 'select') return { from: 0, to: first, state: duration === first ? 'done' : 'cancelled' };
      const from = mode === 'sequence' ? clock : 0;
      clock = from + duration;
      return { from, to: clock, state: 'done' };
    });
    return { bars, total: Math.max(...bars.map(({ to }) => to)), tie: mode === 'select' && durations.filter(d => d === first).length > 1 };
  }

  /* ---------- 泛型：編譯成幾份 ---------- */
  const GENERIC = [
    { rust: 'i32', go: 'int32', shape: 'int32' }, { rust: 'u32', go: 'uint32', shape: 'uint32' },
    { rust: 'f64', go: 'float64', shape: 'float64' }, { rust: 'Celsius', go: 'Celsius', shape: 'float64' },
    { rust: '&Dog', go: '*Dog', shape: '*uint8' }, { rust: '&Cat', go: '*Cat', shape: '*uint8' },
  ];
  function instances(picked) {
    const shapes = new Map();
    for (const type of GENERIC.filter(({ rust }) => picked.includes(rust))) {
      shapes.set(type.shape, [...(shapes.get(type.shape) ?? []), type]);
    }
    return { shapes, dictionaries: picked.length, copies: picked.length };
  }

  /* ---------- Drop 的順序 ---------- */
  const NOISY = `struct Noisy(&'static str);

impl Drop for Noisy {
    fn drop(&mut self) {
        println!("釋放 {}", self.0);
    }
}`;
  function dropOrder(items) {
    const lines = [], bars = [], out = [], alive = [];
    for (const { name, fate } of items) {
      const from = lines.length;
      lines.push(`let ${fate === 'ignore' ? '_' : name} = Noisy("${name}");`);
      if (fate === 'ignore') { bars.push({ name, from, to: from }); out.push(`釋放 ${name}`); } else alive.push({ name, from, fate });
    }
    for (const item of alive.filter(({ fate }) => fate === 'early')) {
      bars.push({ ...item, to: lines.length });
      lines.push(`drop(${item.name});`);
      out.push(`釋放 ${item.name}`);
    }
    lines.push('println!("做事");');
    out.push('做事');
    for (const item of alive.filter(({ fate }) => fate === 'keep').reverse()) {
      bars.push({ ...item, to: lines.length });
      out.push(`釋放 ${item.name}`);
    }
    const place = ({ name }) => items.findIndex(item => item.name === name);
    return { lines, bars: bars.sort((a, b) => place(a) - place(b)), out, program: main(lines, NOISY) };
  }

  /* ---------- 零拷貝解析 ---------- */
  const encodeFrames = words => words.flatMap(word => {
    const bytes = [...new TextEncoder().encode(word)];
    return [bytes.length, ...bytes];
  });
  function readFrames(bytes) {
    const frames = [];
    let at = 0;
    while (at < bytes.length) {
      const from = at + 1, to = from + bytes[at];
      if (to > bytes.length) return { frames, at, error: '內容被截斷' };
      frames.push({ from, to });
      at = to;
    }
    return { frames, at, error: null };
  }

  /* ---------- struct 佈局 ---------- */
  const SIZE = { u8: 1, u16: 2, u32: 4, u64: 8 };
  function place(types, order) {
    const align = Math.max(...types.map(type => SIZE[type])), up = (n, to) => Math.ceil(n / to) * to;
    const offsets = [];
    let end = 0;
    for (const i of order) {
      offsets[i] = up(end, SIZE[types[i]]);
      end = offsets[i] + SIZE[types[i]];
    }
    const size = up(end, align);
    return { size, align, offsets, padding: size - types.reduce((sum, type) => sum + SIZE[type], 0) };
  }
  const layoutC = types => place(types, types.map((_, i) => i));
  /** rustc 不保證順序。對齊大的排前面，是它目前對這類欄位的排法。 */
  const layoutRust = types => place(types, types.map((_, i) => i).sort((a, b) => SIZE[types[b]] - SIZE[types[a]] || a - b));

  /* ---------- 邊界檢查：rustc 1.100.1、x86-64、-O 的組合語言 ---------- */
  /* where：none 沒有檢查、before 進迴圈前檢查、tail 只有湊不滿一組的尾段逐個檢查、each 每次都檢查。
   * bounds 是組合語言裡 panic_bounds_check 的呼叫數，asserts 是切片或 assert! 失敗的呼叫數。 */
  const input = 'data: &[i32]', output = `${input}, out: &mut [i32]`;
  const CHECKS = [
    { name: '加總到 data.len()', params: input, result: 'i32', where: 'none', bounds: 0, asserts: 0, simd: true,
      code: 'let mut sum = 0;\nfor i in 0..data.len() {\n    sum += data[i];\n}\nsum',
      why: '上限就是 <code>data.len()</code>，編譯器能證明 <code>i</code> 不會超出去。產生的機器碼和 <code>data.iter().sum()</code> 相同。' },
    { name: '加總到另一個 len', params: `${input}, len: usize`, result: 'i32', where: 'before', bounds: 1, asserts: 0, simd: true,
      code: 'let mut sum = 0;\nfor i in 0..len {\n    sum += data[i];\n}\nsum',
      why: '<code>len</code> 可能比 <code>data</code> 長，所以檢查不能省。但編譯器把它移到迴圈外，只比較一次。' },
    { name: '寫入 out[i]', params: output, result: '', where: 'tail', bounds: 1, asserts: 0, simd: true,
      code: 'for i in 0..data.len() {\n    out[i] = data[i] * 2;\n}',
      why: '<code>out</code> 可能比 <code>data</code> 短。就算最後會 panic，前面寫入的值也必須留著，所以檢查不能全部提前。編譯器先算出安全的範圍用 SIMD 處理，剩下的再一個一個查。' },
    { name: '改用 zip', params: output, result: '', where: 'none', bounds: 0, asserts: 0, simd: true,
      code: 'for (d, o) in data.iter().zip(out) {\n    *o = *d * 2;\n}',
      why: '兩邊一起走，短的那邊走完就停。沒有索引，也就沒有東西要檢查。' },
    { name: '用資料當索引', params: `${input}, picks: &[usize]`, result: 'i32', where: 'each', bounds: 1, asserts: 0, simd: false,
      code: 'let mut sum = 0;\nfor &i in picks {\n    sum += data[i];\n}\nsum',
      why: '<code>i</code> 的值要到執行時才知道，所以每一次都得檢查。這才是邊界檢查真正會花時間的情況。' },
    { name: '固定索引', params: output, result: '', where: 'each', bounds: 8, asserts: 0, simd: false,
      code: 'out[0] = data[0] * 2;\nout[1] = data[1] * 2;\nout[2] = data[2] * 2;\nout[3] = data[3] * 2;',
      why: '四次讀、四次寫，共八個檢查，乘法也沒辦法合併。' },
    { name: '固定索引，先 assert', params: output, result: '', where: 'before', bounds: 0, asserts: 2, simd: true,
      code: 'assert!(data.len() >= 4);\nassert!(out.len() >= 4);\nout[0] = data[0] * 2;\nout[1] = data[1] * 2;\nout[2] = data[2] * 2;\nout[3] = data[3] * 2;',
      why: '兩個 <code>assert!</code> 換掉八個檢查，四次乘法也合併成一個 SIMD 指令。' },
  ];
  const checkSource = ({ params, result, code }, name = 'run') =>
    `pub fn ${name}(${params})${result && ` -> ${result}`} {\n${code.split('\n').map(line => `    ${line}`).join('\n')}\n}\n`;

  /* ---------- 整數溢位 ---------- */
  const OPERATORS = {
    add: { sign: '+', name: 'add', run: (a, b) => a + b },
    subtract: { sign: '-', name: 'sub', run: (a, b) => a - b },
    multiply: { sign: '*', name: 'mul', run: (a, b) => a * b },
  };
  function arithmetic(type, op, a, b) {
    const { low, high, as, clamped, fits } = cast(OPERATORS[op].run(a, b), type);
    return {
      exact: OPERATORS[op].run(a, b), low, high, fits, wrapped: as, saturated: clamped,
      panic: fits ? null : `attempt to ${op} with overflow`,
    };
  }

  /* ---------- 格式化輸出 ----------
   * kind 是 integer、float 或 text；align 是 ''、<、^、>；fill 是 '' 或一個字元。 */
  const RADIX = { '': 10, x: 16, b: 2 };
  function formatting({ kind, value, width, align, fill, zero, plus, precision, radix }) {
    const number = kind !== 'text', places = precision === null || kind === 'integer' ? '' : `.${precision}`;
    const spec = `${align && fill ? fill : ''}${align}${number && plus ? '+' : ''}${number && zero ? '0' : ''}${width || ''}${places}${kind === 'integer' ? radix : ''}`;
    const digits = kind === 'text' ? Array.from(value).slice(0, precision ?? undefined).join('')
      : kind === 'float' ? (precision === null ? String(Math.abs(value)) : Math.abs(value).toFixed(precision)) : Math.abs(value).toString(RADIX[radix]);
    const sign = number ? (value < 0 ? '-' : plus ? '+' : '') : '', body = sign + digits, room = Math.max(0, width - Array.from(body).length);
    let out;
    if (number && zero) out = sign + '0'.repeat(room) + digits; // 0 會放在正負號後面，而且不管對齊。
    else {
      const side = align || (number ? '>' : '<'), left = side === '<' ? 0 : side === '>' ? room : Math.floor(room / 2), pad = align && fill ? fill : ' ';
      out = pad.repeat(left) + body + pad.repeat(room - left);
    }
    // Go 沒有置中，也不能自己選填充的字元。
    const verb = { integer: { '': 'd', x: 'x', b: 'b' }[radix], float: precision === null ? 'g' : 'f', text: 's' }[kind];
    const possible = align !== '^' && !(align && fill && fill !== ' ') && !(number && zero && align === '<');
    const goLeft = width && (align === '<' || (!align && kind === 'text'));
    const go = possible ? `%${goLeft ? '-' : ''}${number && plus ? '+' : ''}${number && zero ? '0' : ''}${width || ''}${places}${verb}` : null;
    return { spec: spec ? `{:${spec}}` : '{}', out, go };
  }

  return {
    MOVE_TYPES,
    OPERATORS, arithmetic, formatting, MOVE_OPS, ownership, utf8, PORT, openPort, pipeline, pipelineCode, BODIES, BOUNDS, closure,
    INTS, cast, timeline, GENERIC, instances, NOISY, dropOrder, encodeFrames, readFrames,
    SIZE, layoutC, layoutRust, CHECKS, checkSource, main,
  };
})();
