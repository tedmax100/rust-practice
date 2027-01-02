author: Nathan
summary: 從零寫完一個命令列工具：讀參數、讀檔、解析、統計、錯誤處理與測試，每一步都附 Go 對照
id: rust-cli-tool
categories: rust,go,beginner,project
environments: Web
status: Published

# 從零寫完一個命令列工具：logstat

## 要做什麼
Duration: 4

### 成品長這樣

`logstat` 讀一個存取記錄檔，統計每種狀態碼出現幾次、平均花多久：

```console
$ logstat access.log
status   count     average
200          3     12.0 ms
201          1     48.0 ms
404          1      5.0 ms
500          1   1310.0 ms
略過 1 行看不懂的記錄

$ logstat --min-status 400 access.log
status   count     average
404          1      5.0 ms
500          1   1310.0 ms
略過 1 行看不懂的記錄
```

程式不到 200 行，只用標準函式庫，但有真實工具該有的樣子：清楚的錯誤訊息、正確的結束代碼，還有測試。

### 會用到什麼

| 要做的事 | Go | Rust |
|----------|----|------|
| 讀參數 | `os.Args` | `std::env::args()` |
| 開檔、逐行讀 | `os.Open`、`bufio.Scanner` | `File::open`、`BufReader` |
| 錯誤訊息 | `fmt.Fprintln(os.Stderr, …)` | `eprintln!` |
| 結束代碼 | `os.Exit(1)` | 回傳 `ExitCode` |
| 排好順序的表 | map 加上自己排序 | `BTreeMap` |
| 測試整個程式 | `os/exec` | `tests/` 資料夾 |

### 怎麼跟著做

建立專案，然後每一章都自己打一遍：

```console
cargo new logstat
cd logstat
```

把下面幾行存成 `access.log`，放在專案資料夾裡：

```console
2027-01-02T09:00:01 GET /api/users 200 12ms
2027-01-02T09:00:02 GET /api/users/7 404 5ms
2027-01-02T09:00:02 POST /api/orders 201 48ms
2027-01-02T09:00:04 GET /api/users 200 9ms
2027-01-02T09:00:05 GET /api/report 500 1310ms
server restarted
2027-01-02T09:00:09 GET /api/users 200 15ms
```

Positive
: 有「執行」按鈕的範例可以直接在頁面上試，改壞了就按「還原」。其他範例節錄自完成的專案，放在 GitHub 的 examples/logstat。

## 讀參數
Duration: 9

### 參數是一個迭代器

`std::env::args()` 給你一個迭代器，第一個是程式自己的名字，和 Go 的 `os.Args[0]` 一樣，所以要 `skip(1)`。

直接在 `main` 裡處理參數很難測試。比較好的做法是寫一個函式，**收任何能一個一個拿出 `String` 的東西**。正式執行時給它真的參數，測試時給它一個陣列：

```rust
struct Config {
    path: String,
    min_status: u16,
}

impl Config {
    fn parse(mut args: impl Iterator<Item = String>) -> Result<Self, String> {
        let mut path = None;
        let mut min_status = 0;
        while let Some(arg) = args.next() {
            match arg.as_str() {
                "--min-status" => {
                    let value = args.next().ok_or("--min-status 後面要接數字")?;
                    min_status = value.parse().map_err(|_| format!("不是狀態碼：{value}"))?;
                }
                flag if flag.starts_with("--") => return Err(format!("不認識的選項：{flag}")),
                _ if path.is_none() => path = Some(arg),
                _ => return Err(format!("多了一個參數：{arg}")),
            }
        }
        let path = path.ok_or("用法：logstat [--min-status 400] <記錄檔>")?;
        Ok(Self { path, min_status })
    }
}

fn main() {
    // 正式的程式會寫 Config::parse(env::args().skip(1))。
    for line in [
        "access.log",
        "--min-status 400 access.log",
        "--min-status abc",
        "--verbose",
        "",
    ] {
        match Config::parse(line.split_whitespace().map(String::from)) {
            Ok(config) => println!("[{line}] 讀 {}，{} 以上", config.path, config.min_status),
            Err(message) => println!("[{line}] {message}"),
        }
    }
}
```

### 逐行看懂

- `while let Some(arg) = args.next()`：還有參數就繼續。不用 `for`，是因為處理 `--min-status` 時要在迴圈中間**再拿一個**。
- `match arg.as_str()`：`String` 不能直接和 `"--min-status"` 比對，先借成 `&str`。
- `flag if flag.starts_with("--")`：`if` 後面是額外條件，兩個都成立才算符合。
- `.ok_or("…")?`：沒有值就提早離開，並附上說明。`?` 會自動把 `&str` 轉成 `String`，因為標準函式庫實作了 `From<&str> for String`。

### 對照 Go

Go 通常用 `flag` 套件。它遇到錯誤會直接結束程式，測試時要另外建立 `FlagSet`。這裡回傳 `Result`，由呼叫的人決定怎麼辦。

Positive
: 選項變多之後，Rust 社群幾乎都用 clap 套件，它會自動產生說明與錯誤訊息。先自己寫一次，才知道它幫了什麼忙。

### 動手試

按「編輯」，加上 `-h` 和 `--help`，印出用法。提示：`match` 的一個分支可以寫 `"-h" | "--help"`。

## 讀檔與回報錯誤
Duration: 8

### 錯誤要送到 stderr

```rust
use std::fs;
use std::process::ExitCode;

fn first_line(path: &str) -> Result<String, String> {
    let text = fs::read_to_string(path).map_err(|error| format!("打不開 {path}：{error}"))?;
    Ok(text.lines().next().unwrap_or_default().to_string())
}

fn main() -> ExitCode {
    match first_line("nope.log") {
        Ok(line) => {
            println!("{line}");
            ExitCode::SUCCESS
        }
        Err(message) => {
            eprintln!("{message}");
            ExitCode::FAILURE
        }
    }
}
```

三個重點：

1. **`eprintln!` 印到 stderr**，`println!` 印到 stdout。使用者把結果存成檔案時，錯誤訊息才不會混進去。
2. **結束代碼**告訴其他程式成功或失敗，`&&`、CI 和 `make` 都靠它判斷。
3. **錯誤訊息要帶檔名**。系統只會說 `No such file or directory`，不會說是哪一個檔案。

用完成的工具試試看，`out.txt` 是空的，錯誤仍然看得到：

```console
$ logstat nope.log > out.txt
logstat：打不開 nope.log：No such file or directory (os error 2)
$ echo $?
1
```

### 完整的 main

`main` 只做兩件事：呼叫 `run`，再決定印到哪裡。所有可能失敗的步驟都在 `run` 裡，用 `?` 串起來：

```rust
// excerpt: examples/logstat/src/main.rs
fn run() -> Result<Summary, String> {
    let config = Config::parse(env::args().skip(1))?;
    let file =
        File::open(&config.path).map_err(|error| format!("打不開 {}：{error}", config.path))?;
    Summary::read(BufReader::new(file), config.min_status)
        .map_err(|error| format!("讀取 {} 時出錯：{error}", config.path))
}

fn main() -> ExitCode {
    match run() {
        Ok(summary) => {
            print!("{summary}");
            ExitCode::SUCCESS
        }
        Err(message) => {
            eprintln!("logstat：{message}");
            ExitCode::FAILURE
        }
    }
}
```

- 檔案不用自己關。`file` 搬進了 `BufReader`，用完離開作用域就會關閉，不需要 `defer file.Close()`。
- `BufReader` 就像 Go 的 `bufio.NewReader`：一次讀一大塊，不用每一行都呼叫作業系統。

Negative
: 不要用 std::process::exit 提早結束。它會立刻停止程式，還沒執行的 Drop 全部跳過，緩衝區裡的資料可能來不及寫出去。從 main 回傳 ExitCode 就沒有這個問題。

## 看懂一行記錄
Duration: 10

### 把文字變成有型別的資料

實作 `FromStr`，就能用 `line.parse::<Entry>()`，和解析數字的寫法一樣：

```rust
use std::str::FromStr;

#[derive(Debug, PartialEq)]
struct Entry {
    status: u16,
    millis: u64,
}

#[derive(Debug, PartialEq)]
enum ParseError {
    MissingField(&'static str),
    BadStatus(String),
    BadDuration(String),
}

impl FromStr for Entry {
    type Err = ParseError;

    /// 格式是「時間 方法 路徑 狀態碼 耗時」，用空白分開。
    fn from_str(line: &str) -> Result<Self, ParseError> {
        let mut fields = line.split_whitespace().skip(3);
        let status = fields.next().ok_or(ParseError::MissingField("狀態碼"))?;
        let duration = fields.next().ok_or(ParseError::MissingField("耗時"))?;
        Ok(Self {
            status: status
                .parse()
                .map_err(|_| ParseError::BadStatus(status.to_string()))?,
            millis: duration
                .strip_suffix("ms")
                .and_then(|number| number.parse().ok())
                .ok_or_else(|| ParseError::BadDuration(duration.to_string()))?,
        })
    }
}

fn main() {
    for line in [
        "2027-01-02T09:00:01 GET /api/users 200 12ms",
        "2027-01-02T09:00:05 GET /api/report OK 9ms",
        "server restarted",
    ] {
        println!("{:?}", line.parse::<Entry>());
    }
}

#[test]
fn a_duration_needs_its_unit() {
    let error = ParseError::BadDuration("12".to_string());
    assert_eq!("t GET / 200 12".parse::<Entry>(), Err(error));
}
```

### 為什麼這次用 enum 當錯誤

讀參數時用 `String` 就夠了，因為那段文字只是要給人看。這裡不同：程式碼會想**分辨**是哪一種錯，測試也想確認原因。用 enum，`match` 漏掉一種時編譯器會提醒。

### 一條鏈怎麼讀

`duration` 是 `"12ms"`，從上往下看：

| 步驟 | 得到 |
|------|------|
| `.strip_suffix("ms")` | `Some("12")`，結尾不是 `ms` 就是 `None` |
| `.and_then(…parse().ok())` | `Some(12)`，不是數字就是 `None` |
| `.ok_or_else(…)` | `Ok(12)`，或帶著原文的錯誤 |
| `?` | `12`，或提早離開 |

Go 會寫成兩個 `if`。鏈式寫法比較短，但如果你覺得難讀，用 `let … else` 分開寫也很好。

### 動手試

讓它也接受以秒為單位的耗時，例如 `2s` 代表 2000 毫秒。

## 統計
Duration: 9

### 收「能逐行讀的東西」，不要收檔名

```rust
use std::collections::BTreeMap;
use std::io::{self, BufRead};

/// 每種狀態碼出現幾次。看不懂的行直接跳過。
fn count_statuses(input: impl BufRead) -> io::Result<BTreeMap<u16, u32>> {
    let mut counts = BTreeMap::new();
    for line in input.lines() {
        let line = line?;
        let status = line.split_whitespace().nth(3);
        if let Some(code) = status.and_then(|text| text.parse().ok()) {
            *counts.entry(code).or_default() += 1;
        }
    }
    Ok(counts)
}

fn main() -> io::Result<()> {
    let log = "t GET /a 404 5ms\nt GET /b 200 9ms\noops\nt GET /a 200 7ms\n";
    for (status, count) in count_statuses(log.as_bytes())? {
        println!("{status}: {count}");
    }
    Ok(())
}
```

- `impl BufRead` 就像 Go 的 `io.Reader` 參數：檔案可以，標準輸入可以，**記憶體裡的 bytes 也可以**，所以測試時不用建立檔案。
- `BTreeMap` 會依 key 排好順序，印出來的表格每次都一樣。`HashMap` 比較快，但順序不固定，和 Go 的 map 相同。
- `*counts.entry(code).or_default() += 1`：沒有就放進 0，再加 1。
- `line?`：讀到一半也可能失敗，例如磁碟出錯，所以每一行都是 `Result`。

### 完整版：順便算平均

```rust
// excerpt: examples/logstat/src/lib.rs
    pub fn read(input: impl BufRead, min_status: u16) -> io::Result<Self> {
        let mut summary = Self::default();
        for line in input.lines() {
            match line?.parse::<Entry>() {
                Ok(entry) if entry.status >= min_status => summary.add(&entry),
                Ok(_) => {}
                Err(_) => summary.skipped += 1,
            }
        }
        Ok(summary)
    }

    fn add(&mut self, entry: &Entry) {
        let group = self.groups.entry(entry.status).or_default();
        group.count += 1;
        group.total_millis += entry.millis;
    }
```

看不懂的行**只計數，不中斷**。記錄檔裡常有其他程式印的東西，為了一行就整個失敗，工具會很難用。但也不能悄悄忽略，所以最後會告訴使用者略過幾行。

## 印成表格
Duration: 6

### 實作 Display，就能直接 print

```rust
// excerpt: examples/logstat/src/lib.rs
impl fmt::Display for Summary {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        writeln!(formatter, "{:<8}{:>6}{:>12}", "status", "count", "average")?;
        for (status, group) in &self.groups {
            let average = group.total_millis as f64 / f64::from(group.count);
            writeln!(formatter, "{status:<8}{:>6}{average:>9.1} ms", group.count)?;
        }
        if self.skipped > 0 {
            writeln!(formatter, "略過 {} 行看不懂的記錄", self.skipped)?;
        }
        Ok(())
    }
}
```

`{:<8}` 靠左、佔 8 格，`{average:>9.1}` 靠右、佔 9 格、小數一位。調整看看：

[互動圖：{:} 冒號後面可以寫什麼](https://tedmax100.github.io/rust-practice/diagrams/?part=format)

欄位名稱用英文不是偷懶：寬度算的是字數，中文字在終端機卻佔兩格，混在一起就對不齊。

### 為什麼不在函式裡直接 println

`Display` 只負責產生文字，不決定印到哪裡。`main` 可以印到 stdout，測試可以用 `summary.to_string()` 直接比對，兩邊用同一份程式。

## 拆成 lib 和 main
Duration: 5

### 一個專案，兩個部分

```console
logstat/
├── Cargo.toml
├── access.log
├── src/
│   ├── lib.rs      # Config、Entry、Summary：所有邏輯
│   └── main.rs     # 讀參數、開檔、決定印到哪裡
└── tests/
    └── cli.rs      # 像使用者一樣執行整個程式
```

同時有 `lib.rs` 和 `main.rs` 時，它們是**兩個 crate**：`main.rs` 要用 `use logstat::{Config, Summary}` 引入，而且只看得到標了 `pub` 的東西。

| | Go | Rust |
|---|---|---|
| 進入點 | `cmd/logstat/main.go` | `src/main.rs` |
| 邏輯 | `internal/logstat/` | `src/lib.rs` |
| 對外公開 | 大寫開頭 | `pub` |

好處是 `main.rs` 變得很薄，幾乎沒有東西需要測試，其他程式也能把 `logstat` 當函式庫用。

## 測試
Duration: 9

### 單元測試：用表格列出每一種壞掉的方式

```rust
// excerpt: examples/logstat/src/lib.rs
    #[test]
    fn a_broken_line_says_which_part_is_broken() {
        for (line, expected) in [
            ("server restarted", ParseError::MissingField("狀態碼")),
            ("t GET / 200", ParseError::MissingField("耗時")),
            ("t GET / OK 12ms", ParseError::BadStatus("OK".to_string())),
            ("t GET / 200 12", ParseError::BadDuration("12".to_string())),
        ] {
            assert_eq!(line.parse::<Entry>(), Err(expected), "{line}");
        }
    }
```

和 Go 的表格驅動測試一樣，只是不用另外定義 struct，用 tuple 就好。`assert_eq!` 最後的 `"{line}"` 會在失敗時印出是哪一行。

### 整合測試：執行真正的程式

`tests/` 裡的每個檔案都是獨立的程式，只能用公開的功能。`CARGO_BIN_EXE_logstat` 是 cargo 提供的路徑，指向剛編譯好的執行檔：

```rust
// excerpt: examples/logstat/tests/cli.rs
fn logstat(args: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_logstat"))
        .args(args)
        .output()
        .expect("執行檔已由 cargo test 編譯好")
}
```

```rust
// excerpt: examples/logstat/tests/cli.rs
#[test]
fn errors_go_to_stderr_with_a_failing_exit_code() {
    let output = logstat(&["missing.log"]);
    assert_eq!(output.status.code(), Some(1));
    assert!(output.stdout.is_empty(), "錯誤不能混進正常的輸出");
    assert!(String::from_utf8_lossy(&output.stderr).contains("打不開 missing.log"));
}
```

這個測試守住的是**使用者看得到的約定**：錯誤送到 stderr、結束代碼是 1。以後重寫裡面的程式，只要這個測試通過，用它的 script 就不會壞。

```console
$ cargo test
running 6 tests
test result: ok. 6 passed; 0 failed
running 2 tests
test result: ok. 2 passed; 0 failed
```

## 安裝與下一步
Duration: 5

### 裝到自己的電腦

```console
cargo install --path .
logstat access.log
```

`cargo install` 會用 `--release` 編譯，再放進 `~/.cargo/bin`，相當於 `go install`。

### 上線前檢查

- [ ] 錯誤訊息說明**哪裡錯、怎麼修正**，並送到 stderr
- [ ] 失敗時結束代碼不是 0
- [ ] 大檔案逐行讀，不會整個放進記憶體
- [ ] 一行壞資料不會讓整個程式停下來，也不會被悄悄忽略
- [ ] `cargo fmt --check`、`cargo clippy -- -D warnings`、`cargo test` 都通過

### 動手試

由簡單到難，做完一題再做下一題：

1. 檔名是 `-` 時，從標準輸入讀，讓 `grep api access.log | logstat -` 可以用。提示：`io::stdin().lock()` 也實作了 `BufRead`。
2. 多印一欄最慢的耗時。提示：`Group` 多一個欄位，用 `max`。
3. 加上 `--top 3`，列出最慢的三個路徑。提示：`Entry` 要多存路徑，想想該用 `String` 還是 `&str`。

第 3 題會遇到生命週期的選擇。先用 `String` 做出來，再看 [生命週期互動圖解](https://tedmax100.github.io/rust-practice/lifetimes/) 決定要不要改。

Positive
: 完成！你已經從空資料夾寫出一個有錯誤處理、有測試、可以安裝的工具。完整程式在 GitHub 的 examples/logstat。
