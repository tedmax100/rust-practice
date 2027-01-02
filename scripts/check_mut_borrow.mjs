#!/usr/bin/env node
// 檢查 &mut 互動頁：頁面上的借用判斷、錯誤訊息與執行結果，都要和真正的 rustc、go 相同。
// 用法：node scripts/check_mut_borrow.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
await import(join(ROOT, 'codelabs/interactive/mut-borrow/borrow.js'));
const B = globalThis.Borrow;
const work = mkdtempSync(join(tmpdir(), 'mut-borrow-'));

/** 四行程式所有合法的排列。 */
function orders(left = ['view', 'print', 'writer', 'push'], done = []) {
  if (!left.length) return [done];
  return left.flatMap(key => left.some(other => other !== key && !B.canSwap(other, key))
    ? [] : orders(left.filter(other => other !== key), [...done, key]));
}

const programs = [
  ...orders().map(order => [order.join(' '), B.puzzle(order)]),
  ...Object.keys(B.ACCESS).flatMap(a => Object.keys(B.ACCESS).map(b => [`${a} + ${b}`, B.fields(a, b)])),
  ...Object.entries(B.PROGRAMS).flatMap(([group, items]) =>
    Object.entries(items).map(([name, program]) => [`${group}.${name}`, program])),
];
assert.equal(orders().length, 6);

function rustc(source, output) {
  const file = join(work, 'program.rs');
  writeFileSync(file, source);
  const { stderr, error } = spawnSync('rustc', ['--edition', '2024', '--error-format=json',
    '-A', 'warnings', '-o', output, file], { encoding: 'utf8' });
  if (error) throw error;
  return stderr.split('\n').filter(Boolean).map(text => JSON.parse(text))
    .filter(({ level, code }) => level === 'error' && code);
}

try {
  // 全部放進同一個檔案，每支程式一個 mod，一次編譯就能拿到所有錯誤。
  let source = 'fn main() {}\n';
  const starts = programs.map(([, program], i) => {
    source += `mod p${i} {\n`;
    const before = source + B.toRust(program).split('fn main() {\n')[0] + 'fn main() {\n';
    source += `${B.toRust(program)}}\n`;
    return before.split('\n').length;
  });
  const actual = programs.map(() => []);
  for (const { code, message, spans } of rustc(source, join(work, 'all'))) {
    const at = spans.find(span => span.is_primary).line_start;
    const i = starts.findLastIndex(start => start <= at);
    actual[i].push({ line: at - starts[i], code: code.code, message });
  }
  let rejected = 0;
  programs.forEach(([name, { lines }], i) => {
    const expected = B.check(lines).errors.map(({ line, code, message }) => ({ line, code, message }));
    assert.deepEqual(expected, actual[i], `${name}：頁面的判斷和 rustc 不同`);
    if (expected.length) rejected++;
  });

  // 編譯得過的範例要符合 rustfmt，而且印出頁面上寫的結果。
  let ran = 0;
  for (const [name, program] of programs.filter(([, { out }]) => out !== undefined)) {
    if (B.check(program.lines).errors.length) continue;
    const binary = join(work, 'run');
    assert.deepEqual(rustc(B.toRust(program), binary), [], name);
    assert.equal(execFileSync(binary, { encoding: 'utf8' }).trim(), program.out, name);
    execFileSync('rustfmt', ['--check', '--edition', '2024', '--config-path', join(ROOT, 'rustfmt.toml'),
      join(work, 'program.rs')], { stdio: ['ignore', 'inherit', 'inherit'] });
    ran++;
  }

  // Go 的 append：容量夠不夠，view 看到的結果不同。
  for (const capacity of [3, 4]) {
    const file = join(work, 'main.go');
    writeFileSync(file, `package main

import "fmt"

func main() {
	data := make([]int, 3, ${capacity})
	copy(data, []int{1, 2, 3})
	view := data
	data = append(data, 4)
	data[0] = 9
	fmt.Println(data, view)
}
`);
    const { data, view } = B.goAppend(capacity);
    assert.equal(execFileSync('go', ['run', file], { encoding: 'utf8' }).trim(),
      `[${data.join(' ')}] [${view.join(' ')}]`);
  }
  console.log(`mut-borrow OK：${programs.length} 支程式和 rustc 判斷相同（${rejected} 支被拒絕）、執行 ${ran} 支`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
