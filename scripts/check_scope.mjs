#!/usr/bin/env node
// 檢查作用域互動圖：頁面上的錯誤訊息與執行結果，都要和真正的 rustc、go 相同。
// 用法：node scripts/check_scope.mjs
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { go, product, rejects, run, runChecks, rust, temp } from './toolchain.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
await import(join(ROOT, 'codelabs/interactive/scope/model.js'));
const S = globalThis.Scope;

/** 程式的錯誤要相同；編得過的，輸出也要相同。 */
async function checkRust(name, cases) {
  const actual = await rejects(name, cases.map(({ program }) => program));
  cases.forEach(({ program, error, at }, i) => {
    const line = error && (at ?? error.line + program.slice(0, program.indexOf('fn main() {')).split('\n').length);
    assert.deepEqual(actual[i], error ? [{ line, code: error.code, message: error.message }] : [], program);
  });
  const good = cases.filter(({ error, out }) => !error && out);
  if (!good.length) return;
  const mods = good.map(({ program }, i) => `mod p${i} {\n${program.replace('fn main', 'pub fn main')}}\n`).join('');
  const lines = await rust(`${name}-run`, `${mods}fn main() {\n${good.map((_, i) => `p${i}::main();`).join('\n')}\n}`);
  assert.deepEqual(lines, good.flatMap(({ out }) => out));
}
const checkGo = (name, cases) => Promise.all(cases.map(async ({ program, error, out }, i) => {
  const { lines, errors } = await go(`${name}${i}`, program);
  if (!error) return assert.deepEqual(lines, out, `${program}\n${JSON.stringify(errors)}`);
  const start = program.slice(0, program.indexOf('func main() {')).split('\n').length + 1;
  return assert.deepEqual(errors?.[0], { line: start + error.line, message: error.message }, program);
}));
const formatted = (file, source) => import('node:fs').then(({ writeFileSync }) => {
  writeFileSync(temp(file), source);
  return run('rustfmt', ['--check', '--edition', '2024', '--config-path', join(ROOT, 'rustfmt.toml'), temp(file)]);
});

await runChecks('scope', {
  async 名字() {
    const pick = language => product([language], ['inner', 'same'], ['declare', 'assign', 'retype']).map(args => S.naming(...args));
    await Promise.all([checkRust('names', pick('rust')), checkGo('names', pick('go'))]);
    return 12;
  },
  async 資源() {
    const cases = product(Object.keys(S.LOOPS), [1, 3, 5]).map(([style, count]) => ({ style, ...S.closing(style, count) }));
    const all = cases.map(({ events, ...rest }) => ({ ...rest, out: events }));
    await Promise.all([
      checkRust('closing', all.filter(({ style }) => style === 'drop')), checkGo('closing', all.filter(({ style }) => style !== 'drop')),
      formatted('closing-format.rs', all.find(({ style }) => style === 'drop').program),
    ]);
    for (const { events, peak } of cases) {
      let now = 0, most = 0;
      for (const event of events) { now += event.startsWith('open') - event.startsWith('close'); most = Math.max(most, now); }
      assert.equal(peak, most);
    }
    return cases.length;
  },
  async 參考() {
    const pick = language => product([language], ['borrow', 'move'], ['inside', 'outside']).map(args => S.escaping(...args));
    await Promise.all([checkRust('escaping', pick('rust')), checkGo('escaping', pick('go'))]);
    return 8;
  },
  async 可見性() {
    const toggles = product([[], ['discount']], [[], ['vault']], [[], ['code']]).map(parts => parts.flat());
    const cases = product(toggles, Object.keys(S.PLACES), Object.keys(S.ITEMS)).map(args => S.visibility(...args));
    await Promise.all([checkRust('visible', cases), formatted('visible-format.rs', S.visibility([], 'vault', 'code').program)]);
    return cases.length;
  },
});
