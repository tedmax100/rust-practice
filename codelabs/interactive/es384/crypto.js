/*
 * ES384 的計算核心：SHA-384、P-384、ECDSA、HMAC-SHA384 與 JWS。
 * 為了看得到每個中間值而手寫。沒有固定執行時間，不要拿來保護真正的金鑰。
 * 由 scripts/check_interactive.mjs 以 RFC 6979 與 Wycheproof 向量檢查。
 */
(root => {
  'use strict';

  /* ---------- 位元組工具 ---------- */
  const utf8 = text => new TextEncoder().encode(text);
  const toHex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  const fromHex = hex => Uint8Array.from(hex.match(/../g) ?? [], pair => parseInt(pair, 16));
  const toInt = bytes => BigInt('0x' + (toHex(bytes) || '0'));
  const toBytes = (value, size) => fromHex(value.toString(16).padStart(size * 2, '0'));
  const concat = (...parts) => Uint8Array.from(parts.flatMap(part => [...part]));
  const base64url = bytes => btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const fromBase64url = text => Uint8Array.from(
    atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

  /* ---------- SHA-384 ---------- */
  const MASK = (1n << 64n) - 1n;

  /** 整數的 k 次方根，無條件捨去。 */
  function root_(value, k) {
    let x = 1n << (BigInt(value.toString(2).length) / k + 1n);
    for (;;) {
      const next = ((k - 1n) * x + value / x ** (k - 1n)) / k;
      if (next >= x) return x;
      x = next;
    }
  }

  const primes = [];
  for (let n = 2; primes.length < 80; n++) if (primes.every(p => n % p)) primes.push(n);
  // 常數沒有藏東西：前 80 個質數的立方根、第 9 到 16 個質數的平方根，各取小數部分的前 64 位元。
  const ROUND = primes.map(p => root_(BigInt(p) << 192n, 3n) & MASK);
  const START = primes.slice(8, 16).map(p => root_(BigInt(p) << 128n, 2n) & MASK);

  const rotr = (x, n) => ((x >> n) | (x << (64n - n))) & MASK;

  function pad(message) {
    const length = Math.ceil((message.length + 17) / 128) * 128;
    const padded = new Uint8Array(length);
    padded.set(message);
    padded[message.length] = 0x80;
    padded.set(toBytes(BigInt(message.length) * 8n, 16), length - 16);
    return padded;
  }

  /** 處理一個 128 bytes 的區塊。`watch` 會收到每一回合後的八個暫存器。 */
  function compress(state, block, watch) {
    const w = [];
    for (let i = 0; i < 16; i++) w.push(toInt(block.subarray(i * 8, i * 8 + 8)));
    for (let i = 16; i < 80; i++) {
      const s0 = rotr(w[i - 15], 1n) ^ rotr(w[i - 15], 8n) ^ (w[i - 15] >> 7n);
      const s1 = rotr(w[i - 2], 19n) ^ rotr(w[i - 2], 61n) ^ (w[i - 2] >> 6n);
      w.push((w[i - 16] + s0 + w[i - 7] + s1) & MASK);
    }
    let [a, b, c, d, e, f, g, h] = state;
    for (let i = 0; i < 80; i++) {
      const t1 = h + (rotr(e, 14n) ^ rotr(e, 18n) ^ rotr(e, 41n)) + ((e & f) ^ (~e & MASK & g))
        + ROUND[i] + w[i];
      const t2 = (rotr(a, 28n) ^ rotr(a, 34n) ^ rotr(a, 39n)) + ((a & b) ^ (a & c) ^ (b & c));
      [a, b, c, d, e, f, g, h] = [(t1 + t2) & MASK, a, b, c, (d + t1) & MASK, e, f, g];
      watch?.([a, b, c, d, e, f, g, h]);
    }
    return [a, b, c, d, e, f, g, h].map((word, i) => (word + state[i]) & MASK);
  }

  function sha384(message, watch) {
    const padded = pad(message);
    let state = START;
    for (let i = 0; i < padded.length; i += 128) {
      state = compress(state, padded.subarray(i, i + 128), i === 0 ? watch : undefined);
    }
    // 內部有 512 位元，只輸出前 384 位元。
    return concat(...state.slice(0, 6).map(word => toBytes(word, 8)));
  }

  /** 第一個區塊在第 0 到 80 回合的內部狀態，每個狀態 64 bytes。 */
  function rounds(message) {
    const all = [START];
    sha384(message, state => all.push(state));
    return all.map(state => concat(...state.map(word => toBytes(word, 8))));
  }

  function hmac(key, message) {
    const block = new Uint8Array(128);
    block.set(key.length > 128 ? sha384(key) : key);
    const inner = sha384(concat(block.map(b => b ^ 0x36), message));
    return sha384(concat(block.map(b => b ^ 0x5c), inner));
  }

  /* ---------- 橢圓曲線 y² = x³ − 3x + b ---------- */
  const mod = (value, m) => ((value % m) + m) % m;

  function inverse(value, m) {
    let [r0, r1, t0, t1] = [m, mod(value, m), 0n, 1n];
    while (r1) [r0, r1, t0, t1] = [r1, r0 % r1, t1, t0 - (r0 / r1) * t1];
    if (r0 !== 1n) throw new RangeError('沒有反元素');
    return mod(t0, m);
  }

  const isOnCurve = (c, P) => mod(P.y * P.y - (P.x ** 3n - 3n * P.x + c.b), c.p) === 0n;

  // Jacobian 座標：省下每一步的除法。null 代表無窮遠點。
  function double(c, P) {
    if (!P || P.y === 0n) return null;
    const delta = P.z * P.z % c.p, gamma = P.y * P.y % c.p, beta = P.x * gamma % c.p;
    const alpha = mod(3n * (P.x - delta) * (P.x + delta), c.p);
    const x = mod(alpha * alpha - 8n * beta, c.p);
    return {
      x,
      y: mod(alpha * (4n * beta - x) - 8n * gamma * gamma, c.p),
      z: mod((P.y + P.z) ** 2n - gamma - delta, c.p),
    };
  }

  function addJacobian(c, P, Q) {
    if (!P) return Q;
    if (!Q) return P;
    const pz = P.z * P.z % c.p, qz = Q.z * Q.z % c.p;
    const u1 = P.x * qz % c.p, u2 = Q.x * pz % c.p;
    const s1 = P.y * qz * Q.z % c.p, s2 = Q.y * pz * P.z % c.p;
    const h = mod(u2 - u1, c.p), r = mod(s2 - s1, c.p);
    if (h === 0n) return r === 0n ? double(c, P) : null;
    const hh = h * h % c.p, hhh = h * hh % c.p, v = u1 * hh % c.p;
    const x = mod(r * r - hhh - 2n * v, c.p);
    return { x, y: mod(r * (v - x) - s1 * hhh, c.p), z: h * P.z * Q.z % c.p };
  }

  const lift = P => P && { ...P, z: 1n };
  function flatten(c, P) {
    if (!P) return null;
    const zi = inverse(P.z, c.p), zz = zi * zi % c.p;
    return { x: P.x * zz % c.p, y: P.y * zz * zi % c.p };
  }

  const add = (c, P, Q) => flatten(c, addJacobian(c, lift(P), lift(Q)));

  function multiply(c, k, P) {
    let result = null;
    for (const bit of mod(k, c.n).toString(2)) {
      result = double(c, result);
      if (bit === '1') result = addJacobian(c, result, lift(P));
    }
    return flatten(c, result);
  }

  const P384 = {
    p: 2n ** 384n - 2n ** 128n - 2n ** 96n + 2n ** 32n - 1n,
    b: 0xb3312fa7e23ee7e4988e056be3f82d19181d9c6efe8141120314088f5013875ac656398d8a2ed19d2a85c8edd3ec2aefn,
    n: 0xffffffffffffffffffffffffffffffffffffffffffffffffc7634d81f4372ddf581a0db248b0a77aecec196accc52973n,
    G: {
      x: 0xaa87ca22be8b05378eb1c71ef320ad746e1d3b628ba79b9859f741e082542a385502f25dbf55296c3a545e3872760ab7n,
      y: 0x3617de4a96262c6f5d9e98bf9292dc29f8f41dbd289a147ce9da3113b5f0b8c00a60b1ce1d7e819d7a431d7c90ea0e5fn,
    },
  };

  // 小到可以畫出來的教學曲線：同一條公式，73 個點（含無窮遠點）。
  const TOY = { p: 61n, b: 3n, n: 73n, G: { x: 5n, y: 28n } };

  /* ---------- ECDSA ---------- */
  function signStep(c, d, z, k) {
    const R = multiply(c, k, c.G);
    const r = R ? mod(R.x, c.n) : 0n;
    const s = mod(inverse(k, c.n) * (z + r * d), c.n);
    return { R, r, s, usable: r !== 0n && s !== 0n };
  }

  function verifyStep(c, Q, z, r, s) {
    if (r <= 0n || r >= c.n || s <= 0n || s >= c.n) return { ok: false };
    const w = inverse(s, c.n), u1 = mod(z * w, c.n), u2 = mod(r * w, c.n);
    const A = multiply(c, u1, c.G), B = multiply(c, u2, Q), X = add(c, A, B);
    return { w, u1, u2, A, B, X, ok: X !== null && mod(X.x, c.n) === r };
  }

  /** RFC 6979：用私鑰和訊息推導 k，不依賴亂數。 */
  function deterministicK(d, hash) {
    const seed = concat(toBytes(d, 48), toBytes(mod(toInt(hash), P384.n), 48));
    let V = new Uint8Array(48).fill(1), K = new Uint8Array(48);
    for (const tag of [0, 1]) {
      K = hmac(K, concat(V, [tag], seed));
      V = hmac(K, V);
    }
    for (;;) {
      V = hmac(K, V);
      const k = toInt(V);
      if (k > 0n && k < P384.n) return k;
      K = hmac(K, concat(V, [0]));
      V = hmac(K, V);
    }
  }

  function randomScalar() {
    for (;;) {
      const value = toInt(crypto.getRandomValues(new Uint8Array(48)));
      if (value > 0n && value < P384.n) return value;
    }
  }

  function keyPair(d = randomScalar()) {
    return { d, Q: multiply(P384, d, P384.G) };
  }

  function sign(d, message, k) {
    const hash = sha384(message);
    const step = signStep(P384, d, toInt(hash), k ?? deterministicK(d, hash));
    return { ...step, hash, bytes: concat(toBytes(step.r, 48), toBytes(step.s, 48)) };
  }

  function verify(Q, message, signature) {
    if (signature.length !== 96) return false;
    const r = toInt(signature.subarray(0, 48)), s = toInt(signature.subarray(48));
    return verifyStep(P384, Q, toInt(sha384(message)), r, s).ok;
  }

  /** 兩個簽章用了同一個 k，就能解出私鑰。 */
  function stealPrivateKey(first, second) {
    const { n } = P384, [z1, z2] = [toInt(first.hash), toInt(second.hash)];
    const k = mod((z1 - z2) * inverse(first.s - second.s, n), n);
    return mod((first.s * k - z1) * inverse(first.r, n), n);
  }

  /** ASN.1 DER：OpenSSL 與多數 KMS 輸出的格式，長度不固定。 */
  function toDer(r, s) {
    const integer = value => {
      let hex = value.toString(16);
      if (hex.length % 2) hex = '0' + hex;
      if (parseInt(hex.slice(0, 2), 16) > 127) hex = '00' + hex;
      const body = fromHex(hex);
      return concat([2, body.length], body);
    };
    const body = concat(integer(r), integer(s));
    return concat([0x30, body.length], body);
  }

  root.ES384 = {
    utf8, toHex, fromHex, toInt, toBytes, concat, base64url, fromBase64url,
    sha384, rounds, hmac, mod, inverse, add, multiply, isOnCurve, P384, TOY,
    signStep, verifyStep, deterministicK, randomScalar, keyPair, sign, verify,
    stealPrivateKey, toDer,
  };
})(globalThis);
