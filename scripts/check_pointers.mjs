#!/usr/bin/env node
// 檢查智慧指標互動圖：頁面上的錯誤訊息、panic 與執行結果，都要和真正的 rustc、go 相同。
// 用法：node scripts/check_pointers.mjs
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkPrograms, go, product, runChecks, rust } from './toolchain.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
await import(join(ROOT, 'codelabs/interactive/pointers/model.js'));
const P = globalThis.Pointers, flags = [false, true];

await runChecks('pointers', {
  async 選型別() {
    const needs = product(flags, flags, flags).map(([share, change, thread]) => ({ share, change, thread }));
    for (const need of needs) assert.equal(P.trying(P.recommend(need), need).error, null, JSON.stringify(need));
    return checkPrograms('trying', product(Object.keys(P.KINDS), needs).map(args => P.trying(...args)));
  },
  async 計數() {
    // 走過所有長度 5 以內、而且合法的操作順序。
    const all = [], walk = steps => {
      const { owners, full, freed } = P.counting(steps);
      all.push(steps);
      if (steps.length === 5 || freed) return;
      if (!full) walk([...steps, 'clone']);
      owners.forEach(name => walk([...steps, name]));
    };
    walk([]);
    return checkPrograms('counting', all.map(P.counting));
  },
  async RefCell() {
    const cases = product(['read', 'write'], ['read', 'write'], flags).map(args => P.borrowing(...args));
    const lines = await rust('borrowing', `${cases.map(({ program }, i) => `mod p${i} {\n${program.replace('fn main', 'pub fn main')}}\n`).join('')}
      fn main() { std::panic::set_hook(Box::new(|info| println!("{info}")));
      ${cases.map((_, i) => `let _ = std::panic::catch_unwind(p${i}::main);`).join('\n')} }`);
    // panic 的措辭會隨 Rust 版本改變，所以只比對是哪一種衝突。
    const kind = line => line.match(/already (mutably )?borrowed/)?.[0] ?? line;
    const actual = lines.filter(line => !line.startsWith('panicked at')).map(kind);
    assert.deepEqual(actual, cases.flatMap(({ out, panic }) => panic ? [...out, kind(panic)] : out));
    return cases.length;
  },
  async Box() {
    const { errors } = await go('folder', 'package main\n\ntype Folder struct {\n\tName  string\n\tChild Folder\n}\n\nfunc main() {}\n');
    assert.match(errors[0].message, /^invalid recursive type/);
    return checkPrograms('folding', Object.keys(P.FOLDERS).map(P.folding));
  },
});
