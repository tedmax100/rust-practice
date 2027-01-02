#!/usr/bin/env node
// 檢查生命週期互動圖：頁面上的錯誤訊息與執行結果，都要和真正的 rustc 相同。
// 用法：node scripts/check_lifetimes.mjs
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkPrograms, product, rejects, runChecks } from './toolchain.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
await import(join(ROOT, 'codelabs/interactive/lifetimes/model.js'));
const L = globalThis.Lifetimes;

await runChecks('lifetimes', {
  async 簽名() {
    const cases = product(Object.keys(L.SIGNATURES), Object.keys(L.BODIES), ['inside', 'outside']).map(args => L.picking(...args));
    return checkPrograms('picking', cases);
  },
  async 省略() {
    const found = await rejects('quiz', L.QUIZ.map(({ program }) => program));
    L.QUIZ.forEach(({ code, needs }, i) => assert.deepEqual(found[i].map(({ code: id }) => id), needs ? ['E0106'] : [], code));
    // 補完整的寫法要編得過。
    const filled = L.QUIZ.map(({ code, full, program }) => {
      const [open, type] = code.startsWith('struct') ? ['struct Excerpt {\n    part: &str,', full.replace('{ ', '{\n    ').replace(' }', ',')] : [code, full];
      assert.ok(program.includes(open), code);
      return program.replace(open, type);
    });
    (await rejects('quiz-full', filled)).forEach((errors, i) => assert.deepEqual(errors, [], filled[i]));
    return L.QUIZ.length;
  },
  async struct() {
    return checkPrograms('holding', product(Object.keys(L.HOLDERS), Object.keys(L.ACTIONS)).map(args => L.holding(...args)));
  },
});
