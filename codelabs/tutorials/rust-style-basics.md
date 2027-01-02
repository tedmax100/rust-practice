author: Nathan
summary: 從零開始學 Rust，每一章都對照 Google Rust Style Guide，從第一行程式就養成好習慣
id: rust-style-basics
categories: rust,style-guide,beginner
environments: Web
status: Published

# Rust 入門：從第一行就寫對（對照 Google Rust Style Guide）

## 課程簡介與環境
Duration: 5

### 歡迎來到 Rust！

這門課用 Codelabs 的步驟式格式，帶你從零學 Rust。和一般教學不同的是：**每一章的範例都對照 [Google Rust Style Guide](https://google.github.io/styleguide/rustguide.html)**，讓你不用事後改壞習慣。

### 你將學到什麼

- 變數、型別、函式與控制流程
- 所有權與借用（Rust 最重要的觀念），以及字串與 UTF-8
- 生命週期標註，以及 `Box`、`Rc`、`RefCell`、`Arc` 的選擇
- struct、enum、newtype 的設計與模式匹配
- `Option` / `Result` 錯誤處理
- `Vec`、`HashMap`、迭代器與閉包
- trait 與命名慣例
- 模組、文件註解與測試

### 如何保證教學本身沒有違反風格指南？

本專案的每一段 Rust 範例都會在建置時被自動檢查：

| 檢查 | 工具 | 對應指南內容 |
|------|------|--------------|
| 格式 | `rustfmt`（`max_width = 100`） | Code formatting |
| 慣用寫法與禁用項目 | `clippy`（見 `Cargo.toml` 的 `[lints]`） | Ownership、Function inputs、Implementation concerns |
| 可編譯、測試通過 | `rustc --test` | Test frameworks |

Positive
: 刻意示範錯誤寫法的區塊，第一行會標註「反例」，建置檢查會略過它們，其餘範例必須通過全部檢查。反例後面的錯誤訊息是編譯器的實際輸出，只刪去無關的部分。

### 直接在頁面上執行

Positive
: 範例下方有「執行」按鈕，不用安裝任何東西。標註「反例」的也可以：先看編譯器怎麼說，再自己改到編譯過。按「編輯」就能改，改壞了就按「還原」。程式會送到官方的 Rust Playground 編譯。

### 安裝環境

安裝 Rust 工具鏈（含 `cargo`、`rustfmt`、`clippy`）：

```console
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
rustup component add rustfmt clippy
cargo --version
```

### 專案的風格設定檔

專案根目錄的 `rustfmt.toml`：

```toml
max_width = 100
```

之後每次提交前執行（多個 crate 的 workspace 專案請加上 `--workspace`）：

```console
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

Negative
: 風格指南的 `imports_granularity = "Module"`、`hex_literal_case = "Lower"` 等 rustfmt 選項目前需要 nightly 工具鏈，stable 無法啟用，本課程以人工遵守並在對應章節提醒。

## 第一個程式與 Cargo
Duration: 5

### Hello, world

```rust
fn main() {
    println!("Hello, world!");
}
```

用 `cargo new hello` 建立專案，`cargo run` 執行（下一章會詳細介紹 Cargo）。`fn main` 是程式進入點，`println!` 結尾的 `!` 表示它是巨集。

### 風格指南怎麼說？

- 格式一律交給 `rustfmt`，不要手動調整。需要 `#[rustfmt::skip]` 只能是為了刻意對齊或產生的程式碼，不可因為個人喜好。
- 巨集的優先順序：先用一般函式、型別、trait；其次才是 `macro_rules!`；`proc_macro` 是最後手段。初學階段只要會「使用」巨集就夠了。

## Cargo 與專案結構
Duration: 10

Cargo 是 Rust 的建置工具與套件管理員：建立專案、編譯、執行、測試、下載依賴都靠它。

### 建立專案

```console
cargo new hello
cd hello
cargo run
```

`cargo new` 會產生下面的結構：

```text
hello/
├── Cargo.toml      專案設定（名稱、版本、依賴、lint）
├── .gitignore      預設忽略 /target
└── src/
    └── main.rs     程式進入點
```

第一次 `cargo run` 之後還會多出：

- `Cargo.lock`：記錄實際解析出的依賴版本。
- `target/`：編譯產物，已被 `.gitignore` 忽略，不要提交。

Positive
: 建立函式庫用 `cargo new --lib mylib`，入口檔會變成 `src/lib.rs`。

### 逐行讀懂 Cargo.toml

本專案的設定如下：

```toml
[package]
name = "rust_practice"
version = "0.1.0"
edition = "2021"

[dependencies]

[lints.rust]
unsafe_code = "forbid"

[lints.clippy]
unwrap_used = "warn"
wildcard_imports = "warn"
```

| 區塊 | 意義 |
|------|------|
| `[package]` | 專案名稱、版本；`edition` 是 Rust 語言版本，新專案用 `2021`（或更新的版本） |
| `[dependencies]` | 執行時需要的外部套件（crate） |
| `[lints.rust]` / `[lints.clippy]` | 專案層級的 lint 規則，需要 Rust 1.74 以上 |

把 lint 寫在 `Cargo.toml`，團隊每個人與 CI 就用同一組規則，這正是用工具落實風格指南的方式。

### 常用指令

| 指令 | 用途 | 使用時機 |
|------|------|----------|
| `cargo check` | 只檢查能否編譯，不產生執行檔 | 編輯時最常用，速度最快 |
| `cargo build` | 編譯 debug 版 | 需要執行檔時 |
| `cargo run` | 編譯並執行 | 日常開發 |
| `cargo build --release` | 編譯最佳化版本 | 發布、效能測試 |
| `cargo test` | 執行測試 | 提交前 |
| `cargo fmt` | 用 rustfmt 格式化 | 存檔或提交前 |
| `cargo clippy` | 靜態分析 | 提交前 |
| `cargo doc --open` | 產生並開啟文件 | 查 API |

debug 與 release 的產物分別放在 `target/debug/` 與 `target/release/`。

### 加入依賴

```console
cargo add rand@0.8
```

這會在 `Cargo.toml` 的 `[dependencies]` 加上：

```toml
[dependencies]
rand = "0.8"
```

之後 `cargo build` 會自動從 crates.io 下載並編譯。`"0.8"` 代表相容 0.8.x 的版本，實際解析到的精確版本記錄在 `Cargo.lock`。

Negative
: 依賴要有明確的版本需求，不要寫成 `rand = "*"`。`*` 會讓任何版本都符合，之後一次更新就可能讓整個專案無法編譯。

### Cargo.lock 要不要提交？

- **應用程式（binary）**：要提交，確保每個人與 CI 建置出相同結果。
- **函式庫（library）**：傳統上可不提交，因為使用者會自行解析版本。

本專案是應用程式，所以提交 `Cargo.lock`。

### 風格指南相關重點

- 格式化永遠交給 `cargo fmt`；`rustfmt.toml` 放在專案根目錄，所有人共用。
- 風格指南偏好**小而專注的 crate**，一個 crate 負責一件事；專案變大時用 workspace 把多個 crate 放在同一個 repo。
- 第三方依賴要審慎：每多一個依賴就多一份維護與安全責任。
- 專案變大時用 workspace 拆成多個小 crate（見下一章）。
- 提交前固定跑 `cargo fmt --check`、`cargo clippy --all-targets -- -D warnings`、`cargo test`，這三個指令就是風格指南的自動把關。

## Workspace：多個 crate 一起管理
Duration: 12

### 為什麼需要 workspace？

Google Rust Style Guide 偏好**小而專注的 crate**：一個 crate 做一件事，彼此透過明確的 API 相依。專案變大之後，把所有 crate 放進同一個 repo 並用 **workspace** 統一管理，就能：

- 共用同一個 `Cargo.lock` 與 `target/`，依賴只下載、編譯一次。
- 用一個指令檢查、測試所有 crate。
- 統一版本號、edition、依賴版本與 lint 規則。

### 目錄結構

```text
my-workspace/
├── Cargo.toml          workspace 根（不是 package）
├── Cargo.lock          整個 workspace 共用
├── target/             整個 workspace 共用
└── crates/
    ├── greeter/        函式庫 crate
    │   ├── Cargo.toml
    │   └── src/lib.rs
    └── app/            執行檔 crate
        ├── Cargo.toml
        └── src/main.rs
```

### 根目錄的 Cargo.toml

```toml
[workspace]
resolver = "2"
members = ["crates/*"]

[workspace.package]
version = "0.1.0"
edition = "2021"

[workspace.dependencies]
greeter = { path = "crates/greeter" }

[workspace.lints.rust]
unsafe_code = "forbid"

[workspace.lints.clippy]
unwrap_used = "warn"
```

| 區塊 | 意義 |
|------|------|
| `[workspace]` | 宣告這是 workspace；`members` 列出成員，可用 `crates/*` 萬用字元 |
| `resolver = "2"` | 依賴解析器版本，新的 workspace 建議明確寫出 |
| `[workspace.package]` | 成員可繼承的欄位（版本、edition 等） |
| `[workspace.dependencies]` | 全 workspace 統一的依賴版本，成員用 `.workspace = true` 引用 |
| `[workspace.lints]` | 全 workspace 統一的 lint 規則 |

Negative
: workspace 根的 Cargo.toml 如果同時有 `[package]`，它會同時是一個 crate（稱為 root package）。初學時建議根目錄只放 `[workspace]`，讓結構單純。

### 成員 crate 的 Cargo.toml

函式庫 `crates/greeter/Cargo.toml`：

```toml
[package]
name = "greeter"
version.workspace = true
edition.workspace = true

[lints]
workspace = true
```

執行檔 `crates/app/Cargo.toml`，依賴同一個 workspace 內的 `greeter`：

```toml
[package]
name = "app"
version.workspace = true
edition.workspace = true

[dependencies]
greeter.workspace = true

[lints]
workspace = true
```

`version.workspace = true` 表示沿用根目錄的設定；`[lints] workspace = true` 表示套用根目錄的 lint 規則，這樣所有 crate 都受同一組風格規則約束，不會有人漏設。

### 程式碼

`crates/greeter/src/lib.rs`：

```text
//! 問候語產生器。

/// 回傳給指定名稱的問候語。
pub fn greet(name: &str) -> String {
    format!("你好，{name}！")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn greets_by_name() {
        assert_eq!(greet("Rust"), "你好，Rust！", "問候語格式不符");
    }
}
```

`crates/app/src/main.rs`：

```text
fn main() {
    println!("{}", greeter::greet("workspace"));
}
```

Positive
: 這兩個檔案依賴其他 crate，無法像其他章節的範例一樣單獨編譯，所以用純文字呈現。整個 workspace 已在實際專案中通過 cargo fmt、clippy 與 cargo test 的檢查。

### 常用指令

| 指令 | 用途 |
|------|------|
| `cargo build --workspace` | 編譯所有成員 |
| `cargo test --workspace` | 測試所有成員 |
| `cargo clippy --workspace --all-targets -- -D warnings` | 檢查所有成員 |
| `cargo fmt --all --check` | 檢查所有成員的格式 |
| `cargo run -p app` | 只執行指定 crate |
| `cargo test -p greeter` | 只測試指定 crate |

在 workspace 內任何子目錄執行 cargo，都會找到根目錄的設定。不加 `--workspace` 時，只會作用在目前所在的 crate（或根 package）。

### 風格指南相關重點

- **小 crate**：一個 crate 負責一個明確的概念，需要時再拆分，避免一個巨大的 crate 包辦一切。
- **統一管理**：版本、edition、依賴與 lint 集中在根目錄，成員用 `workspace = true` 繼承，避免各 crate 規則不一致。
- **依賴方向**：下層函式庫不要依賴上層的執行檔；crate 之間不能循環依賴，編譯器會直接拒絕。
- **CI 一致**：CI 使用 `--workspace` 指令，確保每個成員都被檢查，不會有 crate 被漏掉。

Negative
: `[workspace.lints]` 繼承需要 Rust 1.74 以上，`[workspace.package]` 與 `[workspace.dependencies]` 需要 1.64 以上。

## 變數、型別與函式
Duration: 20

### 變數預設不可變

```rust
fn main() {
    let language = "Rust";
    let mut score = 0;
    for round in 1..=3 {
        score += round * 10;
    }
    println!("{language} 得分：{score}");
}
```

- `let` 宣告不可變變數；需要修改才加 `mut`。
- `1..=3` 是包含 3 的範圍。
- `{language}` 是行內格式化引數，把變數直接寫進字串。

### 遮蔽：同名的新變數

```rust
fn main() {
    let port = " 8080 ";
    let port: u16 = port.trim().parse().unwrap_or(80);
    println!("port = {port}");
}
```

第二個 `let` 宣告的是**新的變數**，只是名字相同，所以可以換型別。`mut` 只能改值，不能換型別。

在內層大括號裡遮蔽時，離開大括號後，外層的變數會原封不動地回來。想修改外層，就不要寫 `let`：

[互動圖：新的變數，還是改原本的？](https://tedmax100.github.io/rust-practice/scope/?part=names)

### 常用型別

| 型別 | 說明 |
|------|------|
| `i32`、`u64`、`usize` | 整數，沒寫就是 `i32`；`usize` 用在索引與長度 |
| `f64` | 浮點數，沒寫就是它 |
| `bool`、`char` | `char` 是一個 Unicode 字元，固定 4 bytes |
| `(i32, &str)` | tuple：固定數量、型別可以不同 |
| `[u8; 4]` | 陣列：長度是型別的一部分，不能變長 |
| `Vec<T>` | 可以變長的陣列，見「集合」一章 |

### 整數溢位：開發時會當掉，上線後會繞回去

`u8` 最大是 255。再加下去會怎樣，要看你怎麼編譯：

```rust
// 反例：開發時會 panic，用 --release 編譯則印出 4
fn add(used: u8, more: u8) -> u8 {
    used + more
}

fn main() {
    println!("{}", add(250, 10));
}
```

`cargo run` 會停下來告訴你 `attempt to add with overflow`，讓你在開發時就發現。`cargo run --release` 為了速度不做這個檢查，會悄悄得到 `4`。調整數字，看什麼時候會超過：

[互動圖：加超過了，會發生什麼事](https://tedmax100.github.io/rust-practice/diagrams/?part=overflow)

可能超過的地方，就選一個明確的寫法：

```rust
fn main() {
    let used: u8 = 250;
    println!("{:?}", used.checked_add(10));
    println!("{}", used.saturating_add(10));
    println!("{}", used.wrapping_add(10));
}
```

| 寫法 | 超過時 | 適合 |
|------|--------|------|
| `checked_add` | 回傳 `None` | 金額、數量，超過就是錯誤 |
| `saturating_add` | 停在最大值 | 進度、分數、重試次數 |
| `wrapping_add` | 繞回起點 | 雜湊、校驗碼 |

Positive
: 希望上線後也會檢查，就在 Cargo.toml 的 [profile.release] 加上 overflow-checks = true。代價是每次運算多一個檢查。

### 格式化輸出

`{}` 裡面可以加冒號，控制寬度、對齊和小數位數：

```rust
fn main() {
    let orders = [("espresso", 80.0, 12), ("latte", 120.5, 3)];
    println!("{:<10}|{:>8}|{:>5}", "item", "price", "no");
    for (name, price, number) in orders {
        println!("{name:<10}|{price:>8.2}|{number:05}");
    }
}
```

`{price:>8.2}` 是「靠右、佔 8 格、小數兩位」。自己調整看看：

[互動圖：{:} 冒號後面可以寫什麼](https://tedmax100.github.io/rust-practice/diagrams/?part=format)

除錯時用 `{:?}` 印出內容，`{:#?}` 會換行排好。更方便的是 `dbg!(x)`，它會一起印出檔名、行號和算式，而且印到 stderr，不會混進正常輸出。用完記得刪掉。

### 函式與回傳值

```rust
fn add(left: i32, right: i32) -> i32 {
    left + right
}

fn main() {
    let total = add(2, 3);
    println!("2 + 3 = {total}");
}
```

函式最後一個**沒有分號**的運算式就是回傳值。

### 迴圈：loop 可以回傳值

```rust
fn next_power_of_two(limit: u32) -> u64 {
    let mut value = 1;
    loop {
        if value > u64::from(limit) {
            break value;
        }
        value *= 2;
    }
}

fn main() {
    println!("{}", next_power_of_two(1000));

    let seats = [[1, 1, 1], [1, 0, 1], [0, 1, 1]];
    'rows: for (row, line) in seats.iter().enumerate() {
        for (column, seat) in line.iter().enumerate() {
            if *seat == 0 {
                println!("第一個空位：seats[{row}][{column}]");
                break 'rows;
            }
        }
    }
}
```

| 寫法 | 使用時機 |
|------|----------|
| `for` | 走訪範圍或集合，最常用 |
| `while` | 條件成立就繼續 |
| `loop` | 要在中間才知道何時結束，可用 `break 值` 回傳結果 |

`'rows` 是迴圈的標籤，讓內層的 `break` 直接跳出外層。

### 型別標註

Positive
: 風格指南建議：型別推論不明顯時就寫出明確型別，並且偏好型別標註而不是 turbofish（`::<>`）。

```rust
fn main() {
    let numbers: Vec<i32> = "1,2,3"
        .split(',')
        .map(|text| text.parse().unwrap_or(0))
        .collect();
    println!("{numbers:?}");
}
```

上面用 `let numbers: Vec<i32>` 標註，而不是 `.collect::<Vec<i32>>()`。

## 所有權與借用
Duration: 20

### 三條規則

1. 每個值都有一個擁有者。
2. 同一時間只有一個擁有者。
3. 擁有者離開作用域，值就被釋放。

選不同的寫法，看資料最後是誰的：

[互動圖：這一行之後，資料是誰的？](https://tedmax100.github.io/rust-practice/diagrams/?part=move)

### 參考不能活得比資料久

第三條規則還有一個結果：大括號結束後，裡面的資料已經釋放，外面就不能再用指向它的參考。要把資料帶出去，就整個搬走：

[互動圖：參考不能活得比資料久](https://tedmax100.github.io/rust-practice/scope/?part=escaping)

### 借用：不拿走所有權

```rust
fn char_count(text: &str) -> usize {
    text.chars().count()
}

fn main() {
    let owned = String::from("你好，Rust");
    println!("{}", char_count(&owned));
    println!("{}", char_count("字串常值"));
    println!("{owned}");
}
```

`char_count(&owned)` 只是借用，呼叫完 `owned` 依然可用。

### 可變借用：要改資料，就不能有別人在看

`&T` 只能讀，`&mut T` 可以改。同一時間，一份資料只能是下面其中一種情況：

- 有任意多個 `&T`
- 只有一個 `&mut T`

```rust
fn add_tag(tags: &mut Vec<String>, tag: &str) {
    if !tags.iter().any(|existing| existing == tag) {
        tags.push(tag.to_string());
    }
}

fn main() {
    let mut tags = vec![String::from("rust")];
    add_tag(&mut tags, "web");
    add_tag(&mut tags, "rust");
    println!("{tags:?}");
}
```

違反規則就無法編譯：

```rust
// 反例：first 之後還要用，中間卻修改了 tags
fn main() {
    let mut tags = vec![String::from("rust")];
    let first = &tags[0];
    tags.push(String::from("web"));
    println!("{first}");
}
```

```console
error[E0502]: cannot borrow `tags` as mutable because it is also borrowed as immutable
4 |     let first = &tags[0];
  |                  ---- immutable borrow occurs here
5 |     tags.push(String::from("web"));
  |     ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^ mutable borrow occurs here
6 |     println!("{first}");
  |                ----- immutable borrow later used here
```

這條規則擋下的是真的 bug：`push` 空間不夠時會把整個 `Vec` 搬到別處，`first` 就會指向已經釋放的記憶體。

Positive
: 借用到最後一次使用就結束，不必等到大括號結尾。把 `println!` 移到 `push` 前面，這段程式就能編譯。

### 六張圖看懂 `&mut`

`&mut` 的重點不是「可以改」，而是「**這段時間只有我能碰**」。

![六張圖：&mut 是獨佔、讀和寫不能重疊、先讀再寫、用完就歸還、切成不重疊的兩塊、只借要改的欄位](img/mut-borrow.png)

調換下面的程式順序，看每個借用活多久，以及編譯器為什麼拒絕。完整內容在 [&mut 互動圖解](https://tedmax100.github.io/rust-practice/mut-borrow/)。

[互動圖：調換順序，讓它編譯得過](https://tedmax100.github.io/rust-practice/mut-borrow/?part=overlap)

被編譯器擋下來時，依序問三個問題：

1. 讀和寫能不能分開？先算出判斷，再修改。
2. 借用能不能早點結束？把最後一次使用往前移。
3. 能不能只借一小塊？下面就是兩種做法。

### 同時改兩個地方

兩個 `&mut` 只要借的範圍不重疊，就能同時存在。你要做的是讓編譯器看得出來：

```rust
struct Stats {
    rx: u64,
    tx: u64,
}

/// 只要求真正會改的欄位，不要求整個 `Stats`。
fn add_bytes(counter: &mut u64, packet: &[u8]) {
    *counter += packet.len() as u64;
}

fn main() {
    // slice：從索引 2 切開，左右兩塊保證不重疊。
    let mut data = [1, 2, 3, 4];
    let (left, right) = data.split_at_mut(2);
    left[0] = 10;
    right[0] = 30;
    println!("{data:?}");

    // struct：rx 借出去修改時，tx 還能讀。
    let mut stats = Stats { rx: 0, tx: 7 };
    let tx = &stats.tx;
    add_bytes(&mut stats.rx, b"ping");
    println!("rx = {}, tx = {tx}", stats.rx);
}
```

[互動圖：切開 slice，同時改兩塊](https://tedmax100.github.io/rust-practice/mut-borrow/?part=split)

- 直接寫 `&mut data[0]` 和 `&mut data[2]` 會得到 E0499。編譯器不會比較索引的值，只知道 `data` 被借了兩次。
- 如果 `add_bytes` 的參數是 `&mut Stats`，就會借走整個 `stats`，`tx` 便不能再用。編譯器只看函式簽名，不看裡面改了什麼。

Negative
: 很多文章教你用大括號提早結束借用，其實通常不需要。例外是有 `Drop` 的型別，例如 `MutexGuard` 和 `Drain`：它們離開作用域時還要收尾，借用會活到大括號結尾。

### 風格指南：函式參數要用最通用的借用型別

| 不要 | 改用 |
|------|------|
| `&String` | `&str` |
| `&Vec<T>` | `&[T]` |
| `&Box<T>` | `&T` |
| `&Option<T>` | `Option<&T>` |

```rust
// 反例：只能接受 String，無法傳入字串常值
fn char_count(text: &String) -> usize {
    text.chars().count()
}

fn main() {
    println!("{}", char_count(&String::from("abc")));
}
```

Negative
: clippy 的 `ptr_arg` 會直接警告這種寫法，所以不用硬背，讓工具提醒你。

### 風格指南：不要用 clone() 逃避借用

優先使用唯一所有權與借用，`Rc` / `Arc` 只有在替代方案過於複雜時才使用。`.clone()` 應該只在你真的需要一份深拷貝時使用。

```rust
fn longest<'a>(first: &'a str, second: &'a str) -> &'a str {
    if first.len() >= second.len() {
        first
    } else {
        second
    }
}

fn main() {
    let first = String::from("borrow");
    let second = String::from("checker");
    let result = longest(&first, &second);
    println!("較長的是 {result}");
}
```

這裡完全不需要 `clone()`，直接回傳參考就好。簽名裡的 `'a` 是**生命週期標註**，下一章就會說明。

## 生命週期：參考借自誰
Duration: 10

### 大部分時候不用寫

上一章說過，參考不能活得比資料久。要檢查這件事，編譯器得先知道**參考借自誰**。只有一個參考進來時，答案很明顯，你什麼都不用寫：

```rust
fn first_word(text: &str) -> &str {
    text.split_whitespace().next().unwrap_or_default()
}

fn main() {
    let line = String::from("cargo run --release");
    println!("{}", first_word(&line));
}
```

### 兩個參考進來，就要說清楚

```rust
// 反例：編譯器不知道回傳的借自 first 還是 second
fn longest(first: &str, second: &str) -> &str {
    if first.len() >= second.len() {
        first
    } else {
        second
    }
}

fn main() {
    println!("{}", longest("borrow", "checker"));
}
```

```console
error[E0106]: missing lifetime specifier
  = help: this function's return type contains a borrowed value, but the signature does not say
          whether it is borrowed from `first` or `second`
help: consider introducing a named lifetime parameter
2 | fn longest<'a>(first: &'a str, second: &'a str) -> &'a str {
```

錯誤訊息直接給了答案。這個 `'a` 分成三個部分：

| 部分 | 意思 |
|------|------|
| `longest<'a>` | 宣告一個名字，叫做 `'a` |
| `first: &'a str, second: &'a str` | 這兩個參數都可能被借出去 |
| `-> &'a str` | 回傳的參考，借自標了 `'a` 的參數 |

`'a` 只是說明，**不會讓任何資料活久一點**。換不同的簽名，看回傳的參考能用到哪一行：

[互動圖：編譯器只看簽名，不看函式裡面](https://tedmax100.github.io/rust-practice/lifetimes/?part=signature)

### 只標真的會回傳的參數

`prefix` 只是拿來比對，不會被回傳，就不要標。這樣呼叫的人可以早點丟掉它：

```rust
/// 回傳的是 `text` 的一部分，和 `prefix` 無關。
fn strip<'a>(text: &'a str, prefix: &str) -> &'a str {
    text.strip_prefix(prefix).unwrap_or(text)
}

fn main() {
    let line = String::from("port=8080");
    let value = {
        let prefix = String::from("port=");
        strip(&line, &prefix)
    };
    println!("{value}");
}
```

按「編輯」替 `prefix` 也標上 `'a` 再執行，看看會發生什麼。

### 要自己寫嗎？

[互動圖：六題小測驗：這個要自己寫 'a 嗎](https://tedmax100.github.io/rust-practice/lifetimes/?part=quiz)

### struct 裡放參考

struct 裡只要有參考，就一定要標。下面的 `Setting` 沒有複製任何文字，兩個欄位都指向原本的那一行：

```rust
/// 從一行設定切出來的兩段，內容仍然屬於原本的字串。
#[derive(Debug, PartialEq)]
struct Setting<'a> {
    key: &'a str,
    value: &'a str,
}

fn parse(line: &str) -> Option<Setting<'_>> {
    let (key, value) = line.split_once('=')?;
    Some(Setting {
        key: key.trim(),
        value: value.trim(),
    })
}

fn main() {
    let line = String::from("port = 8080");
    println!("{:?}", parse(&line));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_at_the_first_equal_sign() {
        let expected = Setting {
            key: "name",
            value: "a=b",
        };
        assert_eq!(parse("name = a=b"), Some(expected), "只切第一個等號");
        assert_eq!(parse("沒有等號"), None, "沒有等號就不是設定");
    }
}
```

`Setting<'_>` 的意思是「這裡面有借來的東西，借自誰由編譯器判斷」。代價是 `Setting` 還在用的時候，原本的文字不能改也不能丟：

[互動圖：struct 裡放參考，還是放 String](https://tedmax100.github.io/rust-practice/lifetimes/?part=holder)

Positive
: 剛開始學的時候，struct 的欄位先用 String 就好。等到真的需要省下複製的成本，再改成參考。

### `'static`：整個程式執行期間都在

`"寫死在程式裡的文字"` 的型別是 `&'static str`，因為它一直都在。看到編譯器建議加 `'static` 時先停一下：它常常只是猜測，真正的問題多半是**你想回傳函式裡新建的資料**。這時應該直接回傳 `String`。

## 字串與 UTF-8
Duration: 6

### String 與 &str

| 型別 | 擁有資料 | 使用時機 |
|------|----------|----------|
| `String` | 是，可以變長 | 存進 struct、需要修改 |
| `&str` | 否，借用一段文字 | 函式參數、只讀 |

### 長度是 bytes，不是字數

Rust 的字串是 UTF-8，一個中文字通常佔 3 bytes：

```rust
fn preview(text: &str, count: usize) -> String {
    text.chars().take(count).collect()
}

fn main() {
    let mut title = String::from("Rust 入門");
    title.push_str("教學");
    println!("{} bytes，{} 個字元", title.len(), title.chars().count());
    println!("{}", preview(&title, 7));
    println!("{:?}", title.get(0..6));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preview_never_splits_a_character() {
        let title = "Rust 入門教學";
        assert_eq!((title.len(), title.chars().count()), (17, 9), "長度不符");
        assert_eq!(preview(title, 7), "Rust 入門", "應該取前 7 個字元");
        assert_eq!(title.get(0..6), None, "第 6 個 byte 在「入」的中間");
    }
}
```

### 三種取部分字串的寫法

| 寫法 | 結果 |
|------|------|
| `title[0]` | 無法編譯，因為一個 byte 不一定是一個字 |
| `&title[0..6]` | 可以編譯，但切在字的中間會 panic |
| `title.get(0..6)` | 切在字的中間回傳 `None` |

範圍來自使用者輸入時，用 `get` 或 `chars()`，不要直接切片。

[互動圖：字串是一串 byte，不是一串字](https://tedmax100.github.io/rust-practice/diagrams/?part=utf8)

Negative
: 一個 char 也不一定等於畫面上的一個字。像 👨‍👩‍👧 這個表情符號看起來是一個，實際由 5 個 char 組成。要精確處理，可以用 unicode-segmentation 套件。

## struct、enum 與 newtype
Duration: 17

### 用 enum 取代意義不明的 bool

```rust
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Visibility {
    Public,
    Private,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct Post {
    title: String,
    visibility: Visibility,
}

impl Post {
    fn new(title: &str, visibility: Visibility) -> Self {
        Self {
            title: title.to_string(),
            visibility,
        }
    }

    fn title(&self) -> &str {
        &self.title
    }

    fn is_public(&self) -> bool {
        self.visibility == Visibility::Public
    }
}

fn main() {
    let posts = [
        Post::new("Hello Rust", Visibility::Public),
        Post::new("草稿", Visibility::Private),
    ];
    for post in &posts {
        println!("{} 是否公開：{}", post.title(), post.is_public());
    }
}
```

對照反例：`Post::new("Hello Rust", true)` 讀的人不知道 `true` 是什麼意思。風格指南建議用 enum；若真的保留 `bool`，至少加上行內註解，例如 `Post::new("Hello", /* public= */ true)`。

### 風格指南重點

- **用 `#[derive()]`**：能 derive 的 trait 就不要手寫。
- **優先具名欄位**：避免用 tuple 或一般的 tuple struct，唯一例外是單一欄位的 newtype。
- **建構函式**用 `new()`；有多種建構方式時用 `new_with_foo()` 或 `from_foo()`；可能失敗則用 `try_new()` 回傳 `Result`。
- **getter**：`foo()` 回傳參考（`Copy` 型別回傳值）、`foo_mut()`、`set_foo()`，不要加 `get_` 前綴。

### 從舊的值建立新的：`..`

只想改幾個欄位時，其他的用 `..base` 帶過來：

```rust
struct Server {
    host: String,
    port: u16,
    timeout_secs: u32,
}

fn describe(server: &Server) -> String {
    format!(
        "{}:{}，逾時 {} 秒",
        server.host, server.port, server.timeout_secs
    )
}

fn main() {
    let base = Server {
        host: String::from("localhost"),
        port: 80,
        timeout_secs: 30,
    };
    let backup = Server {
        host: String::from("backup.local"),
        ..base
    };
    println!("{}", describe(&base));
    println!("{}", describe(&backup));
}
```

要注意 `..base` 會**搬走**沒有另外指定的欄位。上面指定了 `host`，剩下的都是數字，直接複製就好，所以 `base` 還能用。如果沒有指定，`host` 就被搬走了：

```rust
// 反例：host 沒有另外指定，所以被搬走了
#[derive(Debug)]
struct Server {
    host: String,
    port: u16,
}

fn main() {
    let base = Server {
        host: String::from("localhost"),
        port: 80,
    };
    let secure = Server { port: 443, ..base };
    println!("{secure:?}");
    println!("{}", base.host);
}
```

```console
error[E0382]: borrow of moved value: `base.host`
13 |     let secure = Server { port: 443, ..base };
   |                  ---------------------------- value moved here
15 |     println!("{}", base.host);
   |                    ^^^^^^^^^ value borrowed here after move
```

有實作 `Default` 的型別，常寫成 `..Default::default()`，只列出和預設不同的欄位。

### 方法的三種 self

```rust
#[derive(Debug, Clone, PartialEq, Eq, Default)]
struct Request {
    url: String,
    retries: u32,
    timeout_seconds: u64,
}

impl Request {
    fn new(url: &str) -> Self {
        Self {
            url: url.to_string(),
            timeout_seconds: 30,
            ..Self::default()
        }
    }

    fn can_retry(&self) -> bool {
        self.retries < 3
    }

    fn record_retry(&mut self) {
        self.retries += 1;
    }

    fn into_url(self) -> String {
        self.url
    }
}

fn main() {
    let mut request = Request::new("https://example.com");
    while request.can_retry() {
        request.record_retry();
    }
    println!("{request:?}");
    println!("{}", request.into_url());
}
```

| 接收者 | 意思 | 呼叫之後 |
|--------|------|----------|
| `&self` | 只讀 | 還能用 |
| `&mut self` | 會修改 | 還能用，變數要宣告 `mut` |
| `self` | 拿走整個值 | 不能再用，名稱慣例是 `into_` 開頭 |

沒有 `self` 的 `new` 稱為關聯函式，用 `Request::new(...)` 呼叫。`..Self::default()` 表示其餘欄位沿用預設值。

### newtype：避免混用相同的底層型別

```rust
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct UserId(u64);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct OrderId(u64);

fn describe_order(user: UserId, order: OrderId) -> String {
    format!("使用者 {} 的訂單 {}", user.0, order.0)
}

fn main() {
    let message = describe_order(UserId(7), OrderId(1001));
    println!("{message}");
}
```

如果兩個參數都是 `u64`，編譯器就無法阻止你把順序傳反；用 newtype 而不是 `type` 別名，錯誤會在編譯期就被抓到。

## 模式匹配
Duration: 8

### enum 可以帶資料，match 負責拆開

```rust
#[derive(Debug, Clone, PartialEq, Eq)]
enum Event {
    Login { user: String },
    Upload { bytes: u64 },
    Logout,
}

fn describe(event: &Event) -> String {
    match event {
        Event::Login { user } => format!("{user} 登入"),
        Event::Upload { bytes: 0 } => String::from("上傳了空檔案"),
        Event::Upload { bytes } if *bytes >= 1_000_000 => String::from("上傳了大檔案"),
        Event::Upload { bytes } => format!("上傳 {bytes} bytes"),
        Event::Logout => String::from("登出"),
    }
}

fn main() {
    let events = [
        Event::Login {
            user: String::from("alice"),
        },
        Event::Upload { bytes: 0 },
        Event::Upload { bytes: 2_000_000 },
        Event::Upload { bytes: 512 },
        Event::Logout,
    ];
    for event in &events {
        println!("{}", describe(event));
    }
}
```

`match` 由上往下比對，第一個符合的就執行。`if *bytes >= 1_000_000` 是附加條件，稱為 match guard。

### 漏掉一種，編譯器會告訴你

```rust
// 反例：少了 Event::Logout
enum Event {
    Login { user: String },
    Upload { bytes: u64 },
    Logout,
}

fn describe(event: &Event) -> String {
    match event {
        Event::Login { user } => format!("{user} 登入"),
        Event::Upload { bytes } => format!("上傳 {bytes} bytes"),
    }
}

fn main() {
    println!("{}", describe(&Event::Logout));
}
```

```console
error[E0004]: non-exhaustive patterns: `&Event::Logout` not covered
```

Negative
: 不要急著加上 `_ =>` 讓它通過。日後 enum 多了一種情況，`_` 會默默吃掉它，編譯器就不會再提醒你有哪些地方要改。

### 不一定要用 match

| 你在乎的是 | 用 |
|------------|----|
| 每一種情況都要處理 | `match` |
| 只有一種情況要做事 | `if let` |
| 不符合就提早離開 | `let ... else`（下一章有範例） |
| 只想知道符不符合 | `matches!` |

```rust
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Status {
    Active,
    Suspended { days: u32 },
    Closed,
}

fn can_login(status: Status) -> bool {
    matches!(status, Status::Active | Status::Suspended { days: 0 })
}

fn main() {
    for status in [
        Status::Active,
        Status::Suspended { days: 7 },
        Status::Closed,
    ] {
        println!("{status:?} 可以登入：{}", can_login(status));
        if let Status::Suspended { days } = status {
            println!("還要停權 {days} 天");
        }
    }
}
```

## 錯誤處理：Option 與 Result
Duration: 13

### 何時用哪一個？

| 情況 | 使用 |
|------|------|
| 簡單、明顯的「沒有值」 | `Option` |
| 呼叫端需要分辨的可恢復錯誤（I/O、網路、解析） | `Result` |
| 程式 bug、違反不變條件 | `panic!` |

### 範例

```rust
use std::num::ParseIntError;

fn parse_port(text: &str) -> Result<u16, ParseIntError> {
    text.trim().parse()
}

fn first_even(numbers: &[i32]) -> Option<i32> {
    numbers.iter().copied().find(|number| number % 2 == 0)
}

fn describe(numbers: &[i32]) -> String {
    let Some(value) = first_even(numbers) else {
        return String::from("沒有偶數");
    };
    format!("第一個偶數是 {value}")
}

fn main() {
    match parse_port("8080") {
        Ok(port) => println!("port = {port}"),
        Err(error) => println!("無效的 port：{error}"),
    }
    println!("{}", describe(&[1, 3, 4]));
    let fallback: u16 = "443".parse().expect("內建常數必定是合法的 port");
    println!("{fallback}");
}
```

### `?`：有錯就先離開

一個函式裡有好幾步都可能失敗時，每一步都寫 `match` 會很長。在後面加上 `?`，成功就取出裡面的值繼續，失敗就直接回傳：

```rust
fn open_port(line: &str) -> Result<u16, &'static str> {
    let text = line.strip_prefix("port=").ok_or("缺少 port=")?;
    let port: u16 = text.parse().map_err(|_| "不是 0 到 65535 的整數")?;
    if port < 1024 {
        return Err("1024 以下需要管理員權限");
    }
    Ok(port)
}

fn main() {
    for line in ["port=8080", "port=http", "8080", "port=80"] {
        println!("{line} -> {:?}", open_port(line));
    }
}
```

- `ok_or` 把 `Option` 變成 `Result`：沒有值的時候，附上一個錯誤。
- `map_err` 換掉錯誤的內容，讓它符合函式的回傳型別。
- `?` 只能用在回傳 `Result` 或 `Option` 的函式裡。

換不同的輸入，看程式走到哪一行就離開：

[互動圖：? 從哪裡離開](https://tedmax100.github.io/rust-practice/diagrams/?part=question)

### 風格指南重點

- 優先使用 `match`、`if let`、`let ... else`，而不是「先檢查再 `unwrap()`」。
- 用 `expect("原因")` 取代 `unwrap()`，讓 panic 訊息說明為什麼這裡不可能失敗。Cargo.toml 已開啟 `clippy::unwrap_used`。
- `assert!` 要附上說明預期的訊息。
- 絕對不要在 first-party 程式碼用 `catch_unwind` 當作正常錯誤處理。

## 集合：Vec 與 HashMap
Duration: 12

### 讀取：索引還是 get

| 寫法 | 不存在時 | 使用時機 |
|------|----------|----------|
| `items[index]`、`map[key]` | panic | 確定一定存在 |
| `items.get(index)`、`map.get(key)` | 回傳 `None` | 索引或 key 來自外部 |

### 修改裡面的元素：get_mut

`get` 借來看，`get_mut` 借來改。兩者在找不到時都回傳 `None`，不會 panic：

```rust
/// 替某個人加分。沒有這個人就回傳 `false`。
fn add_points(scores: &mut [u32], index: usize, points: u32) -> bool {
    let Some(score) = scores.get_mut(index) else {
        return false;
    };
    *score += points;
    true
}

fn main() {
    let mut scores = vec![70, 85];
    println!("{}", add_points(&mut scores, 1, 5));
    println!("{}", add_points(&mut scores, 9, 5));
    println!("{scores:?}");
}
```

`score` 的型別是 `&mut u32`，所以修改時要寫 `*score`。`HashMap` 也有 `get_mut(&key)`，用法相同。

### entry：沒有就新增，有就更新

```rust
use std::collections::HashMap;

fn count_words(text: &str) -> HashMap<&str, usize> {
    let mut counts = HashMap::new();
    for word in text.split_whitespace() {
        *counts.entry(word).or_insert(0) += 1;
    }
    counts
}

fn group_by_length<'a>(words: &[&'a str]) -> HashMap<usize, Vec<&'a str>> {
    let mut groups: HashMap<usize, Vec<&str>> = HashMap::new();
    for word in words {
        groups.entry(word.len()).or_default().push(word);
    }
    groups
}

fn main() {
    let counts = count_words("go rust go zig go");
    println!("{:?} {:?}", counts.get("go"), counts.get("java"));
    let groups = group_by_length(&["go", "rust", "c", "java"]);
    println!("{:?}", groups.get(&4));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counts_and_groups() {
        let counts = count_words("go rust go");
        assert_eq!(counts.get("go"), Some(&2), "go 出現兩次");
        assert_eq!(counts.get("java"), None, "沒出現的字不該有紀錄");
        let groups = group_by_length(&["go", "rust", "java"]);
        assert_eq!(groups.get(&4), Some(&vec!["rust", "java"]), "依長度分組");
    }
}
```

`entry` 只查一次 key，不必先 `contains_key` 再 `insert`。

Negative
: HashMap 的走訪順序不固定，每次執行都可能不同。需要固定順序時改用 BTreeMap，它會依 key 排序。

### 不能一邊走訪，一邊增刪

```rust
// 反例：for 正在借用 jobs，迴圈裡卻要刪除元素
fn main() {
    let mut jobs = vec![3, 0, 5];
    for (index, job) in jobs.iter().enumerate() {
        if *job == 0 {
            jobs.remove(index);
        }
    }
    println!("{jobs:?}");
}
```

```console
error[E0502]: cannot borrow `jobs` as mutable because it is also borrowed as immutable
  = help: consider using an index-based loop instead, or collecting modifications into a separate collection
```

下圖是同樣的問題：一邊走訪，一邊 `push`。

[互動圖：先讀完，再動手改](https://tedmax100.github.io/rust-practice/mut-borrow/?part=phase)

在許多語言裡，這種寫法會跳過元素或在執行時才出錯。Rust 用 `retain` 表達「留下符合條件的」：

```rust
fn main() {
    let mut jobs = vec![3, 0, 5];
    jobs.retain(|job| *job != 0);
    println!("{jobs:?}");
}
```

## trait 與迭代器
Duration: 20

### 實作標準 trait，而不是自創方法

如果方法的意義符合標準 trait，就實作該 trait：轉字串用 `FromStr`，顯示用 `Display`。

```rust
use std::fmt;
use std::num::ParseIntError;
use std::str::FromStr;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Celsius(i32);

impl fmt::Display for Celsius {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{}°C", self.0)
    }
}

impl FromStr for Celsius {
    type Err = ParseIntError;

    fn from_str(text: &str) -> Result<Self, Self::Err> {
        let degrees = text.trim_end_matches("°C").trim().parse()?;
        Ok(Self(degrees))
    }
}

fn main() {
    match "25°C".parse::<Celsius>() {
        Ok(temperature) => println!("解析成功：{temperature}"),
        Err(error) => println!("解析失敗：{error}"),
    }
}
```

這裡用 `use std::fmt;` 後寫 `fmt::Display`：風格指南建議「一個 `use` 只匯入一個模組」、不使用 `use x::*`，且對 top-level 函式透過模組呼叫。

### 型別之間的轉換：From 與 Into

實作 `From`，就同時得到反方向的 `.into()`：

```rust
struct Celsius(f64);
struct Fahrenheit(f64);

impl From<Celsius> for Fahrenheit {
    fn from(value: Celsius) -> Self {
        Self(value.0 * 9.0 / 5.0 + 32.0)
    }
}

fn main() {
    let body = Fahrenheit::from(Celsius(37.0));
    let boiling: Fahrenheit = Celsius(100.0).into();
    println!("{:.1} {:.1}", body.0, boiling.0);
}
```

`From` 只用在**不會失敗**的轉換。可能失敗時實作 `TryFrom`，會回傳 `Result`。

`?` 也會用到 `From`：錯誤型別不同時，它會自動幫你轉換。所以一個函式裡可以混用好幾種錯誤：

```rust
use std::num::ParseIntError;

#[derive(Debug)]
enum OrderError {
    Empty,
    BadNumber(ParseIntError),
}

impl From<ParseIntError> for OrderError {
    fn from(error: ParseIntError) -> Self {
        Self::BadNumber(error)
    }
}

fn total(text: &str) -> Result<u32, OrderError> {
    if text.is_empty() {
        return Err(OrderError::Empty);
    }
    let mut sum = 0;
    for part in text.split('+') {
        sum += part.trim().parse::<u32>()?;
    }
    Ok(sum)
}

fn main() {
    for text in ["80 + 120", "", "80 + 一百"] {
        match total(text) {
            Ok(sum) => println!("{sum}"),
            Err(OrderError::Empty) => println!("沒有內容"),
            Err(OrderError::BadNumber(error)) => println!("數字有問題：{error}"),
        }
    }
}
```

`parse` 的錯誤是 `ParseIntError`，函式要回傳的是 `OrderError`，中間的轉換由 `?` 呼叫你寫的 `From` 完成。

### 預設方法：共同的行為只寫一次

```rust
trait Notifier {
    fn send(&self, message: &str) -> String;

    fn send_urgent(&self, message: &str) -> String {
        self.send(&format!("【緊急】{message}"))
    }
}

struct Email;
struct Sms;

impl Notifier for Email {
    fn send(&self, message: &str) -> String {
        format!("寄信：{message}")
    }
}

impl Notifier for Sms {
    fn send(&self, message: &str) -> String {
        format!("簡訊：{message}")
    }

    fn send_urgent(&self, message: &str) -> String {
        self.send(&format!("[急] {message}"))
    }
}

fn main() {
    println!("{}", Email.send_urgent("主機離線"));
    println!("{}", Sms.send_urgent("主機離線"));
}
```

`Email` 只實作 `send` 就能用 `send_urgent`；`Sms` 想縮短文字，就自己覆寫。

### 迭代器

```rust
fn even_squares(numbers: &[i32]) -> impl Iterator<Item = i32> + '_ {
    numbers
        .iter()
        .filter(|number| *number % 2 == 0)
        .map(|number| number * number)
}

fn main() {
    let numbers = [1, 2, 3, 4, 5, 6];
    let squares: Vec<i32> = even_squares(&numbers).collect();
    println!("{squares:?}");
}
```

風格指南對迭代器的建議：

- **library 程式碼**盡量回傳迭代器（`impl Iterator`）而不是 `Vec`；應用程式碼為了簡單可以直接回傳 `Vec`。
- 避免過長的鏈式呼叫，尤其不要把長鏈放在 `for` 的標頭；先指派給變數。
- 沒有充分理由不要用 `for_each`，用 `for` 迴圈。

### 三種走訪方式

| `for` 的寫法 | 等同於 | 拿到的元素 | 原本的集合 |
|--------------|--------|------------|------------|
| `for x in &items` | `items.iter()` | `&T` | 還能用 |
| `for x in &mut items` | `items.iter_mut()` | `&mut T` | 還能用，內容可能變了 |
| `for x in items` | `items.into_iter()` | `T` | 被拿走，不能再用 |

```rust
fn main() {
    let mut prices = vec![100, 250, 80];
    for price in &mut prices {
        *price += 10;
    }
    let total: i32 = prices.iter().sum();
    let labels: Vec<String> = prices
        .into_iter()
        .map(|price| format!("{price} 元"))
        .collect();
    println!("{labels:?}，共 {total} 元");
}
```

### 迭代器是惰性的

`map`、`filter` 只是描述要做什麼，遇到 `collect`、`sum` 或 `for` 才會真的執行：

```rust
// 反例：什麼都不會印出來
fn main() {
    let names = ["alice", "bob"];
    names.iter().map(|name| println!("{name}"));
}
```

```console
warning: unused `Map` that must be used
  = note: iterators are lazy and do nothing unless consumed
```

執行時也不是「全部過濾完，再全部計算」，而是一次走完一個元素。所以 `take(2)` 拿滿兩個之後，後面的元素連看都不會看：

[互動圖：迭代器一次只走一個元素](https://tedmax100.github.io/rust-practice/diagrams/?part=iter)

### collect 也能收集 Result

逐一解析時，只要有一個失敗就整批失敗，不用自己寫迴圈：

```rust
use std::num::ParseIntError;

fn parse_ports(text: &str) -> Result<Vec<u16>, ParseIntError> {
    text.split(',').map(|part| part.trim().parse()).collect()
}

fn main() {
    println!("{:?}", parse_ports("80, 443"));
    println!("{:?}", parse_ports("80, http"));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_bad_port_fails_the_whole_list() {
        assert_eq!(parse_ports("80, 443"), Ok(vec![80, 443]), "都合法");
        assert!(parse_ports("80, http").is_err(), "http 不是數字");
    }
}
```

### trait 的使用時機

只有三種情況才定義 trait：為了泛型、為了接受或回傳 `impl` / `dyn Trait`，或是 extension trait（名稱以 `Ext` 結尾）。**不要只為了組織程式碼而定義 trait**，那是 inherent `impl` 的工作。

## 閉包：Fn、FnMut 與 FnOnce
Duration: 10

### 閉包是能記住周圍變數的函式

前面的 `|job| *job != 0` 就是閉包。它和一般函式的差別是可以**直接使用外面的變數**。

閉包怎麼使用那些變數，決定了它能被呼叫幾次：

| 閉包對外面的變數 | 實作的 trait | 可以呼叫 |
|------------------|--------------|----------|
| 只讀 | `Fn`、`FnMut`、`FnOnce` | 很多次 |
| 會修改 | `FnMut`、`FnOnce` | 很多次，但要宣告成 `mut` |
| 會把它用掉 | 只有 `FnOnce` | 一次 |

你不需要自己標註，編譯器會看閉包的內容決定。

### 寫函式時，該要求哪一個

```rust
fn matching<'a>(lines: &[&'a str], rule: impl Fn(&str) -> bool) -> Vec<&'a str> {
    lines.iter().copied().filter(|line| rule(line)).collect()
}

fn visit_all(lines: &[&str], mut visit: impl FnMut(&str)) {
    for line in lines {
        visit(line);
    }
}

fn finish(task: impl FnOnce() -> String) -> String {
    task()
}

fn main() {
    let lines = ["GET /", "POST /login", "GET /health"];

    let prefix = String::from("GET");
    println!("{:?}", matching(&lines, |line| line.starts_with(&prefix)));

    let mut total = 0;
    visit_all(&lines, |line| total += line.len());
    println!("共 {total} bytes");

    let report = String::from("處理完成");
    println!("{}", finish(|| report));
}
```

從最寬鬆的開始選，呼叫你的人限制最少：

1. 只呼叫一次，用 `FnOnce`。
2. 會呼叫很多次，用 `FnMut`。
3. 會同時從多個地方呼叫，或不允許它改變狀態，才用 `Fn`。

把三種閉包分別傳給三種要求，看哪些組合行得通：

[互動圖：閉包配哪個 trait](https://tedmax100.github.io/rust-practice/diagrams/?part=closure)

### move 不等於只能呼叫一次

`move` 決定變數**怎麼進到**閉包裡：把所有權搬進去。能呼叫幾次，要看閉包**怎麼使用**它。

```rust
use std::thread;

fn main() {
    let name = String::from("worker");
    let greet = move || println!("我是 {name}");
    greet();
    greet();

    let jobs = [1, 2, 3];
    let handle = thread::spawn(move || jobs.iter().sum::<i32>());
    match handle.join() {
        Ok(total) => println!("總和 {total}"),
        Err(_) => println!("執行緒 panic 了"),
    }
}
```

`greet` 有 `move`，但只是讀取 `name`，所以可以一直呼叫。`thread::spawn` 需要 `move`，是因為新的執行緒可能比 `main` 裡的變數活得更久。

真的把變數用掉，才只能呼叫一次：

```rust
// 反例：drop 用掉了 report，第二次呼叫已經沒有東西可用
fn main() {
    let report = String::from("月報");
    let send = move || drop(report);
    send();
    send();
}
```

```console
error[E0382]: use of moved value: `send`
note: closure cannot be invoked more than once because it moves the variable `report` out of its environment
note: this value implements `FnOnce`, which causes it to be moved when called
```

## 智慧指標：Box、Rc、RefCell 與 Arc
Duration: 14

### 先問三個問題

前面的值都只有一個擁有者，這樣就夠應付大部分程式。不夠用的時候，先回答三個問題：

| 幾個擁有者 | 要修改嗎 | 跨執行緒嗎 | 用這個 |
|------------|----------|------------|--------|
| 一個 | 都可以 | 都可以 | 直接用 `T` |
| 好幾個 | 只讀 | 不會 | `Rc<T>` |
| 好幾個 | 要 | 不會 | `Rc<RefCell<T>>` |
| 好幾個 | 只讀 | 會 | `Arc<T>` |
| 好幾個 | 要 | 會 | `Arc<Mutex<T>>` |

故意選錯看看，編譯器會說明原因：

[互動圖：選錯智慧指標會怎樣](https://tedmax100.github.io/rust-practice/pointers/?part=choose)

Negative
: 只是要給別的函式看一下，用借用就好，不需要智慧指標。風格指南的建議是：先用單一擁有者與借用，真的表達不了才用 Rc 或 Arc。

### Box：裝得下自己的型別

算式裡還有算式，型別就會包含自己。`Box` 是一個固定大小的指標，讓編譯器算得出整體多大：

```rust
enum Expr {
    Number(i64),
    Add(Box<Expr>, Box<Expr>),
    Multiply(Box<Expr>, Box<Expr>),
}

fn evaluate(expr: &Expr) -> i64 {
    match expr {
        Expr::Number(value) => *value,
        Expr::Add(left, right) => evaluate(left) + evaluate(right),
        Expr::Multiply(left, right) => evaluate(left) * evaluate(right),
    }
}

fn number(value: i64) -> Box<Expr> {
    Box::new(Expr::Number(value))
}

fn main() {
    // 2 * (3 + 4)
    let sum = Expr::Add(number(3), number(4));
    let product = Expr::Multiply(number(2), Box::new(sum));
    println!("{}", evaluate(&product));
}
```

`Box` 仍然只有一個擁有者，最外層釋放時，裡面的也會一起釋放。

[互動圖：Box 讓型別裝得下自己](https://tedmax100.github.io/rust-practice/pointers/?part=box)

### Rc：好幾個擁有者

兩個面板都要用同一份佈景，誰先關掉都不知道，就讓它們共同擁有：

```rust
use std::rc::Rc;

struct Theme {
    color: String,
}

struct Panel {
    title: &'static str,
    theme: Rc<Theme>,
}

impl Panel {
    fn describe(&self) -> String {
        format!("{}：{}", self.title, self.theme.color)
    }
}

fn main() {
    let theme = Rc::new(Theme {
        color: String::from("深藍"),
    });
    let menu = Panel {
        title: "選單",
        theme: Rc::clone(&theme),
    };
    let editor = Panel {
        title: "編輯區",
        theme,
    };
    println!("{}，{}", menu.describe(), editor.describe());

    println!("擁有者：{}", Rc::strong_count(&editor.theme));
    drop(menu);
    println!("擁有者：{}", Rc::strong_count(&editor.theme));
}
```

`Rc::clone(&theme)` 只把計數加 1，不會複製 `Theme`。寫成 `Rc::clone(&x)` 而不是 `x.clone()`，讀的人才不會誤會成深拷貝，clippy 的 `clone_on_ref_ptr` 會檢查這一點。

[互動圖：數一數還有幾個擁有者](https://tedmax100.github.io/rust-practice/pointers/?part=count)

### RefCell：讓共同擁有的資料也能改

`Rc` 只給看，不給改。包一層 `RefCell`，就能在執行時借來修改：

```rust
use std::cell::RefCell;
use std::rc::Rc;

struct Button {
    name: &'static str,
    history: Rc<RefCell<Vec<String>>>,
}

impl Button {
    fn press(&self) {
        let entry = format!("按下{}", self.name);
        self.history.borrow_mut().push(entry);
    }
}

fn main() {
    let history = Rc::new(RefCell::new(Vec::new()));
    let save = Button {
        name: "儲存",
        history: Rc::clone(&history),
    };
    let undo = Button {
        name: "復原",
        history: Rc::clone(&history),
    };
    save.press();
    undo.press();
    println!("{:?}", history.borrow());
}
```

「有人要寫，就不能有別人在用」這條規則沒有消失，只是**改成執行時檢查**，違反時會 panic：

[互動圖：RefCell 執行時才檢查](https://tedmax100.github.io/rust-practice/pointers/?part=refcell)

### 跨執行緒：Arc 與 Mutex

`Rc` 的計數沒有考慮多執行緒，編譯器不准你送過去。換成 `Arc` 負責共同擁有，`Mutex` 負責一次只讓一個執行緒修改：

```rust
use std::sync::{Arc, Mutex};
use std::thread;

fn count_in_parallel(workers: u32) -> u32 {
    let total = Arc::new(Mutex::new(0));
    let handles: Vec<_> = (0..workers)
        .map(|_| {
            let total = Arc::clone(&total);
            thread::spawn(move || {
                for _ in 0..1000 {
                    *total.lock().expect("其他執行緒沒有 panic") += 1;
                }
            })
        })
        .collect();
    for handle in handles {
        handle.join().expect("執行緒沒有 panic");
    }
    let total = total.lock().expect("其他執行緒沒有 panic");
    *total
}

fn main() {
    println!("{}", count_in_parallel(4));
}

#[test]
fn no_update_is_lost() {
    assert_eq!(count_in_parallel(4), 4000);
}
```

資料包在 `Mutex` 裡面，不上鎖就碰不到，所以不會有人忘記上鎖。如果執行緒只是要**借用一下**，做完就結束，用 `std::thread::scope` 更簡單，連 `Arc` 都不需要。

## 重構後編譯不過：四個常見情況
Duration: 8

### 不是你寫錯，是借用的範圍變大了

學到這裡，你會開始整理程式碼，然後遇到一種讓人挫折的情況：邏輯完全沒變，卻編譯不過。下面四種最常見，每一種都可以切換「重構前、出錯、修正後」來比較。

### 抽成方法

`self.score += 5` 只借一個欄位，抽成 `self.add(5)` 就借走整個 `self`：

[互動圖：把一行抽成方法，就借走了整個 struct](https://tedmax100.github.io/rust-practice/refactor/?part=method)

### 包進 RefCell 或鎖

裡面的程式一個字都沒改，欄位卻分不開了：

[互動圖：透過 RefCell 或鎖，欄位就分不開了](https://tedmax100.github.io/rust-practice/refactor/?part=guard)

### 找到就提早回傳

這一種是編譯器目前的限制，你的邏輯其實是對的：

[互動圖：找到就提早回傳，借用反而變長](https://tedmax100.github.io/rust-practice/refactor/?part=cache)

### 拿掉 collect

[互動圖：拿掉 collect，東西只能用一次](https://tedmax100.github.io/rust-practice/refactor/?part=iterator)

### 遇到時照這個順序想

1. 找出錯誤訊息裡**兩個互相衝突的地方**。
2. 能不能先做完一個，再開始另一個？
3. 不行的話，能不能借少一點，只傳需要的欄位？
4. 都不行，才考慮 `clone()`。

## 模組、文件與測試
Duration: 13

### 模組：預設都是私有的

```rust
mod account {
    #[derive(Debug, Default)]
    pub struct Account {
        balance: u64,
    }

    impl Account {
        pub fn deposit(&mut self, amount: u64) {
            self.balance += amount;
        }

        pub fn try_withdraw(&mut self, amount: u64) -> Option<u64> {
            self.balance = self.balance.checked_sub(amount)?;
            Some(self.balance)
        }
    }
}

use account::Account;

fn main() {
    let mut account = Account::default();
    account.deposit(100);
    println!("{:?}", account.try_withdraw(30));
    println!("{:?}", account.try_withdraw(500));
}
```

`Account` 是公開的，但欄位 `balance` 不是，所以外面只能透過方法修改，餘額不可能被改成不合理的值。直接寫 `account.balance = 1_000_000` 會得到這個錯誤：

```console
error[E0616]: field `balance` of struct `Account` is private
```

| 寫法 | 誰看得到 |
|------|----------|
| 不寫 | 同一個模組，以及它的子模組 |
| `pub(super)` | 再加上一層的模組 |
| `pub(crate)` | 整個 crate，但不對外公開 |
| `pub` | 所有人，前提是外層模組也看得到 |

模組裡還可以再放模組。加上 `pub`，看誰能呼叫：

[互動圖：誰看得到這個函式？](https://tedmax100.github.io/rust-practice/scope/?part=visible)

程式變大時，把 `mod account { ... }` 的內容搬到 `src/account.rs`，原處只留 `mod account;`，其他程式碼不用改。

### 完整範例

```rust
//! 簡單的溫度換算工具。

/// 將攝氏溫度換算為華氏溫度。
///
/// 公式為 `celsius * 9 / 5 + 32`，此函式不會 panic。
pub fn celsius_to_fahrenheit(celsius: f64) -> f64 {
    celsius * 9.0 / 5.0 + 32.0
}

fn main() {
    println!("100°C = {}°F", celsius_to_fahrenheit(100.0));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn freezing_point_matches() {
        let fahrenheit = celsius_to_fahrenheit(0.0);
        assert!(
            (fahrenheit - 32.0).abs() < 1e-9,
            "0°C 應該等於 32°F，實際為 {fahrenheit}"
        );
    }
}
```

### 風格指南重點

- **文件**：`///` 用於項目、`//!` 用於模組與 crate，`//` 用於實作備註與 TODO。公開 API 都應該有文件；不要解釋基本語言概念，也不要寫只重述名稱的註解。
- **文件要寫明** panic 與錯誤條件（clippy 的 `missing_panics_doc`、`missing_errors_doc` 會檢查）。
- **模組**：檔名與 leaf 模組以主要型別命名（`Foo` 放在 `foo.rs`）；非 leaf 模組只放 `mod` 宣告與 re-export。
- **`use super::*`** 只在測試模組這類 inline 模組中允許，其他地方禁用 glob import。
- **測試**：使用專案指定的框架；一般專案以內建 `#[test]`。`assert!` 要附說明訊息。

## 風格指南檢查清單
Duration: 5

### 一頁速查

| 主題 | 做法 | 工具檢查 |
|------|------|----------|
| 格式 | 交給 `rustfmt`，`max_width = 100` | `cargo fmt --check` |
| 匯入 | 不用 glob；一個 `use` 一個模組 | `clippy::wildcard_imports` |
| 參數型別 | `&str`、`&[T]`、`Option<&T>` | `clippy::ptr_arg` |
| 所有權 | 借用優先，不亂 `clone()` | `clippy::redundant_clone` |
| bool 參數 | 意義不明時改用 enum | `clippy::fn_params_excessive_bools` |
| 型別 | 不同語意用 newtype；優先具名欄位 | 人工審查 |
| 錯誤 | `Result` / `Option`；`expect("原因")` | `clippy::unwrap_used` |
| trait | 標準 trait 優先；`#[derive]` | 人工審查 |
| 文件 | 公開 API 有文件，註明 panic 與錯誤 | `clippy::missing_*_doc` |
| unsafe | 避免；必要時加 `SAFETY:` 註解 | `unsafe_code = "forbid"` |

### 看到這個錯誤，先想這件事

| 錯誤 | 白話 | 先試試 |
|------|------|--------|
| E0502 | 有人在看，你卻要改 | 先用完舊的借用再修改；刪元素用 `retain` |
| E0499 | 兩個人同時要改 | 用 `split_at_mut` 切開，或只借需要的欄位 |
| E0597 | 參考活得比資料久 | 把資料整個搬出去，或把它宣告在外層 |
| E0106 | 看不出參考借自誰 | 標上 `'a`；如果資料是函式裡新建的，改成回傳 `String` |
| E0277 `cannot be sent` | 這個型別不能跨執行緒 | `Rc` 換成 `Arc`，`RefCell` 換成 `Mutex` |
| E0382 | 東西已經被拿走 | 改成借用 `&`，或確認真的需要兩份才 `clone()` |
| E0004 | `match` 漏了情況 | 補上那一種，不要急著寫 `_` |
| E0603 | 函式或模組沒有公開 | 加上 `pub`，並確認外層模組也公開 |
| E0616 | 欄位是私有的 | 用它提供的方法 |

執行 `rustc --explain E0502` 可以看到完整說明。

### 提交前的一鍵檢查

```console
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
python3 scripts/check_snippets.py codelabs/tutorials/*.md
```

### 延伸閱讀

- [從零寫完一個命令列工具](https://tedmax100.github.io/rust-practice/rust-cli-tool/)：把學到的東西組成一個完整的程式
- [Google Rust Style Guide](https://google.github.io/styleguide/rustguide.html)
- [The Rust Programming Language](https://doc.rust-lang.org/book/)
- [Rust API Guidelines](https://rust-lang.github.io/api-guidelines/)
- [Comprehensive Rust（Google）](https://google.github.io/comprehensive-rust/)
- [Rust 入门到精通（知乎專欄，簡體中文）](https://www.zhihu.com/column/c_2110847314189460371)：每篇只講一個主題，附練習題
- [Rust 語言聖經（簡體中文）](https://github.com/sunface/rust-course)：內容最完整的中文開源教材，適合當參考書查

Positive
: 完成！你已經看過一遍 Rust 的核心觀念，並且知道每一個觀念在業界風格指南裡對應的要求。
