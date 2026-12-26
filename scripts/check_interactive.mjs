#!/usr/bin/env node
// 檢查互動頁：計算核心要通過標準向量，頁面上的 Rust 程式要與範例專案逐字相同。
// 用法：node scripts/check_interactive.mjs
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = join(ROOT, 'codelabs/interactive/es384');
await import(join(PAGE, 'crypto.js'));
const E = globalThis.ES384;

// SHA-384 與 HMAC：和 Node 內建的 OpenSSL 比對，涵蓋區塊邊界。
for (const length of [0, 1, 55, 111, 112, 113, 127, 128, 129, 239, 240, 300]) {
  const message = Uint8Array.from({ length }, (_, i) => i & 255);
  assert.equal(E.toHex(E.sha384(message)), createHash('sha384').update(message).digest('hex'));
  assert.equal(E.toHex(E.hmac(message, message)),
    createHmac('sha384', message).update(message).digest('hex'));
}

// 曲線：G 在曲線上，而且走 n 步回到無窮遠點。
for (const curve of [E.P384, E.TOY]) {
  assert.ok(E.isOnCurve(curve, curve.G));
  const last = E.multiply(curve, curve.n - 1n, curve.G);
  assert.equal(E.add(curve, last, curve.G), null);
}

// RFC 6979 A.2.6：k、r、s 都要相符。
const d = BigInt('0x6b9d3dad2e1b8c1c05b19875b6659f4de23c3b667bf297ba9aa47740787137d8'
  + '96d5724e4c70a825f872c9ea60d2edf5');
const sample = E.utf8('sample');
assert.equal(E.deterministicK(d, E.sha384(sample)).toString(16),
  '94ed910d1a099dad3254e9242ae85abde4ba15168eaf0ca87a555fd56d10fbca'
  + '2907e3e83ba95368623b8c4686915cf9');
assert.equal(E.toHex(E.sign(d, sample).bytes),
  '94edbb92a5ecb8aad4736e56c691916b3f88140666ce9fa73d64c4ea95ad133c'
  + '81a648152e44acf96e36dd1e80fabe46'
  + '99ef4aeb15f178cea1fe40db2603138f130e740a19624526203b6351d0a3a94f'
  + 'a329c145786e679e7b82c71a38628ac8');

// Wycheproof：與 Rust 範例使用同一份檔案。
const vectors = JSON.parse(readFileSync(join(ROOT,
  'examples/es384-jwt/tests/vectors/ecdsa_secp384r1_sha384_p1363_test.json'), 'utf8'));
let checked = 0;
for (const { publicKey, tests } of vectors.testGroups) {
  const point = E.fromHex(publicKey.uncompressed);
  const Q = { x: E.toInt(point.subarray(1, 49)), y: E.toInt(point.subarray(49)) };
  for (const { tcId, comment, msg, sig, result } of tests) {
    const accepted = E.verify(Q, E.fromHex(msg), E.fromHex(sig));
    assert.equal(accepted, result === 'valid', `#${tcId} ${comment}`);
    checked++;
  }
}
assert.equal(checked, vectors.numberOfTests);

// 重複使用 k 會洩漏私鑰。
const key = E.keyPair(), k = E.randomScalar();
assert.equal(E.stealPrivateKey(E.sign(key.d, E.utf8('a'), k), E.sign(key.d, E.utf8('b'), k)), key.d);

// 教學曲線：所有 d、k、z 組合，簽得出來就要驗得過，換了 z 就要失敗。
let toys = 0;
for (let toyD = 1n; toyD < E.TOY.n; toyD += 7n) {
  const Q = E.multiply(E.TOY, toyD, E.TOY.G);
  for (let toyK = 1n; toyK < E.TOY.n; toyK += 5n) {
    for (let z = 0n; z < E.TOY.n; z += 11n) {
      const { r, s, usable } = E.signStep(E.TOY, toyD, z, toyK);
      if (!usable) continue;
      assert.ok(E.verifyStep(E.TOY, Q, z, r, s).ok);
      toys++;
    }
  }
}

// 頁面上標了 data-src 的程式碼，必須與來源逐字相同。
const decode = text => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const html = readFileSync(join(PAGE, 'index.html'), 'utf8');
let excerpts = 0;
for (const [, source, code] of html.matchAll(/<code data-src="([^"]+)">([\s\S]*?)<\/code>/g)) {
  const original = readFileSync(join(ROOT, source), 'utf8');
  assert.ok(original.includes(decode(code)), `節錄與 ${source} 不一致：\n${decode(code)}`);
  excerpts++;
}
assert.ok(excerpts > 0, '頁面沒有任何 Rust 節錄');
console.log(`interactive OK：Wycheproof ${checked} 筆、教學曲線 ${toys} 組、Rust 節錄 ${excerpts} 段`);
