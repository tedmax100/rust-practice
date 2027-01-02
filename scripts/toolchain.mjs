// 互動圖的檢查腳本共用的工具：用真正的 rustc 與 go 編譯、執行一批程式。
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const run = promisify(execFile);
export const product = (...lists) => lists.reduce((rows, list) => rows.flatMap(row => list.map(item => [...row, item])), [[]]);

const work = mkdtempSync(join(tmpdir(), 'interactive-'));
export const temp = name => join(work, name);
const output = async binary => (await run(binary, { maxBuffer: 1 << 26 })).stdout.replace(/\n$/, '').split('\n');

/** 編譯並執行，回傳每一行輸出。 */
export async function rust(name, source, flags = []) {
  writeFileSync(temp(`${name}.rs`), source);
  await run('rustc', ['--edition', '2024', '-A', 'warnings', ...flags, '-o', temp(name), temp(`${name}.rs`)]);
  return output(temp(name));
}

/** 每支程式包成一個 mod，一次編譯。回傳每支程式的錯誤，行號從程式的第一行（0）算起。 */
export async function rejects(name, programs) {
  const starts = [];
  let source = 'fn main() {}\n';
  programs.forEach((program, i) => {
    starts.push(source.split('\n').length + 1);
    source += `mod p${i} {\n${program.replaceAll('crate::', `crate::p${i}::`)}}\n`;
  });
  writeFileSync(temp(`${name}.rs`), source);
  const { stderr } = await run('rustc', ['--edition', '2024', '--error-format=json', '-A', 'warnings', '-o', temp(name), temp(`${name}.rs`)],
    { maxBuffer: 1 << 26 }).catch(error => error);
  const found = programs.map(() => []);
  for (const { level, code, message, spans } of stderr.split('\n').filter(Boolean).map(text => JSON.parse(text))) {
    if (level !== 'error' || !code) continue;
    const at = spans.find(span => span.is_primary).line_start, i = starts.findLastIndex(start => start <= at);
    found[i].push({ line: at - starts[i], code: code.code, message: message.replaceAll(`p${i}::`, '') });
  }
  return found;
}

/** 每支程式的排版與 error 要和 rustfmt、rustc 相同；編得過的，out 也要相同。回傳檢查了幾支。 */
export async function checkPrograms(name, cases) {
  const files = cases.map(({ program }, i) => {
    writeFileSync(temp(`${name}-${i}.rs`), program);
    return temp(`${name}-${i}.rs`);
  });
  await run('rustfmt', ['--check', '--edition', '2024', '--config-path', join(ROOT, 'rustfmt.toml'), ...files])
    .catch(({ stdout, stderr }) => assert.fail(`${stdout}${stderr}`.slice(0, 2000)));
  const actual = await rejects(name, cases.map(({ program }) => program));
  cases.forEach(({ program, error }, i) =>
    assert.deepEqual(actual[i], error ? [{ line: error.line, code: error.code, message: error.message }] : [], program));
  const good = cases.filter(({ error }) => !error);
  const mods = good.map(({ program }, i) => `mod p${i} {\n${program.replace('fn main', 'pub fn main')}}\n`).join('');
  const lines = await rust(`${name}-run`, `${mods}fn main() {\n${good.map((_, i) => `p${i}::main();`).join('\n')}\n}`);
  assert.deepEqual(lines, good.flatMap(({ out }) => out));
  return cases.length;
}

/** 編譯並執行 Go 程式。編譯不過時，回傳 { errors }。 */
export async function go(name, source) {
  writeFileSync(temp(`${name}.go`), source);
  try {
    await run('go', ['build', '-o', temp(`${name}-go`), temp(`${name}.go`)]);
  } catch ({ stderr }) {
    return { errors: [...stderr.matchAll(/\.go:(\d+):\d+: (.*)/g)].map(([, line, message]) => ({ line: +line, message })) };
  }
  return { lines: await output(temp(`${name}-go`)) };
}

/** 同時執行所有檢查，全部結束後清理暫存檔，再回報第一個錯誤。 */
export async function runChecks(title, checks) {
  const results = await Promise.allSettled(Object.entries(checks).map(async ([name, check]) => `${name} ${await check()}`));
  rmSync(work, { recursive: true, force: true });
  const failed = results.find(({ status }) => status === 'rejected');
  if (failed) throw failed.reason;
  console.log(`${title} OK：${results.map(({ value }) => value).join('、')}`);
}
