#!/usr/bin/env node
// 檢查「重構後編譯不過」的案例：錯誤、行號與執行結果都要和真正的 rustc 相同。
// 用法：node scripts/check_refactor.mjs
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkPrograms, runChecks } from './toolchain.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
await import(join(ROOT, 'codelabs/interactive/refactor/model.js'));

await runChecks('refactor', Object.fromEntries(Object.entries(globalThis.Refactor.CASES).map(([name, { steps }]) => [name, () => {
  for (const { label, lines, mark } of steps) {
    for (const text of mark) assert.ok(lines.some(line => line.trim().startsWith(text)), `${name}「${label}」找不到 ${text}`);
  }
  return checkPrograms(name, steps);
}])));
