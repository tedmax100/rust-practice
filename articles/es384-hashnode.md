2026 年 12 月，OWASP 更新安全開發指引，建議 JWT 停用 **ES256**，還需要傳統簽章的系統改用 **ES384**。

改設定很簡單，把 `ES256` 換成 `ES384` 就好。但這個名字到底代表什麼？為什麼 384 比 256 好？換了就安全嗎？

這篇文章把 ES384 拆開來，每個零件都有一個**可以動手玩的元件**。文章裡的動圖是操作過程，點下去就能自己試。所有計算都在你的瀏覽器即時執行，用的是真正的 P-384。

先試試這個：改掉訊息裡的任何一個字，看簽章怎麼變。

[![改掉訊息的一個字，SHA-384 指紋與簽章的位元就翻轉一半](https://tedmax100.github.io/rust-practice/es384/img/hero.gif)](https://tedmax100.github.io/rust-practice/es384/?part=hero)

*[點這裡自己玩](https://tedmax100.github.io/rust-practice/es384/?part=hero)*

## ES384 是一份配方的名字

它不是新的演算法，只是規定「這三樣一起用」：

1. **SHA-384**：先把訊息壓成 384 位元的指紋。
2. **P-384**：再選一條橢圓曲線，當作只能單向通行的道路。
3. **ECDSA**：最後照步驟，用私鑰在曲線上簽下指紋。

同一家族的其他名字，也是同樣的組合方式：

| 名字 | 曲線 | 雜湊 | 簽章大小 |
|---|---|---|---|
| ES256 | P-256 | SHA-256 | 64 bytes |
| **ES384** | **P-384** | **SHA-384** | **96 bytes** |
| ES512 | P-521 | SHA-512 | 132 bytes |

ES512 配的是 P-**521**，不是打錯字。名字裡的數字是雜湊長度，曲線由標準另外指定。

## SHA-384：改一個位元，指紋就面目全非

簽章不直接簽訊息，而是簽訊息的指紋。所以指紋必須做到一件事：**只要訊息有任何改動，就要看得出來。**

選一個字，翻轉它的任一個位元，再拖動回合數：

[![翻轉一個位元後，差異在 80 個回合內擴散到整個內部狀態](https://tedmax100.github.io/rust-practice/es384/img/sha.gif)](https://tedmax100.github.io/rust-practice/es384/?part=sha)

*[點這裡自己玩](https://tedmax100.github.io/rust-practice/es384/?part=sha)*

一開始兩邊只差 1 個位元，大約 7 個回合後，內部狀態就有一半不同。之後還會繼續攪拌到第 80 回合。

**384 是故意少給的結果。** SHA-384 和 SHA-512 用同一套引擎，內部都有 512 位元，但 SHA-384 只輸出 384 位元。攻擊者看不到完整的內部狀態，就不能接在後面繼續算。SHA-256 和 SHA-512 都有的「長度延伸攻擊」，因此對它無效。

Rust 只要一行：

```rust
/// 第一步：SHA-384 把任意長度的訊息變成 48 bytes 的指紋。
pub fn fingerprint(message: &[u8]) -> [u8; 48] {
    Sha384::digest(message).into()
}
```

## P-384：走過去很容易，走回來沒辦法

先講目的。有了指紋，還需要一種**正著算很快、倒著算不回來**的計算。這樣我就能公開答案，你卻推不出我用了哪個數字。

橢圓曲線就是用來做出這種計算的，分四步來看。

### 第一步：曲線就是一條公式

> y² = x³ + a·x + b

符合公式的所有點 (x, y) 連起來，就是曲線。換一組 a、b，就是另一條曲線：

[![調整 a 和 b，橢圓曲線的形狀跟著改變](https://tedmax100.github.io/rust-practice/es384/img/shape.gif)](https://tedmax100.github.io/rust-practice/es384/?part=shape)

*[點這裡自己玩](https://tedmax100.github.io/rust-practice/es384/?part=shape)*

P-384 也是這條公式：a 是 −3，b 是一個 384 位元的大數字。這組數字由美國 NIST 選定後公開，全世界共用，你不用自己選。

後面的例子用 a = −3、b = 3，公式一樣，只是數字小到看得懂。

### 第二步：規則只有一條，兩個點可以相加

這裡的「加」不是一般的加法，而是一條規則：**給兩個點，得出曲線上的第三個點。**

在曲線上隨便挑兩個點，叫做 P 和 Q。通過它們畫一條直線，會再碰到曲線一次。把那個點上下翻轉，就是 P + Q：

[![拖曳曲線上的 Q 點，P + Q 跟著移動](https://tedmax100.github.io/rust-practice/es384/img/add.gif)](https://tedmax100.github.io/rust-practice/es384/?part=add)

*[點這裡自己玩](https://tedmax100.github.io/rust-practice/es384/?part=add)*

如果兩個點是同一個，就畫不出「通過兩點的直線」，改用切線。這就是 P + P，簡寫成 2P。

### 第三步：從 G 開始，一直加

實際使用時不會隨便挑點，只有一個約定好的起點，叫做 **G**，和 a、b 一起寫在標準裡。

一開始手上只有 G，所以先自己加自己，再一個一個加上去：

| 結果 | 怎麼來的 | 用哪條規則 | 走到的點 |
|---|---|---|---|
| G | 起點 | | (5, 28) |
| 2G | G + G | 兩點相同，用切線 | (29, 37) |
| 3G | 2G + G | 兩點不同，用直線 | (30, 16) |
| 4G | 3G + G | 兩點不同，用直線 | (60, 35) |

數字就是「加了幾個 G」，沒有別的意思。

[![從 G 開始每次加一個 G，走到的點在圖上亂跳](https://tedmax100.github.io/rust-practice/es384/img/steps.gif)](https://tedmax100.github.io/rust-practice/es384/?part=steps)

*[點這裡自己玩](https://tedmax100.github.io/rust-practice/es384/?part=steps)*

圖上不再是平滑的曲線，因為密碼學只用整數，超過上限就取餘數。曲線會變成一堆散落的點，但加法規則完全一樣。

### 第四步：私鑰是步數，公鑰是終點

選一個祕密數字 d，把 G 加 d 次：

- **d 是私鑰。**
- **走到的點 d·G 是公鑰。**

元件裡的紅圈是別人的公鑰。猜得出他走了幾步嗎？

[![從 G 出發逐步嘗試，第 47 步找到別人的私鑰](https://tedmax100.github.io/rust-practice/es384/img/walk.gif)](https://tedmax100.github.io/rust-practice/es384/?part=walk)

*[點這裡自己玩](https://tedmax100.github.io/rust-practice/es384/?part=walk)*

**倒著算很慢。** d 每加 1，位置就亂跳，看不出離目標近還是遠。這條小曲線可以一個一個試，最多 72 次；P-384 用目前已知最好的方法，仍要大約 2¹⁹² 次。

**正著算很快。** 假設私鑰是 47，不必真的加 46 次。一路加倍得到 2G、4G、8G、16G、32G，再把 32 + 8 + 4 + 2 + 1 加起來，9 次就到。P-384 也只要幾百次。

這個差距就是公開金鑰密碼學的基礎。一句話總結：**私鑰是「走了幾步」，公鑰是「走到哪裡」。**

用 Rust 寫只有一行，`*` 就是「加這麼多次」：

```rust
/// 第二步：在 P-384 上把基準點 G 加 `scalar` 次。正著算很快，反推做不到。
pub fn walk_from_generator(scalar: &Scalar) -> ProjectivePoint {
    ProjectivePoint::GENERATOR * scalar
}
```

### 384 比 256 多買到什麼

答案是**安全餘裕**。拖動滑桿，假設有人找到了更厲害的攻擊方法：

[![攻擊變強時 P-256 先倒下，換成量子電腦則兩條一起倒](https://tedmax100.github.io/rust-practice/es384/img/margin.gif)](https://tedmax100.github.io/rust-practice/es384/?part=margin)

*[點這裡自己玩](https://tedmax100.github.io/rust-practice/es384/?part=margin)*

攻擊變強時，P-256 會先倒下，P-384 還撐著。但勾選「量子電腦」之後，**兩條會一起倒**。這件事後面會再提到。

## ECDSA：不交出私鑰，也能證明你有私鑰

現在把指紋和曲線組合起來。簽章時，除了私鑰 d 和指紋 z，還需要一個**只用一次的祕密數字 k**（和私鑰 d 不同，每次簽章都要換新的）：

1. 從 G 走 k 步，得到點 R。
2. 取 R 的 x 座標，叫做 r。
3. 計算 s = (z + r × d) ÷ k。
4. 送出 (r, s)，把 k 丟掉。

驗證的人不知道 d，也不知道 k，但可以用公鑰從另一個方向走。如果走到同一個點，簽章就成立：

[![改變 k 時驗證仍然通過，偷改訊息後就驗證失敗](https://tedmax100.github.io/rust-practice/es384/img/ecdsa.gif)](https://tedmax100.github.io/rust-practice/es384/?part=ecdsa)

*[點這裡自己玩](https://tedmax100.github.io/rust-practice/es384/?part=ecdsa)*

勾選「偷偷把訊息換掉」，驗證時就會走到別的地方。

為什麼會走到同一個點？因為 s 裡面藏著 d 和 k，驗證時的除法剛好讓 d 抵消，只剩下 k·G，也就是 R。不知道 d 的人，湊不出能抵消的 s。

用 Rust 寫出來，和上面的步驟一一對應：

```rust
/// 第三步：ECDSA 簽章。`k` 必須保密，而且每次都不同。
///
/// 回傳 `None` 表示這個 `k` 剛好不能用，要換一個。
pub fn sign(private_key: &Scalar, k: &Scalar, message: &[u8]) -> Option<(Scalar, Scalar)> {
    let z = to_scalar(&fingerprint(message));
    let r = x_coordinate(&walk_from_generator(k));
    let k_inverse: Scalar = Option::from(k.invert())?;
    let s = k_inverse * (z + r * private_key);
    let usable = !bool::from(r.is_zero() | s.is_zero());
    usable.then_some((r, s))
}
```

```rust
/// 驗證只需要公鑰：兩條路走到同一個點，簽章就成立。
pub fn verify(public_key: &ProjectivePoint, message: &[u8], (r, s): (Scalar, Scalar)) -> bool {
    let z = to_scalar(&fingerprint(message));
    let Some(s_inverse) = Option::<Scalar>::from(s.invert()) else {
        return false;
    };
    let point = walk_from_generator(&(z * s_inverse)) + *public_key * (r * s_inverse);
    !bool::from(r.is_zero()) && x_coordinate(&point) == r
}
```

這是拆開來看的教學版本，正式環境請用成熟的函式庫。

### k 用兩次，私鑰就沒了

ECDSA 最危險的地方在 k。同一個 k 簽了兩則訊息，**任何人**都能算出你的私鑰。Sony PS3 的簽章金鑰就是這樣洩漏的。

按下按鈕，親手算一次：

[![重複使用 k 的兩個簽章，直接算出私鑰](https://tedmax100.github.io/rust-practice/es384/img/reuse.gif)](https://tedmax100.github.io/rust-practice/es384/?part=reuse)

*[點這裡自己玩](https://tedmax100.github.io/rust-practice/es384/?part=reuse)*

這不需要破解任何東西，只是兩條方程式解兩個未知數：

```rust
/// 同一個 `k` 簽了兩則訊息，任何人都能算出私鑰。
pub fn steal_private_key(
    (first, (r, s1)): (&[u8], (Scalar, Scalar)),
    (second, (_, s2)): (&[u8], (Scalar, Scalar)),
) -> Option<Scalar> {
    let (z1, z2) = (
        to_scalar(&fingerprint(first)),
        to_scalar(&fingerprint(second)),
    );
    let k = (z1 - z2) * Option::<Scalar>::from((s1 - s2).invert())?;
    let r_inverse: Scalar = Option::from(r.invert())?;
    Some((s1 * k - z1) * r_inverse)
}
```

現在常見的防護是 [RFC 6979](https://www.rfc-editor.org/rfc/rfc6979.html)：用私鑰和訊息推導出 k，不依賴亂數產生器。

## 放進 JWT：固定 96 bytes

JWT 有三段：標頭、內容、簽章。前兩段只是編碼，**沒有加密**，誰都讀得到。

ES384 的簽章是 r 和 s 各補滿 48 bytes 再接起來，永遠是 96 bytes。最常見的坑是 OpenSSL 和許多 KMS 輸出的是 DER 格式，長度會變動，直接放進 JWT 會驗證失敗：

[![修改 JWT 內容後簽章跟著改變，DER 格式的長度會變動](https://tedmax100.github.io/rust-practice/es384/img/jwt.gif)](https://tedmax100.github.io/rust-practice/es384/?part=jwt)

*[點這裡自己玩](https://tedmax100.github.io/rust-practice/es384/?part=jwt)*

## 換成 ES384 就安全了嗎

還沒。許多 JWT 漏洞和數學無關，問題出在驗證端**太相信 token**。

這次你是攻擊者，手上只有公鑰和 alice 的 token，目標是變成管理員：

[![用六種 token 測試兩個驗證端，其中三種攻破了左邊的驗證端](https://tedmax100.github.io/rust-practice/es384/img/attack.gif)](https://tedmax100.github.io/rust-practice/es384/?part=attack)

*[點這裡自己玩](https://tedmax100.github.io/rust-practice/es384/?part=attack)*

左邊的驗證端用了一樣的 ES384、一樣的 P-384，照樣被攻破三次。差別只有一條規則：

> 演算法和公鑰都由驗證端決定，token 說的不算。

零信任架構裡每個服務都要驗證 token，只要有一個服務寫成左邊那樣，換再強的演算法都沒用。

以下是 Rust 版本，用 `jsonwebtoken` 搭配 AWS-LC。金鑰、演算法、簽發者和受眾都事先綁定在 `trusted` 裡：

```rust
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

有兩個細節值得注意：

- **`aud` 要設成必填。** `jsonwebtoken` 的 `set_audience` 只在 token 帶有 `aud` 時才檢查，沒帶就直接放行。
- **撤銷名單要記 `jti`，不要記整串 token。** 元件裡的「換一個等價簽章」不需要私鑰，就能做出另一個有效的 token 字串。

## 怎麼相信一份實作

演算法可信，不代表套件可信。例如 Rust 的 `p384` 套件，在 README 就寫明「從未經過獨立稽核」。所以範例專案做了三層檢查：

1. **標準答案**：RFC 6979 公布了私鑰、k 和簽章，每個數字都要一致。
2. **刁鑽的輸入**：[Wycheproof](https://github.com/C2SP/wycheproof) 的 280 筆向量，其中 87 筆必須拒絕。2022 年 Java 的 [CVE-2022-21449](https://nvd.nist.gov/vuln/detail/CVE-2022-21449)，就是接受了 r 和 s 都是 0 的簽章。
3. **互相驗證**：`p384` 和 AWS-LC 簽出來的結果，要能通過對方的驗證。

這篇文章的互動元件，也通過了前兩項檢查。

## 該不該換

**P-256 目前沒有公開的攻擊方法。** OWASP 的建議來自 [Bruce Schneier 轉述的消息](https://www.schneier.com/blog/archives/2026/12/nsa-urging-transition-to-post-quantum-cryptography.html)和[專家的推論](https://words.filippo.io/nsa-advisory/)，屬於預防措施，OWASP 自己也註明實際影響未知。

比較務實的做法是：可以換，但當成中繼站。代價不算大：

| 演算法 | 簽章大小 | 驗證一次 | 抗量子 |
|---|---|---|---|
| ES256 | 64 bytes | 50 µs | 否 |
| ES384 | 96 bytes | 200 µs | 否 |
| ML-DSA-65 | 3,309 bytes | 45 µs | 是 |

（在 AMD Ryzen 5 3600 上以 AWS-LC 實測。）

真正的下一站是 ML-DSA，它在 JWT 的用法已由 [RFC 9964](https://www.rfc-editor.org/rfc/rfc9964.html) 訂定。它的驗證比 ES384 還快，難處在簽章很大，光簽章就超過瀏覽器 cookie 常見的 4 KB 上限。

要從 ES256 遷移，順序是：

1. 驗證端先升級，同時接受 ES256 和 ES384，而且每把金鑰只配一種演算法。
2. 簽發端改簽 ES384。
3. 等舊 token 全部過期，驗證端停止接受 ES256。

第三步最容易被忘記。只要驗證端還接受 ES256，換了等於沒換。

## 自己玩玩看

- [完整的互動圖解](https://tedmax100.github.io/rust-practice/es384/)：所有元件都在同一頁
- [Rust 範例與測試](https://github.com/tedmax100/rust-practice/tree/main/examples/es384-jwt)：下載後執行 `cargo test`
- [OWASP JSON Web Token Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/JSON_Web_Token_Cheat_Sheet.html)
- [OWASP Post Quantum Cryptography Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Post_Quantum_Cryptography_Cheat_Sheet.html)
- [RFC 7518：ES384 的定義](https://www.rfc-editor.org/rfc/rfc7518.html#section-3.4)
