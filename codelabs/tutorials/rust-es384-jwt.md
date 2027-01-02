author: Nathan
summary: OWASP 建議淘汰 P-256 後，用 Rust 實作並測試 ES384 JWT：看懂格式、驗證實作是否可信、擋下常見攻擊，並從 ES256 安全遷移
id: rust-es384-jwt
categories: rust,security,jwt,intermediate
environments: Web
status: Published

# ES384 實戰：用 Rust 打造零信任架構的 JWT 驗證

## 課程簡介
Duration: 4

### 為什麼現在談 ES384

2026 年 12 月，OWASP 更新安全開發指引，把 P-256 視為已遭破解，建議 JWT 立即停用 **ES256**。還需要傳統簽章演算法的系統，則改用 **ES384**。

這對零信任架構影響特別大。零信任不因為請求來自內網就放行，每個請求都要重新驗證，而驗證的依據往往就是一個 JWT。簽章如果能偽造，後面的授權規則全部失去意義。

### 這門課的三個重點

1. **ES384 是過渡方案**：它比 ES256 有更大的安全餘裕，但一樣擋不住量子電腦。
2. **可信的演算法不等於可信的實作**：實作要用標準答案測過才算數。
3. **換演算法只解決一部分問題**：多數 JWT 漏洞出在驗證邏輯，不在數學。

### 範例專案

所有程式都在 `examples/es384-jwt/`，由 CI 以 `cargo fmt`、`clippy -D warnings` 與 `cargo test` 檢查：

```console
cd examples/es384-jwt
cargo run
cargo test
```

| 檔案 | 內容 |
|------|------|
| `src/jws.rs` | 手寫 ES384 簽章，用來看懂格式 |
| `src/issuer.rs` | 簽發 token、公布公鑰 |
| `src/verifier.rs` | 零信任的驗證端 |
| `tests/known_answers.rs` | 用標準答案檢查實作 |
| `tests/attacks.rs` | 從攻擊者角度測試，加上遷移流程 |
| `examples/cost.rs` | 量測簽章與驗證的時間 |

你需要先會 `struct`、`enum`、`Result` 與 `?`，並大致知道 JWT 是什麼。

## P-256 到底發生什麼事
Duration: 8

### 哪些是事實，哪些是推測

| 來源 | 說了什麼 | 性質 |
|------|----------|------|
| [NSA 公告 PP-26-4956](https://www.aha.org/system/files/media/file/2026/12/national-security-agency-cybersecurity-advisory-immediate-actions-to-push-toward-post-quantum-december-2026.pdf) | 盤點時找出「P-384 或 P-521 以外」的 ECDH、ECDSA 曲線，列入替換或強化 | 官方文件，但沒有點名 P-256，也沒說明原因 |
| [Bruce Schneier](https://www.schneier.com/blog/archives/2026/12/nsa-urging-transition-to-post-quantum-cryptography.html) | 從可靠來源聽說 P-256 已遭破解，但不清楚細節 | 二手消息 |
| [Filippo Valsorda](https://words.filippo.io/nsa-advisory/) | 256 位元曲線很可能已遭破解，或比預期弱很多；P-384 **也許**可以當過渡 | 專家推論 |
| [OWASP PQC 指引](https://cheatsheetseries.owasp.org/cheatsheets/Post_Quantum_Cryptography_Cheat_Sheet.html) | 把 P-256 視為已遭破解，同時註明實際影響未知 | 預防性政策 |
| [Chrome](https://groups.google.com/a/ccadb.org/g/public/c/E4M_IG6VT_o) | 2027 年 3 月 15 日起，封鎖憑證鏈中 CA 使用 P-256 金鑰的網站 | 已公布的時程 |

目前**沒有公開的攻擊方法**。密碼學家說的「破解」，意思是強度低於預期，不代表現在就能偽造你的 token。

### 那為什麼還要換

因為兩種錯誤的代價差很多：

- 換了，但 P-256 其實沒事：多花一些 CPU 和一次遷移的工夫。
- 沒換，而 P-256 真的出事：攻擊者可以自己簽出管理員 token，而且 log 看起來完全正常。

### ES384 的位置

ES384 就是 P-384 曲線加上 SHA-384。NSA 公告附錄的 CNSA 1.0 表格，指定的 ECDSA 曲線和雜湊正好是這一組。

| 演算法 | OWASP JWT 指引的建議 | 抗量子 |
|--------|----------------------|--------|
| ES256 | 不建議，立即汰換 | 否 |
| EdDSA | 不建議 | 否 |
| RS256 | 不建議 | 否 |
| PS256 | 傳統演算法的備援 | 否 |
| **ES384** | 需要傳統演算法時的首選 | **否** |
| ML-DSA | 已有 JOSE 標準，先確認每個驗證端都支援 | 是 |

Negative
: ES384 不是終點。NIST IR 8547 規劃在 2030 年後不建議使用 RSA 與 ECDSA 簽章，2035 年後禁用，而 P-384 也包含在內。OWASP 指引還提到，NIST 將公布更積極的時程。

如果有人找到更好的攻擊，曲線還剩多少安全餘裕？拖動看看：

[互動圖：P-384 的安全餘裕](https://tedmax100.github.io/rust-practice/es384/?part=margin)

## 看懂 ES384 的格式
Duration: 10

### 一個 token 有三段

執行 `cargo run` 會簽出一個 token：

```console
token（330 字元）：eyJ0eXAiOiJhdCtqd3QiLCJhbGciOiJFUzM4NCIsImtpZCI6IjIwMjYtMTItZXMzODQifQ.eyJpc3MiOi...（略）
通過：alice 使用 ES384
拒絕：驗證失敗：InvalidSignature
```

用 `.` 切開，各自做 base64url 解碼：

| 段落 | 內容 |
|------|------|
| 標頭 | `{"typ":"at+jwt","alg":"ES384","kid":"2026-12-es384"}` |
| 內容 | `{"iss":"https://auth.example.com","sub":"alice",...}` |
| 簽章 | 96 bytes，編碼後是 128 個字元 |

內容只是編碼，**沒有加密**，任何人都讀得到。簽章只保證沒有人改過。

### 簽章就是兩個數字

ECDSA 簽章是兩個 384 位元的整數 R 和 S。[RFC 7518](https://www.rfc-editor.org/rfc/rfc7518.html#section-3.4) 規定各補滿 48 bytes 再接起來，前面的 0 不能省略：

| 演算法 | 曲線 | 雜湊 | 簽章長度 | 已知最佳傳統攻擊的強度 |
|--------|------|------|----------|------------------------|
| ES256 | P-256 | SHA-256 | 64 bytes | 約 128 位元（目前受質疑） |
| ES384 | P-384 | SHA-384 | 96 bytes | 約 192 位元 |

這兩個數字怎麼算出來，又怎麼驗證？下圖用小曲線走一遍，步驟和真正的 ES384 相同：

[互動圖：不交出私鑰，也能證明你有私鑰](https://tedmax100.github.io/rust-practice/es384/?part=ecdsa)

### 用 Rust 手寫一次

`p384` 套件的 `sign` 會先算 SHA-384 再簽章，我們只要負責組字串：

```rust
// excerpt: examples/es384-jwt/src/jws.rs
/// 產生 `base64url(標頭).base64url(內容).base64url(R || S)`。
pub fn sign(payload: &[u8], key: &SigningKey) -> String {
    let header = URL_SAFE_NO_PAD.encode(HEADER);
    let payload = URL_SAFE_NO_PAD.encode(payload);
    let signing_input = format!("{header}.{payload}");
    // `sign` 內部先算 SHA-384，再做 P-384 ECDSA。
    let signature: Signature = key.sign(signing_input.as_bytes());
    let signature = URL_SAFE_NO_PAD.encode(signature.to_bytes());
    format!("{signing_input}.{signature}")
}
```

驗證時反過來做：

```rust
// excerpt: examples/es384-jwt/src/jws.rs
/// 驗證簽章，成功才回傳內容。
///
/// # Errors
///
/// 格式、標頭、簽章任一項不符就回傳 [`InvalidToken`]。
pub fn verify(token: &str, key: &VerifyingKey) -> Result<Vec<u8>, InvalidToken> {
    let (signing_input, signature) = token.rsplit_once('.').ok_or(InvalidToken)?;
    let (header, payload) = signing_input.split_once('.').ok_or(InvalidToken)?;
    // 只接受這一種標頭，所以 token 無法自己選演算法。
    if header != URL_SAFE_NO_PAD.encode(HEADER) {
        return Err(InvalidToken);
    }
    let signature = URL_SAFE_NO_PAD
        .decode(signature)
        .map_err(|_| InvalidToken)?;
    // 必須剛好 96 bytes，而且 R、S 都在合法範圍內。
    let signature = Signature::from_slice(&signature).map_err(|_| InvalidToken)?;
    key.verify(signing_input.as_bytes(), &signature)
        .map_err(|_| InvalidToken)?;
    URL_SAFE_NO_PAD.decode(payload).map_err(|_| InvalidToken)
}
```

有三個地方值得注意：

- **先驗證，後解碼內容**：簽章通過之前，不解析攻擊者給的資料。
- **標頭整段比對**：token 沒有機會自己選演算法。
- **錯誤不分種類**：`InvalidToken` 沒有細節，不幫攻擊者除錯。

Negative
: 這份手寫版只用來學習。它沒有檢查有效期限，也沒有檢查簽發者與受眾，不能拿去保護真正的服務。

## 怎麼相信一份實作
Duration: 12

### 演算法可信，套件不一定

`p384` 的 README 寫得很直接：

```console
The elliptic curve arithmetic contained in this crate has never been
independently audited!
```

所以這個專案的分工是：

| 套件 | 用途 |
|------|------|
| `p384`（純 Rust） | 學習格式、在測試裡當對照組 |
| `jsonwebtoken` 加 `aws_lc_rs` | 正式的簽發與驗證，底層是 AWS-LC |

這不表示 AWS-LC 一定沒問題，所以兩份都要測。

### 第一關：RFC 的標準答案

ECDSA 每次簽章都需要一個祕密數字 nonce。**同一把金鑰的 nonce 只要重複一次，私鑰就會被算出來。** [RFC 6979](https://www.rfc-editor.org/rfc/rfc6979.html) 改用私鑰和訊息推導 nonce，因此結果固定，可以逐 byte 比對：

```rust
// excerpt: examples/es384-jwt/tests/known_answers.rs
/// RFC 6979 附錄 A.2.6：P-384、SHA-384、訊息 "sample"。
#[test]
fn rfc_6979_signature_matches() {
    let private_key = hex(concat!(
        "6b9d3dad2e1b8c1c05b19875b6659f4de23c3b667bf297ba9aa47740787137d8",
        "96d5724e4c70a825f872c9ea60d2edf5",
    ));
    let expected = hex(concat!(
        "94edbb92a5ecb8aad4736e56c691916b3f88140666ce9fa73d64c4ea95ad133c",
        "81a648152e44acf96e36dd1e80fabe46",
        "99ef4aeb15f178cea1fe40db2603138f130e740a19624526203b6351d0a3a94f",
        "a329c145786e679e7b82c71a38628ac8",
    ));
    let key = SigningKey::from_slice(&private_key).expect("RFC 的私鑰合法");
    let signature: Signature = key.sign(b"sample");
    assert_eq!(signature.to_vec(), expected);
    assert!(aws_lc_verifies(&public_bytes(&key), b"sample", &expected));
}
```

### 第二關：專挑邊界情況的測試向量

正常輸入會過，不代表惡意輸入會被擋。歷史上有些實作收到 R 和 S 都是 0 的簽章，竟然直接放行（[CVE-2022-21449](https://nvd.nist.gov/vuln/detail/CVE-2022-21449)）。

[Wycheproof](https://github.com/C2SP/wycheproof) 專門收集這類輸入。它的 P1363 格式就是 JWT 用的 R 接 S，共 280 筆，其中 87 筆必須拒絕：

```rust
// excerpt: examples/es384-jwt/tests/known_answers.rs
/// Wycheproof 專門收集實作容易出錯的輸入：R 或 S 為 0、超出範圍、長度錯誤等。
#[test]
fn wycheproof_vectors_agree() {
    let file: VectorFile = serde_json::from_str(WYCHEPROOF).expect("向量檔是合法的 JSON");
    let mut checked = 0;
    for group in &file.test_groups {
        let public_key = hex(&group.public_key.uncompressed);
        for vector in &group.tests {
            let (message, signature) = (hex(&vector.msg), hex(&vector.sig));
            let expected = vector.result == "valid";
            let label = format!("#{} {}", vector.tc_id, vector.comment);
            assert_eq!(
                aws_lc_verifies(&public_key, &message, &signature),
                expected,
                "{label}"
            );
            assert_eq!(
                rust_crypto_verifies(&public_key, &message, &signature),
                expected,
                "{label}"
            );
            checked += 1;
        }
    }
    assert_eq!(checked, file.number_of_tests);
}
```

最後比對筆數，是為了避免檔案讀錯卻「零筆全過」。

### 第三關：兩份實作互相驗證

```rust
// excerpt: examples/es384-jwt/tests/known_answers.rs
#[test]
fn each_implementation_accepts_the_other() {
    let key = SigningKey::generate();
    let public_key = public_bytes(&key);
    let der = key.to_pkcs8_der().expect("私鑰可以編碼");
    let aws_lc_key = EncodingKey::from_ec_der(der.as_bytes());

    let from_rust_crypto: Signature = key.sign(b"message");
    assert!(aws_lc_verifies(
        &public_key,
        b"message",
        &from_rust_crypto.to_bytes()
    ));

    let from_aws_lc = crypto::sign(b"message", &aws_lc_key, Algorithm::ES384).expect("可以簽");
    let from_aws_lc = URL_SAFE_NO_PAD
        .decode(from_aws_lc)
        .expect("簽章是 base64url");
    assert!(rust_crypto_verifies(&public_key, b"message", &from_aws_lc));
}
```

兩個團隊各自寫的程式能互通，出現相同錯誤的機會就小得多。

### 測試順便揭露的兩個陷阱

**陷阱一：OpenSSL 的簽章不能直接放進 JWT。** OpenSSL 輸出 DER 格式，長度還會變動。同一把 P-384 金鑰連簽六次，得到 102、103、104 bytes 三種長度，而 JWT 要求固定 96 bytes。AWS KMS 等服務也是回傳 DER，要先轉換：

```rust
// excerpt: examples/es384-jwt/tests/known_answers.rs
/// OpenSSL、KMS 常輸出 DER 格式，直接放進 JWT 會驗證失敗。
#[test]
fn der_signature_is_not_a_jws_signature() {
    let key = SigningKey::generate();
    let signature: Signature = key.sign(b"message");
    let der = signature.to_der();
    assert!(!aws_lc_verifies(
        &public_bytes(&key),
        b"message",
        der.as_bytes()
    ));

    let converted = Signature::from_der(der.as_bytes()).expect("DER 可以轉回 R || S");
    assert!(aws_lc_verifies(
        &public_bytes(&key),
        b"message",
        &converted.to_bytes()
    ));
}
```

**陷阱二：同一個 token 可以有兩種合法簽章。** 有了 (R, S)，不需要私鑰就能算出另一組合法的 (R, n − S)：

```rust
// excerpt: examples/es384-jwt/tests/known_answers.rs
/// (R, S) 合法時，(R, n - S) 也合法。所以不能用 token 字串或簽章當作撤銷名單的鍵。
#[test]
fn signature_is_malleable() {
    let key = SigningKey::generate();
    let original: Signature = key.sign(b"message");
    let (r, s) = original.split_scalars();
    let altered = Signature::from_scalars(r, -s).expect("n - S 仍在合法範圍內");
    assert_ne!(original, altered);
    assert!(aws_lc_verifies(
        &public_bytes(&key),
        b"message",
        &altered.to_bytes()
    ));
    assert!(rust_crypto_verifies(
        &public_bytes(&key),
        b"message",
        &altered.to_bytes()
    ));
}
```

內容沒有被改，所以不算偽造。但如果撤銷名單存的是**整個 token 的雜湊**，攻擊者換一種簽章就能繞過。撤銷名單要用 `jti`。

## 零信任的驗證端
Duration: 14

### 原則：信任來自本機設定，不來自 token

token 是攻擊者可以任意修改的輸入，標頭也是。驗證端要自己決定三件事：

| 問題 | 錯誤做法 | 正確做法 |
|------|----------|----------|
| 用哪個演算法 | 看 token 的 `alg` | 由金鑰決定 |
| 用哪把公鑰 | 看 token 的 `jwk`、`jku` | 用 `kid` 查本機清單 |
| 給誰用的 | 不檢查 | 強制檢查 `iss`、`aud`、`typ` |

### 用 enum 限制能接受的演算法

```rust
// excerpt: examples/es384-jwt/src/verifier.rs
/// 本機決定接受哪些演算法。token 和 JWKS 都不能放寬它。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Policy {
    /// 遷移期間：同時接受 ES384 與舊的 ES256。
    MigratingFromEs256,
    /// 遷移完成：只接受 ES384。
    Es384Only,
}
```

`Policy` 沒有 HS256，也沒有 `none`。這裡不是「記得擋掉」，而是**根本寫不出接受它們的設定**：

```rust
// excerpt: examples/es384-jwt/src/verifier.rs
impl Policy {
    /// 回傳演算法與它必須使用的曲線；不接受就是 `None`。
    fn accept(self, algorithm: KeyAlgorithm) -> Option<(Algorithm, EllipticCurve)> {
        match (self, algorithm) {
            (_, KeyAlgorithm::ES384) => Some((Algorithm::ES384, EllipticCurve::P384)),
            (Self::MigratingFromEs256, KeyAlgorithm::ES256) => {
                Some((Algorithm::ES256, EllipticCurve::P256))
            }
            _ => None,
        }
    }
}
```

除了演算法，它還回傳必須使用的曲線。因為 `jsonwebtoken` 的 `DecodingKey::from_jwk` 不會檢查 `alg` 和 `crv` 是否相符，一把標成 ES384 的 P-256 金鑰，要到驗證時才會出錯。

### 每把金鑰帶著自己的規則

簽發者用 JWKS 公布公鑰，每把都標明 `kid` 與 `alg`。驗證端在啟動時載入：

```rust
// excerpt: examples/es384-jwt/src/verifier.rs
    /// 從簽發者的 JWKS 建立。`policy` 不接受的金鑰會被忽略。
    ///
    /// # Errors
    ///
    /// 要採用的金鑰缺少 `kid`、`kid` 重複、曲線不符或無法解碼時回傳錯誤。
    pub fn from_jwks(
        jwks: &JwkSet,
        policy: Policy,
        issuer: &str,
        audience: &str,
    ) -> Result<Self, KeySetError> {
        let mut keys = HashMap::new();
        for jwk in &jwks.keys {
            let Some((algorithm, curve)) = jwk
                .common
                .key_algorithm
                .and_then(|algorithm| policy.accept(algorithm))
            else {
                continue;
            };
            let kid = jwk.common.key_id.clone().ok_or(KeySetError::MissingKeyId)?;
            if !uses_curve(jwk, &curve) {
                return Err(KeySetError::CurveMismatch(kid));
            }
            let trusted = TrustedKey {
                key: DecodingKey::from_jwk(jwk).map_err(KeySetError::InvalidKey)?,
                validation: strict_validation(algorithm, issuer, audience),
            };
            if keys.insert(kid.clone(), trusted).is_some() {
                return Err(KeySetError::DuplicateKeyId(kid));
            }
        }
        Ok(Self { keys })
    }
```

處理原則有兩種：

- **不在政策內的金鑰，忽略**：簽發者先加上 ML-DSA 金鑰時，舊的驗證端不會故障。
- **要採用的金鑰有問題，回報錯誤**：在啟動時就失敗，好過上線後才發現。

### 不要相信預設值

`jsonwebtoken` 的 `set_audience` 只在 token **帶有** `aud` 時才檢查。完全沒有 `aud` 的 token 會直接通過：

```rust
// excerpt: examples/es384-jwt/src/verifier.rs
fn strict_validation(algorithm: Algorithm, issuer: &str, audience: &str) -> Validation {
    let mut validation = Validation::new(algorithm);
    validation.set_issuer(&[issuer]);
    validation.set_audience(&[audience]);
    // 預設只要求 exp：缺少 iss 或 aud 的 token 會直接通過，所以要明確列為必填。
    validation.set_required_spec_claims(&["exp", "iss", "aud"]);
    validation.validate_nbf = true;
    validation.leeway = CLOCK_SKEW_SECONDS;
    validation
}
```

### 驗證流程

```rust
// excerpt: examples/es384-jwt/src/verifier.rs
    /// 驗證一個 access token。
    ///
    /// # Errors
    ///
    /// 任何一項檢查不通過就回傳 [`Rejection`]。
    pub fn verify(&self, token: &str) -> Result<VerifiedToken, Rejection> {
        let header = jsonwebtoken::decode_header(token).map_err(Rejection::Invalid)?;
        if header.typ.as_deref() != Some(ACCESS_TOKEN_TYPE) {
            return Err(Rejection::WrongType);
        }
        // 只用 kid 查本機的信任清單。標頭裡的 jwk、jku、x5c 一律不看。
        let kid = header.kid.ok_or(Rejection::UnknownKey)?;
        let trusted = self.keys.get(&kid).ok_or(Rejection::UnknownKey)?;
        // 演算法由金鑰決定；token 的 alg 不一致就會被拒絕。
        let token = jsonwebtoken::decode::<Claims>(token, &trusted.key, &trusted.validation)
            .map_err(Rejection::Invalid)?;
        Ok(VerifiedToken {
            claims: token.claims,
            algorithm: token.header.alg,
        })
    }
```

通過後回傳 `VerifiedToken`。後面的處理函式只收這個型別，就不會有人不小心用到還沒驗證的 token。

Positive
: 拒絕的原因要寫進 log，但對外一律回 401。攻擊者不需要知道自己差在哪一步。

## 站在攻擊者的角度測試
Duration: 12

### 攻擊清單

| 攻擊 | 手法 | 擋下它的設計 |
|------|------|--------------|
| `alg: none` | 宣稱不需要簽章 | 函式庫沒有這個演算法 |
| 演算法混淆 | 把公鑰當成 HMAC 密鑰 | 演算法由金鑰決定 |
| 降級 | 用 ES384 的 `kid` 配 ES256 簽章 | 每把金鑰只配一種演算法 |
| 自帶金鑰 | 把自己的公鑰放進標頭 | 只查本機清單 |
| 跨服務重用 | 拿別的服務的 token 來用 | 檢查 `aud` |
| 混用 token 種類 | 拿 ID token 當 access token | 檢查 `typ` |

選一種攻擊，看寬鬆和嚴格的驗證端各會怎麼判斷：

[互動圖：對 JWT 驗證端發動攻擊](https://tedmax100.github.io/rust-practice/es384/?part=attack)

### 演算法混淆

公鑰是公開的。如果驗證端照著 `alg: HS256` 去做，就會拿公鑰當 HMAC 密鑰，而攻擊者也有同一把：

```rust
// excerpt: examples/es384-jwt/tests/attacks.rs
/// 演算法混淆：把公開的公鑰當成 HMAC 密鑰來簽。
#[test]
fn public_key_used_as_hmac_secret_is_rejected() {
    let issuer = es384_issuer();
    let jwks = jwks(&[&issuer]);
    let public_key = DecodingKey::from_jwk(&jwks.keys[0]).expect("公鑰可以解碼");
    let public_bytes = public_key.try_get_as_bytes().expect("EC 公鑰是一段 bytes");
    let secret = EncodingKey::from_secret(public_bytes).expect("密鑰不是空的");
    let token = jsonwebtoken::encode(&forged_header(Algorithm::HS256), &claims(), &secret)
        .expect("攻擊者可以簽發");
    let verifier = verifier(&jwks, Policy::Es384Only);
    assert_invalid(&verifier, &token, &ErrorKind::InvalidAlgorithm);
}
```

### 降級攻擊

這是遷移期間最需要注意的情況。兩種演算法同時存在時，如果只檢查「`alg` 在允許清單內」，新金鑰的安全性就會被舊演算法拖累：

```rust
// excerpt: examples/es384-jwt/tests/attacks.rs
/// 降級：遷移期間雖然接受 ES256，但 ES384 金鑰的 `kid` 不能拿來配 ES256。
#[test]
fn downgrade_to_es256_under_the_es384_kid_is_rejected() {
    let (new, old) = (es384_issuer(), es256_issuer());
    let verifier = verifier(&jwks(&[&new, &old]), Policy::MigratingFromEs256);
    let attacker = EncodingKey::from_ec_pem(p256_pem().as_bytes()).expect("PEM 是 PKCS#8");
    let token = jsonwebtoken::encode(&forged_header(Algorithm::ES256), &claims(), &attacker)
        .expect("攻擊者可以簽發");
    assert_invalid(&verifier, &token, &ErrorKind::InvalidAlgorithm);
}
```

### 自帶金鑰

```rust
// excerpt: examples/es384-jwt/tests/attacks.rs
/// 攻擊者用自己的金鑰簽名，再把公鑰放進標頭，希望驗證端直接採用。
#[test]
fn key_embedded_in_the_header_is_ignored() {
    let verifier = verifier(&jwks(&[&es384_issuer()]), Policy::Es384Only);
    let attacker = EncodingKey::from_ec_pem(p384_pem().as_bytes()).expect("PEM 是 PKCS#8");
    let mut header = forged_header(Algorithm::ES384);
    header.jwk = Some(Jwk::from_encoding_key(&attacker, Algorithm::ES384).expect("演算法相符"));
    let token = jsonwebtoken::encode(&header, &claims(), &attacker).expect("攻擊者可以簽發");
    assert_invalid(&verifier, &token, &ErrorKind::InvalidSignature);
}
```

### 確認函式庫的預設行為

這個測試把上一章的陷阱固定下來。未來函式庫改變行為時，測試會通知你：

```rust
// excerpt: examples/es384-jwt/tests/attacks.rs
/// `set_audience` 只在 token 帶有 `aud` 時才檢查，這是函式庫的預設行為。
#[test]
fn missing_audience_passes_library_defaults_but_not_ours() {
    let pem = p384_pem();
    let issuer = Issuer::new(NEW_KID, Algorithm::ES384, &pem).expect("PEM 是 PKCS#8");
    let key = EncodingKey::from_ec_pem(pem.as_bytes()).expect("PEM 是 PKCS#8");
    let without_audience = json!({
        "iss": ISSUER, "sub": "alice", "exp": get_current_timestamp() + 300, "jti": "7f3c",
    });
    let token = jsonwebtoken::encode(&forged_header(Algorithm::ES384), &without_audience, &key)
        .expect("可以簽發");

    let jwks = jwks(&[&issuer]);
    let public_key = DecodingKey::from_jwk(&jwks.keys[0]).expect("公鑰可以解碼");
    let mut defaults = Validation::new(Algorithm::ES384);
    defaults.set_audience(&[AUDIENCE]);
    assert!(jsonwebtoken::decode::<serde_json::Value>(&token, &public_key, &defaults).is_ok());

    // 我們的 Claims 要求 aud 欄位，strict_validation 也把它列為必填。
    assert!(matches!(
        verifier(&jwks, Policy::Es384Only).verify(&token),
        Err(Rejection::Invalid(_))
    ));
}
```

### 測試本身可靠嗎

全部通過的測試，也可能什麼都沒測到。檢查方法是**故意改壞程式，看測試會不會失敗**。寫這份範例時，我們逐一移除驗證端的防線：

| 改壞的地方 | 失敗的測試 |
|------------|------------|
| 允許所有 EC 演算法 | `downgrade_to_es256_under_the_es384_kid_is_rejected` |
| 採用標頭內的 `jwk` | `key_embedded_in_the_header_is_ignored` |
| 不檢查 `typ` | `id_token_is_not_an_access_token` |
| 不檢查曲線 | `p256_key_labelled_es384_is_rejected_at_startup` |
| 不檢查 `iss`、`aud` 或 `exp` | `wrong_claims_are_rejected` |
| `Es384Only` 也接受 ES256 | `es256_is_rejected_after_migration_even_if_the_jwks_still_lists_it` |

每一項都有測試抓到。你也可以自己改一行 `verifier.rs`，再執行 `cargo test` 看看。

## 從 ES256 遷移
Duration: 8

### 順序：先驗證端，後簽發端

順序反過來，還沒升級的服務會拒絕所有新 token。

| 步驟 | 簽發端 | 驗證端 | 確認什麼 |
|------|--------|--------|----------|
| 1 | 仍簽 ES256，JWKS 加入 ES384 公鑰 | 部署 `MigratingFromEs256` | 所有驗證端都已載入新金鑰 |
| 2 | 改簽 ES384 | 不變 | log 裡的 ES256 逐漸歸零 |
| 3 | JWKS 移除 ES256 公鑰 | 改為 `Es384Only` | 沒有合法請求被拒絕 |

步驟 2 到 3 至少要等舊 token 全部過期。`VerifiedToken` 的 `algorithm` 欄位就是用來觀察進度的。

步驟 3 要**訂出日期**。只要驗證端還接受 ES256，能偽造 P-256 簽章的人就仍然進得來，不管你簽發的是什麼。

### 測試遷移的每個階段

```rust
// excerpt: examples/es384-jwt/tests/attacks.rs
#[test]
fn both_algorithms_work_while_migrating() {
    let (new, old) = (es384_issuer(), es256_issuer());
    let verifier = verifier(&jwks(&[&new, &old]), Policy::MigratingFromEs256);
    for (issuer, expected) in [(&new, Algorithm::ES384), (&old, Algorithm::ES256)] {
        let token = issuer.issue(&claims()).expect("可以簽發");
        let verified = verifier.verify(&token).expect("遷移期間兩種都要通過");
        assert_eq!(verified.algorithm, expected);
    }
}
```

```rust
// excerpt: examples/es384-jwt/tests/attacks.rs
/// 遷移完成後，就算 JWKS 忘了移除舊金鑰，本機政策仍然會擋下。
#[test]
fn es256_is_rejected_after_migration_even_if_the_jwks_still_lists_it() {
    let (new, old) = (es384_issuer(), es256_issuer());
    let verifier = verifier(&jwks(&[&new, &old]), Policy::Es384Only);
    let token = old.issue(&claims()).expect("可以簽發");
    assert!(matches!(
        verifier.verify(&token),
        Err(Rejection::UnknownKey)
    ));
}
```

第二個測試的重點是：安全性由驗證端自己的政策決定，不依賴別人記得清理 JWKS。

### 產生 P-384 金鑰

```console
openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-384 -out private.pem
openssl pkey -in private.pem -pubout -out public.pem
```

`genpkey` 輸出 PKCS#8 格式（開頭是 `BEGIN PRIVATE KEY`），可以直接交給 `Issuer::new`。正式環境的私鑰應該放在 KMS 或 HSM，不要存成檔案。

## 代價與下一步
Duration: 6

### ES384 比較慢，但通常不是瓶頸

執行 `cargo run --release --example cost`，在 AMD Ryzen 5 3600 上的結果：

| 演算法 | 簽章大小 | 簽章時間 | 驗證時間 |
|--------|----------|----------|----------|
| ES256 | 64 bytes | 27 µs | 50 µs |
| ES384 | 96 bytes | 135 µs | 200 µs |
| ML-DSA-65 | 3,309 bytes | 131 µs | 45 µs |

ES384 驗證約慢 4 倍，但單一核心每秒仍可驗證約 5,000 次。零信任的每個服務都要驗證，請先用自己的流量估算，**不要用快取驗證結果來省時間**，除非你也處理了過期與撤銷。

### 真正的目標是 ML-DSA

ML-DSA 是 NIST 標準化的後量子簽章，JWT 的用法由 [RFC 9964](https://www.rfc-editor.org/rfc/rfc9964.html) 定義。從上表可以看出，它的問題不在速度，而在**大小**：ML-DSA-65 的簽章編碼後有 4,412 個字元，光簽章就超過瀏覽器 cookie 常見的 4 KB 上限，也可能碰到 proxy 的標頭限制。

`jsonwebtoken` 12 還不支援 ML-DSA。現在可以先做的是：

- 量一下目前 token 經過的 cookie、標頭與資料庫欄位，看能不能容納 5 KB 以上。
- 確認驗證端遇到看不懂的金鑰會忽略，而不是故障。範例的 `ml_dsa_key_in_the_jwks_is_skipped` 就在測這件事。
- 把演算法集中在一個地方決定。本範例日後要加 ML-DSA，從 `Policy` 開始改就好。

### 演算法之外

ES384 只能證明 token 是誰簽的、有沒有被改過，**不能證明拿著 token 的人就是本人**。零信任架構還需要：

- **短效 token**：以分鐘計，縮短外洩後的可用時間。
- **綁定持有者**：用 mTLS 或 DPoP，讓偷來的 token 不能用。
- **每次請求都做授權**：驗證通過只代表身分可信，不代表有權限。
- **TLS 一起更新**：OWASP 建議 TLS 1.3 優先使用 X25519MLKEM768。

## 檢查清單
Duration: 4

### 上線前逐項確認

- 驗證端的演算法寫在本機設定，不看 token 的 `alg`
- 每把金鑰有自己的 `kid`，而且只配一種演算法
- `iss`、`aud`、`exp` 都是必填，不只是「有帶才檢查」
- 檢查 `typ`，access token 和 ID token 不能混用
- 忽略標頭裡的 `jwk`、`jku`、`x5c`
- 撤銷名單使用 `jti`，不使用 token 字串
- 從 KMS 或 OpenSSL 取得的簽章，已由 DER 轉成 96 bytes
- 停止接受 ES256 的日期已經訂好
- CI 會執行標準測試向量與攻擊測試

### 動手試

1. 在 `strict_validation` 拿掉 `set_required_spec_claims`，哪些測試會失敗？如果都沒有，是哪一層還在保護你？
2. 替 `Claims` 加上 `nbf`，再寫一個「還沒生效的 token 會被拒絕」的測試。
3. 寫一個以 `jti` 為鍵的撤銷名單，再用 `signature_is_malleable` 的手法試著繞過它。

### 延伸閱讀

- [OWASP JSON Web Token Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/JSON_Web_Token_Cheat_Sheet.html)
- [OWASP Post Quantum Cryptography Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Post_Quantum_Cryptography_Cheat_Sheet.html)
- [RFC 8725：JWT 最佳實務](https://www.rfc-editor.org/rfc/rfc8725.html)
- [RFC 9068：Access token 的 JWT 格式](https://www.rfc-editor.org/rfc/rfc9068.html)
- [NIST SP 800-207：零信任架構](https://csrc.nist.gov/pubs/sp/800/207/final)
- [Wycheproof 測試向量](https://github.com/C2SP/wycheproof)
