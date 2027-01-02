#!/usr/bin/env node
// 檢查互動圖解：計算結果要和真正的 rustc、go 相同，教學裡嵌入的圖都要存在。
// 用法：node scripts/check_diagrams.mjs [--codegen]
//   --codegen 另外比對組合語言與符號表。這些是編譯器的實作細節，換版本就可能不同，所以 CI 不檢查。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { go, product, rejects, run, runChecks, rust, temp } from './toolchain.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
await import(join(ROOT, 'codelabs/interactive/diagrams/model.js'));
const D = globalThis.Diagrams, q = JSON.stringify;

const checks = {
  async 所有權與閉包() {
    const cases = [
      ...product(Object.keys(D.MOVE_TYPES), Object.keys(D.MOVE_OPS)).map(args => D.ownership(...args)),
      ...product(Object.keys(D.BODIES), Object.keys(D.BOUNDS)).map(args => D.closure(...args)),
    ];
    const actual = await rejects('borrow', cases.map(({ program }) => program));
    cases.forEach(({ program, error }, i) =>
      assert.deepEqual(actual[i].map(({ code, message }) => ({ code, message })), error ? [{ code: error.code, message: error.message }] : [], program));
    const good = cases.filter(({ out }) => out);
    const body = good.map(({ program }, i) => `mod p${i} {\n${program.replace('fn main', 'pub fn main')}}\n`).join('');
    const lines = await rust('owned', `${body}fn main() {\n${good.map((_, i) => `p${i}::main();`).join('\n')}\n}`);
    assert.equal(lines.join('\n'), good.map(({ out }) => out).join('\n'));
    return cases.length;
  },
  async 字串切片() {
    const texts = ['Rust 入門', 'añ', '👨‍👩‍👧', 'abc', ''];
    const cases = texts.flatMap(text => {
      const { length } = D.utf8(text, 0, 0), edges = Array.from({ length: length + 1 }, (_, i) => i);
      return product([text], edges, edges);
    });
    const lines = await rust('utf8', `fn main() { for (t, a, b) in [${cases.map(([t, a, b]) => `(${q(t)}, ${a}usize, ${b}usize)`)}] {
      println!("{} {} {:?}", t.len(), t.chars().count(), t.get(a..b).map(str::as_bytes)); } }`);
    cases.forEach(([text, from, to], i) => {
      const { length, chars, slice } = D.utf8(text, from, to);
      const bytes = slice === null ? 'None' : `Some([${[...new TextEncoder().encode(slice)].join(', ')}])`;
      assert.equal(lines[i], `${length} ${chars.length} ${bytes}`, `${text} ${from}..${to}`);
    });
    return cases.length;
  },
  async 提早離開() {
    const inputs = ['port=8080', 'port=http', '8080', 'port=70000', 'port=80', 'port=', 'port=+9000', 'port=-1', 'port=65535', 'port=65536', 'port=1024', 'port=1023', '', 'port= 8080', 'port=99999999999999999999'];
    const lines = await rust('port', `${D.PORT}\nfn main() { for line in [${inputs.map(q)}] { println!("{:?}", open_port(line)); } }`);
    inputs.forEach((input, i) => {
      const { error, port } = D.openPort(input);
      assert.equal(lines[i], error ? `Err(${q(error)})` : `Ok(${port})`, input);
    });
    return inputs.length;
  },
  async 迭代器() {
    const numbers = [1, 2, 3, 4, 5, 6], takes = [1, 2, 3, Infinity];
    const lines = await rust('iter', `fn main() {${takes.map(take => `{
      let out: Vec<i32> = [1, 2, 3, 4, 5, 6].iter().filter(|n| { print!("f{n} "); *n % 2 == 0 }).map(|n| { print!("m{n} "); n * n })
        ${take === Infinity ? '' : `.take(${take})`}.collect(); println!("{out:?}"); }`).join('')}
      let _lazy = [1, 2].iter().map(|n| print!("m{n} ")); println!("lazy"); }`);
    takes.forEach((take, i) => {
      const { events, out } = D.pipeline(numbers, take, true);
      assert.equal(lines[i], `${events.map(({ step, n }) => `${step[0]}${n} `).join('')}[${out.join(', ')}]`);
    });
    assert.equal(lines[4], 'lazy');
    assert.equal(D.pipeline(numbers, 2, false).events.length, 0);
    await rejects('pipe', product([1, 2, 3, Infinity], [true, false]).map(args => D.main(D.pipelineCode(...args))))
      .then(all => assert.ok(all.every(errors => !errors.length)));
    return takes.length + 1;
  },
  async 數字轉型() {
    const values = [300, -1, 0, 44, 127, 128, 255, 256, -128, -129, 32767, 32768, 65535, 65536, -32769, 2147483647, -2147483648];
    const cases = product(values, Object.keys(D.INTS));
    const [lines, go] = await Promise.all([
      rust('cast', `fn main() {${cases.map(([v, t]) => `println!("{} {:?} {}", ${v}_i32 as ${t}, ${t}::try_from(${v}_i32).ok(), (${v}_i32).clamp(${t}::MIN as i32, ${t}::MAX as i32));`).join('\n')}}`),
      (async () => {
        const names = { u8: 'uint8', i8: 'int8', u16: 'uint16', i16: 'int16' }, file = temp('cast.go');
        writeFileSync(file, `package main\nimport "fmt"\nfunc main() { for _, v := range []int32{${values}} { fmt.Println(${Object.keys(D.INTS).map(t => `${names[t]}(v)`)}) } }`);
        return (await run('go', ['run', file])).stdout.trim().split(/\s+/);
      })(),
    ]);
    cases.forEach(([value, type], i) => {
      const { as, fits, clamped } = D.cast(value, type);
      assert.equal(lines[i], `${as} ${fits ? `Some(${value})` : 'None'} ${clamped}`, `${value} as ${type}`);
      assert.equal(go[i], String(as), `Go ${type}(${value})`);
    });
    return cases.length;
  },
  async 釋放順序() {
    const cases = product(...['guard', 'file', 'timer'].map(name => ['keep', 'early', 'ignore'].map(fate => ({ name, fate })))).map(D.dropOrder);
    const lines = await rust('drops', `${D.NOISY}\n${cases.map(({ lines: body }, i) => `fn p${i}() {\n${body.join('\n')}\n}`).join('\n')}
      fn main() { ${cases.map((_, i) => `p${i}();`).join(' ')} }`);
    assert.deepEqual(lines, cases.flatMap(({ out }) => out));
    return cases.length;
  },
  async 零拷貝() {
    const tutorial = readFileSync(join(ROOT, 'codelabs/tutorials/rust-ownership-design.md'), 'utf8');
    const source = tutorial.match(/\/\/\/ 取出 `buf` 最前面的一段[\s\S]*?\n}\n/)[0];
    const cases = [['up', 'job'], ['up'], [], ['', 'x'], ['入門']].map(D.encodeFrames);
    cases.push([5, 120], [2, 117, 112, 9, 106, 111, 98], [0], [1]);
    const lines = await rust('frames', `${source}\nfn main() { for input in [${cases.map(bytes => `vec![${bytes.map(b => `${b}_u8`)}]`)}] {
      let base = input.as_ptr() as usize; let mut buf = input.as_slice();
      while !buf.is_empty() { match read_frame(&mut buf) { Ok(f) => { let at = f.as_ptr() as usize - base; print!("{}..{} ", at, at + f.len()); } Err(e) => { print!("{e} "); break; } } }
      println!("{}", input.len() - buf.len()); } }`);
    cases.forEach((bytes, i) => {
      const { frames, error, at } = D.readFrames(bytes);
      assert.equal(lines[i], [...frames.map(({ from, to }) => `${from}..${to}`), ...(error ? [error] : []), at].join(' '));
    });
    return cases.length;
  },
  async 佈局() {
    const types = Object.keys(D.SIZE), cases = [...product(types, types, types), ...product(types, types, types, types)];
    const fields = list => list.map((type, i) => `f${i}: ${type}`).join(', ');
    const lines = await rust('layout', `use std::mem::{offset_of, size_of};\n${cases.map((list, i) =>
      `struct R${i} { ${fields(list)} }\n#[repr(C)] struct C${i} { ${fields(list)} }`).join('\n')}
      fn main() {${cases.map((list, i) => `println!("{} {} {:?}", size_of::<R${i}>(), size_of::<C${i}>(), [${list.map((_, f) => `offset_of!(C${i}, f${f})`)}]);`).join('\n')}}`);
    cases.forEach((list, i) => {
      const c = D.layoutC(list);
      assert.equal(lines[i], `${D.layoutRust(list).size} ${c.size} [${c.offsets.join(', ')}]`, list.join(' '));
    });
    return cases.length;
  },
  async 非同步() {
    // 同一組數字由 examples/async-tokio/tests/timeline.rs 用 tokio 的虛擬時間驗證。
    const test = readFileSync(join(ROOT, 'examples/async-tokio/tests/timeline.rs'), 'utf8');
    const durations = test.match(/DURATIONS: \[u64; 3\] = \[(.*?)\]/)[1].split(',').map(Number);
    for (const mode of ['sequence', 'join', 'select', 'lazy']) {
      const { total, bars } = D.timeline(durations, mode);
      const done = bars.filter(({ state }) => state === 'done').length;
      assert.ok(test.includes(`("${mode}", ${total}, ${done})`), `${mode} ${total} ${done}`);
    }
    return 4;
  },
  async 溢位() {
    const samples = { u8: [0, 1, 2, 10, 100, 250, 255], i8: [-128, -100, -1, 0, 1, 50, 127], u16: [0, 1, 255, 300, 65535] };
    const cases = Object.entries(samples).flatMap(([type, values]) => product([type], Object.keys(D.OPERATORS), values, values));
    const rows = cases.map(([type, op, a, b]) => {
      const { sign, name } = D.OPERATORS[op];
      return `show(|| (black_box(${a}_${type}) ${sign} black_box(${b}_${type})) as i64); println!("{} {} {:?}", (${a}_${type}).wrapping_${name}(${b}), (${a}_${type}).saturating_${name}(${b}), (${a}_${type}).checked_${name}(${b}));`;
    });
    const source = `use std::hint::black_box;
      fn show(run: impl Fn() -> i64 + std::panic::UnwindSafe) { match std::panic::catch_unwind(run) { Ok(n) => print!("{n} "), Err(e) => print!("{} ", e.downcast_ref::<String>().cloned().or(e.downcast_ref::<&str>().map(|s| s.to_string())).unwrap().replace(' ', "_")) } }
      fn main() { std::panic::set_hook(Box::new(|_| {})); ${rows.join('\n')} }`;
    const goNames = { u8: 'uint8', i8: 'int8', u16: 'uint16' };
    const [debug, release, fromGo] = await Promise.all([
      rust('overflow-debug', source), rust('overflow-release', source, ['-C', 'opt-level=2']),
      go('overflow', `package main\n\nimport "fmt"\n\nfunc main() {\n${cases.map(([type, op, a, b]) =>
        `\t{ var a, b ${goNames[type]} = ${a}, ${b}; fmt.Println(a ${D.OPERATORS[op].sign} b) }`).join('\n')}\n}\n`),
    ]);
    cases.forEach(([type, op, a, b], i) => {
      const { exact, fits, wrapped, saturated, panic } = D.arithmetic(type, op, a, b), label = `${type} ${a} ${op} ${b}`;
      const rest = `${wrapped} ${saturated} ${fits ? `Some(${exact})` : 'None'}`;
      assert.equal(debug[i], `${fits ? exact : panic.replaceAll(' ', '_')} ${rest}`, label);
      assert.equal(release[i], `${wrapped} ${rest}`, label);
      assert.equal(fromGo.lines[i], String(wrapped), `Go ${label}`);
    });
    return cases.length;
  },
  async 格式化() {
    const common = [[0, 4, 8, 11], ['', '<', '^', '>'], ['', '*', '-']], flags = [false, true];
    const cases = [
      ...product(['integer'], [42, -7, 255], ...common, flags, flags, [null], ['', 'x', 'b']).filter(([, value, , , , , , , radix]) => value > 0 || !radix),
      ...product(['float'], [3.14159, -2.7183, 1234.567], ...common, flags, flags, [null, 0, 1, 2, 3], ['']),
      ...product(['text'], ['Rust', '你好'], ...common, [false], [false], [null, 1, 3], ['']),
    ].map(([kind, value, width, align, fill, zero, plus, precision, radix]) => ({ kind, value, width, align, fill, zero, plus, precision, radix }));
    const literal = ({ kind, value }) => kind === 'text' ? q(value) : kind === 'float' ? `${value}_f64` : `${value}_i32`;
    const results = cases.map(D.formatting), withGo = cases.map((_, i) => i).filter(i => results[i].go);
    const [lines, fromGo] = await Promise.all([
      rust('format', `fn main() {\n${cases.map((item, i) => `println!("[${results[i].spec}]", ${literal(item)});`).join('\n')}\n}`),
      go('format', `package main\n\nimport "fmt"\n\nfunc main() {\n${withGo.map(i => `\tfmt.Printf("[${results[i].go}]\\n", ${cases[i].kind === 'text' ? q(cases[i].value) : cases[i].value})`).join('\n')}\n}\n`),
    ]);
    cases.forEach((item, i) => assert.equal(lines[i], `[${results[i].out}]`, `${results[i].spec} ${q(item)}`));
    withGo.forEach((i, at) => assert.equal(fromGo.lines[at], `[${results[i].out}]`, `Go ${results[i].go} ${q(cases[i])}`));
    return `${cases.length}（Go ${withGo.length}）`;
  },
  async 嵌入() {
    // 教學裡 ?part= 指定的元件必須存在。
    const pages = {};
    let count = 0;
    for (const name of readdirSync(join(ROOT, 'codelabs/tutorials')).filter(file => file.endsWith('.md'))) {
      const text = readFileSync(join(ROOT, 'codelabs/tutorials', name), 'utf8');
      for (const [link, page, part] of text.matchAll(/rust-practice\/([\w-]+)\/\?part=([\w-]+)/g)) {
        pages[page] ??= readFileSync(join(ROOT, 'codelabs/interactive', page, 'index.html'), 'utf8');
        assert.ok(pages[page].includes(`data-part="${part}"`), `${name}：找不到 ${link}`);
        count++;
      }
    }
    return count;
  },
};

if (process.argv.includes('--codegen')) {
  checks.組合語言 = async () => {
    const file = temp('asm.rs');
    writeFileSync(file, `#![crate_type = "lib"]\n${D.CHECKS.map((item, i) => `#[unsafe(no_mangle)]\n${D.checkSource(item, `check_${i}`)}`).join('\n')}`);
    await run('rustc', ['--edition', '2024', '-C', 'opt-level=3', '--emit', 'asm', '-o', temp('asm.s'), file]);
    const asm = readFileSync(temp('asm.s'), 'utf8');
    D.CHECKS.forEach(({ name, bounds, asserts, simd }, i) => {
      const body = asm.match(new RegExp(`^check_${i}:\\n([\\s\\S]*?)\\n\\.Lfunc_end`, 'm'))?.[1]
        ?? asm.match(new RegExp(`^check_${asm.match(new RegExp(`check_${i}\\s*=\\s*check_(\\d)`))?.[1]}:\\n([\\s\\S]*?)\\n\\.Lfunc_end`, 'm'))[1];
      const calls = pattern => (body.match(new RegExp(`(?:call|jmp)\\S*\\s+.*(?:${pattern})`, 'g')) ?? []).length;
      assert.deepEqual({ bounds: calls('panic_bounds_check'), asserts: calls('slice\\w*fail|panicking5panic'), simd: /\b(paddd|pslld)\b.*xmm/.test(body) },
        { bounds, asserts, simd }, name);
    });
    return D.CHECKS.length;
  };
  checks.單態化 = async () => {
    const all = D.GENERIC.map(({ rust: name }) => name), { shapes } = D.instances(all);
    const file = temp('mono.rs'), go = temp('mono.go');
    writeFileSync(file, `use std::hint::black_box; trait Size { fn size(&self) -> i64; }
      struct Celsius(f64); struct Dog(i64); struct Cat(i64);
      impl Size for i32 { fn size(&self) -> i64 { *self as i64 } } impl Size for u32 { fn size(&self) -> i64 { *self as i64 + 1 } }
      impl Size for f64 { fn size(&self) -> i64 { *self as i64 } } impl Size for Celsius { fn size(&self) -> i64 { self.0 as i64 + 1 } }
      impl Size for &Dog { fn size(&self) -> i64 { self.0 } } impl Size for &Cat { fn size(&self) -> i64 { self.0 * 2 } }
      #[inline(never)] fn total<T: Size>(items: &[T]) -> i64 { items.iter().map(Size::size).sum() }
      fn main() { println!("{}", total(black_box(&[1_i32])) + total(black_box(&[1_u32])) + total(black_box(&[1.0_f64])) + total(black_box(&[Celsius(1.0)])) + total(black_box(&[&Dog(1)])) + total(black_box(&[&Cat(1)]))); }`);
    writeFileSync(go, `package main\ntype Celsius float64\ntype Dog struct{ n int }\ntype Cat struct{ n int }\n//go:noinline\nfunc Total[T any](items []T) int { return len(items) }
      func main() { println(${D.GENERIC.map(({ go: name }) => `Total([]${name}{})`)}) }`);
    await Promise.all([run('rustc', ['-O', '--edition', '2024', '-A', 'warnings', '-o', temp('mono'), file]), run('go', ['build', '-o', temp('mono-go'), go])]);
    const [rustNames, goNames] = await Promise.all([run('nm', ['-C', temp('mono')]), run('go', ['tool', 'nm', temp('mono-go')])]);
    assert.equal(rustNames.stdout.match(/mono::total/g).length, all.length);
    assert.deepEqual([...goNames.stdout.matchAll(/T main\.Total\[go\.shape\.(.*?)\]/g)].map(m => m[1]).sort(), [...shapes.keys()].sort());
    assert.equal(goNames.stdout.match(/main\.\.dict\.Total/g).length, all.length);
    return all.length;
  };
}

await runChecks('diagrams', checks);
