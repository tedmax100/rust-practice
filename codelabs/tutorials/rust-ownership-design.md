author: Nathan
summary: 從 prometheus.rs 的真實程式碼學四個所有權設計：用 Drop 自動收尾、用生命週期做零拷貝解析、設計錯誤型別、用 trait 當接縫
id: rust-ownership-design
categories: rust,go,ownership,intermediate
environments: Web
status: Published

# 讀懂真實 Rust 專案：prometheus.rs 的所有權設計

## 課程簡介
Duration: 4

### 為什麼需要這門課

學完語法後打開真實專案，常常每個字都認得，卻看不懂**為什麼要這樣寫**：為什麼 `commit` 的參數是 `self`？函式簽名裡的 `&mut &'a [u8]` 是什麼？

這門課從 [prometheus.rs](https://github.com/prometheus-community/prometheus.rs)（用 Rust 重寫 Prometheus 的實驗專案）挑出四種設計。每一章都是同樣的順序：

1. 專案遇到什麼問題
2. Go 通常怎麼寫，哪裡要靠人記得
3. Rust 怎麼把規則交給編譯器
4. 回去讀原始碼

### 你需要先會什麼

- 所有權與借用的三條規則
- `struct`、`enum`、`match`、`Result` 與 `?`
- trait 的基本寫法

還不熟的話，先看姊妹課程「Rust 入門：從第一行就寫對」或「Go 開發者學 Rust：從 go mod 到 Cargo」。

### 關於範例

範例是依原專案的設計重寫的簡化版，只用標準函式庫，按範例下方的「執行」或「跑測試」就能在頁面上看到結果，也可以按「編輯」改寫。程式會送到 [Rust Playground](https://play.rust-lang.org/) 編譯。標示「反例」的程式**故意無法編譯或有問題**，後面附的錯誤訊息是編譯器的實際輸出，只刪去無關的部分。

Positive
: 原始碼連結都固定在 commit cd82fa9。專案還在快速變動，最新版的行號與內容可能不同。

## Drop：忘記收尾也不會出錯
Duration: 14

### 問題：一批資料，要嘛全部寫入，要嘛全部放棄

儲存層收到一批 sample，要先暫存，全部檢查過才一次提交。中途出錯就得放棄整批，不能讓讀者看到一半的資料。

### Go：靠 defer 和註解

```go
package main

import "fmt"

type Table struct {
	committed []float64
}

type Appender struct {
	table  *Table
	staged []float64
	done   bool
}

func (t *Table) Appender() *Appender {
	return &Appender{table: t}
}

func (a *Appender) Append(value float64) {
	a.staged = append(a.staged, value)
}

func (a *Appender) Commit() {
	a.table.committed = append(a.table.committed, a.staged...)
	a.done = true
}

func (a *Appender) Rollback() {
	if !a.done {
		fmt.Printf("放棄 %d 筆\n", len(a.staged))
	}
}

func write(table *Table, values []float64) error {
	appender := table.Appender()
	defer appender.Rollback()
	for _, value := range values {
		if value < 0 {
			return fmt.Errorf("不接受負值 %v", value)
		}
		appender.Append(value)
	}
	appender.Commit()
	return nil
}

func main() {
	table := &Table{}
	fmt.Println(write(table, []float64{1, 2}))
	fmt.Println(write(table, []float64{3, -1}))
	fmt.Println("已提交", len(table.committed), "筆")
}
```

這段程式是對的，但有兩件事要靠人記得：

- 要寫 `defer appender.Rollback()`。
- `Commit()` 之後不能再用這個 appender。

Go 版 Prometheus 的 `Appender` 介面就把第二條[寫在註解裡](https://github.com/prometheus/prometheus/blob/a9f5f406aa6be5115dd2ef721a17ce57c5b49c45/storage/interface_append.go#L177)：「must not be reused afterwards」。

### Rust：把兩條規則寫進型別

```rust
use std::sync::Mutex;

/// 讀者只看得到已提交的資料。
#[derive(Debug, Default)]
struct Table {
    committed: Mutex<Vec<f64>>,
}

impl Table {
    fn appender(&self) -> Appender<'_> {
        Appender {
            table: self,
            staged: Vec::new(),
        }
    }

    fn len(&self) -> usize {
        self.committed.lock().expect("鎖未被汙染").len()
    }
}

/// 暫存一批寫入。沒有提交就離開作用域，等於放棄。
#[derive(Debug)]
#[must_use = "沒有提交的資料會被丟棄"]
struct Appender<'t> {
    table: &'t Table,
    staged: Vec<f64>,
}

impl Appender<'_> {
    fn append(&mut self, value: f64) {
        self.staged.push(value);
    }

    /// 取走 `self`，所以提交後不能再使用。
    fn commit(mut self) {
        let mut committed = self.table.committed.lock().expect("鎖未被汙染");
        committed.append(&mut self.staged);
    }
}

impl Drop for Appender<'_> {
    fn drop(&mut self) {
        if !self.staged.is_empty() {
            println!("放棄 {} 筆", self.staged.len());
        }
    }
}

fn write(table: &Table, values: &[f64]) -> Result<(), String> {
    let mut appender = table.appender();
    for &value in values {
        if value < 0.0 {
            return Err(format!("不接受負值 {value}"));
        }
        appender.append(value);
    }
    appender.commit();
    Ok(())
}

fn main() {
    let table = Table::default();
    println!("{:?}", write(&table, &[1.0, 2.0]));
    println!("{:?}", write(&table, &[3.0, -1.0]));
    println!("已提交 {} 筆", table.len());
}

#[test]
fn failed_write_leaves_nothing_behind() {
    let table = Table::default();
    assert!(write(&table, &[3.0, -1.0]).is_err());
    assert_eq!(table.len(), 0);
    assert!(write(&table, &[1.0, 2.0]).is_ok());
    assert_eq!(table.len(), 2);
}
```

`write` 裡沒有任何收尾的程式碼。提早 `return` 時，`appender` 離開作用域，編譯器自動呼叫 `drop`。

| 規則 | Go | Rust |
|------|----|------|
| 出錯要放棄 | 記得寫 `defer` | `Drop` 自動執行 |
| 提交後不能再用 | 寫在註解裡 | `commit(self)` 取走所有權 |
| 建立後忘了用 | 沒有提醒 | `#[must_use]` 會警告 |

### 提交後再使用，編譯不會過

```rust
// 反例：commit 已經取走 appender
struct Appender {
    staged: Vec<f64>,
}

impl Appender {
    fn append(&mut self, value: f64) {
        self.staged.push(value);
    }

    fn commit(self) {}
}

fn main() {
    let mut appender = Appender { staged: Vec::new() };
    appender.append(1.0);
    appender.commit();
    appender.append(2.0);
}
```

```console
error[E0382]: borrow of moved value: `appender`
   |     appender.commit();
   |              -------- `appender` moved due to this method call
   |     appender.append(2.0);
   |     ^^^^^^^^ value borrowed here after move
```

看到方法的參數是 `self`，就讀成「**這是這個值的最後一步**」。

### 常見的坑：有 Drop 就不能把欄位搬走

`commit` 為什麼寫成 `mut self` 加 `append(&mut self.staged)`，而不是直接拿走 `self.staged`？

```rust
// 反例：型別實作了 Drop，不能把欄位搬出去
struct Appender {
    staged: Vec<f64>,
}

impl Appender {
    fn commit(self) -> Vec<f64> {
        self.staged
    }
}

impl Drop for Appender {
    fn drop(&mut self) {
        println!("放棄 {} 筆", self.staged.len());
    }
}

fn main() {
    let appender = Appender { staged: vec![1.0] };
    println!("{:?}", appender.commit());
}
```

```console
error[E0509]: cannot move out of type `Appender`, which implements the `Drop` trait
   |         self.staged
   |         ^^^^^^^^^^^ cannot move out of here
```

`commit` 結束時 `drop` 還會執行，所以每個欄位都必須保持有效。解法是**留一個空的在原地**：

| 欄位型別 | 寫法 | 留下什麼 |
|----------|------|----------|
| `Vec<T>` | `other.append(&mut self.staged)` | 空的 `Vec` |
| `Option<T>` | `self.table.take()` | `None` |
| 有 `Default` 的型別 | `std::mem::take(&mut self.field)` | 預設值 |

所以在真實專案裡看到 `Option` 欄位配上 `.take()`，通常就是在告訴 `drop`：「這件事已經處理完了」。

### 釋放順序：後宣告的先釋放

第二個例子是寫檔。先寫到暫存檔再改名，失敗時要刪掉暫存檔：

```rust
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

/// 除非解除，否則離開作用域時刪除暫存檔。
struct TempFileGuard(Option<PathBuf>);

impl TempFileGuard {
    fn disarm(mut self) {
        self.0 = None;
    }
}

impl Drop for TempFileGuard {
    fn drop(&mut self) {
        if let Some(path) = self.0.take() {
            // drop 無法回傳錯誤，清理失敗只能忽略。
            let _ = fs::remove_file(path);
        }
    }
}

fn write_atomically(target: &Path, content: &[u8]) -> io::Result<()> {
    let temp = target.with_extension("tmp");
    let guard = TempFileGuard(Some(temp.clone()));
    // `file` 宣告在 `guard` 之後，所以出錯時先關檔，再刪檔。
    let mut file = File::create(&temp)?;
    file.write_all(content)?;
    file.sync_all()?;
    drop(file);
    fs::rename(&temp, target)?;
    guard.disarm();
    Ok(())
}

fn main() -> io::Result<()> {
    let target = std::env::temp_dir().join("rust-ownership-design.txt");
    write_atomically(&target, b"up 1\n")?;
    print!("{}", fs::read_to_string(&target)?);
    fs::remove_file(&target)
}

#[test]
fn failure_removes_the_temp_file() {
    let dir = std::env::temp_dir().join(format!("ownership-design-{}", std::process::id()));
    // 目標是一個資料夾，所以最後的改名會失敗。
    let target = dir.join("block");
    fs::create_dir_all(&target).expect("建立測試資料夾");

    assert!(write_atomically(&target, b"data").is_err());
    assert!(!dir.join("block.tmp").exists());

    fs::remove_dir_all(&dir).expect("清理測試資料夾");
}
```

函式中間有四個 `?`，每一個都可能提早離開，但清理的程式碼只寫了一次。

改變每個值的結局，看釋放的順序：

[互動圖：後宣告的，先釋放](https://tedmax100.github.io/rust-practice/diagrams/?part=drop)

Negative
: `let _ = table.appender();` 會立刻釋放那個值，`let _guard = ...` 才會留到作用域結束。鎖和這類 guard 都要取名字，不能只寫底線。

Drop 也有做不到的事：不能回傳錯誤，而且 `std::process::exit` 和行程被強制終止時不會執行。真正重要的步驟（例如 `sync_all`）要明確呼叫並檢查結果，不要放進 `drop`。

### 回去讀原始碼

- [`Appender`](https://github.com/prometheus-community/prometheus.rs/blob/cd82fa9/crates/storage/src/mem_table.rs#L478-L487) 與它的 [`commit` 和 `Drop`](https://github.com/prometheus-community/prometheus.rs/blob/cd82fa9/crates/storage/src/mem_table.rs#L663-L688)。註解寫著 commit 不會失敗，因為 `append` 時就先保留了記憶體：**會失敗的事放在前面做**。
- [`SealedTable`](https://github.com/prometheus-community/prometheus.rs/blob/cd82fa9/crates/storage/src/flush.rs#L32-L104)：寫檔成功要呼叫 `finish(self)`。沒呼叫就被丟棄的話，`drop` 會讓這份資料重新排隊，下次再試。
- [`TempFileGuard`](https://github.com/prometheus-community/prometheus.rs/blob/cd82fa9/crates/vortex/src/writer.rs#L112-L133) 與[使用它的地方](https://github.com/prometheus-community/prometheus.rs/blob/cd82fa9/crates/vortex/src/writer.rs#L173-L183)，原作者也特別註明了宣告順序。

### 動手試

按第一個範例的「編輯」，把 `commit(mut self)` 改成 `commit(&mut self)`，在 `commit()` 後面再呼叫一次 `append`。程式會通過編譯，而最後那筆資料會被丟掉。這就是 `self` 幫你擋下的 bug。

## 生命週期：零拷貝解析
Duration: 14

### 問題：不想為每個字串配置記憶體

Prometheus 的 Remote Write 請求是一段連續的 bytes，裡面有大量短字串。如果每個字串都複製成 `String`，光是配置記憶體就很花時間。比較好的做法是只記住「原始資料的第幾到第幾個 byte」，也就是 slice。

以下用簡化的格式示範：每段資料是「1 byte 長度 + 內容」。

### Go：slice 會不會被改掉，要自己追蹤

```go
package main

import (
	"errors"
	"fmt"
)

func readFrame(buf []byte) (frame, rest []byte, err error) {
	if len(buf) == 0 {
		return nil, nil, errors.New("缺少長度")
	}
	end := 1 + int(buf[0])
	if len(buf) < end {
		return nil, nil, errors.New("內容被截斷")
	}
	return buf[1:end], buf[end:], nil
}

func main() {
	buf := []byte{2, 'u', 'p'}
	name, _, err := readFrame(buf)
	if err != nil {
		fmt.Println(err)
		return
	}
	// 下一個請求重用了同一塊緩衝區。
	copy(buf, []byte{2, 'g', 'o'})
	fmt.Printf("%s\n", name)
}
```

這裡印出的是 `go`，不是 `up`。`name` 指向的記憶體被覆寫了，編譯器、`go vet` 都不會提醒。

### Rust：簽名說明「借自誰」

```rust
/// 取出 `buf` 最前面的一段，並讓 `buf` 前進到剩下的部分。
fn read_frame<'a>(buf: &mut &'a [u8]) -> Result<&'a [u8], &'static str> {
    let Some((&len, rest)) = buf.split_first() else {
        return Err("缺少長度");
    };
    let Some((frame, rest)) = rest.split_at_checked(usize::from(len)) else {
        return Err("內容被截斷");
    };
    *buf = rest;
    Ok(frame)
}

fn read_all(mut buf: &[u8]) -> Result<Vec<&[u8]>, &'static str> {
    let mut frames = Vec::new();
    while !buf.is_empty() {
        frames.push(read_frame(&mut buf)?);
    }
    Ok(frames)
}

fn main() {
    let input = [2, b'u', b'p', 3, b'j', b'o', b'b'];
    match read_all(&input) {
        Ok(frames) => {
            for frame in frames {
                println!("{}", String::from_utf8_lossy(frame));
            }
        }
        Err(error) => println!("錯誤：{error}"),
    }
}

#[test]
fn keeps_earlier_frames_while_reading() {
    let input = [2, b'u', b'p', 1, b'x'];
    assert_eq!(
        read_all(&input),
        Ok(vec![b"up".as_slice(), b"x".as_slice()])
    );
}

#[test]
fn rejects_truncated_input() {
    assert_eq!(read_all(&[5, b'x']), Err("內容被截斷"));
}
```

一步一步讀，看 `buf` 怎麼往前移，而讀出來的片段仍然指向原始資料：

[互動圖：只記位置，不複製內容](https://tedmax100.github.io/rust-practice/diagrams/?part=frames)

`&mut &'a [u8]` 有兩層，從裡面往外讀：

| 部分 | 意思 |
|------|------|
| `&'a [u8]` | 指向原始資料的 slice，原始資料至少活到 `'a` |
| 外層的 `&mut` | 允許函式改寫這個 slice 變數，讓它往前移 |
| 回傳的 `&'a [u8]` | 借自**原始資料**，和外層的 `&mut` 無關 |

外層那個 `&mut` 就像檔案的讀取位置。函式結束後它就還給你了，而讀出來的片段還能繼續用。

### 不寫 'a 會怎樣

```rust
// 反例：編譯器不知道回傳值借自哪一層
fn read_frame(buf: &mut &[u8]) -> Result<&[u8], &'static str> {
    let Some((&len, rest)) = buf.split_first() else {
        return Err("缺少長度");
    };
    let Some((frame, rest)) = rest.split_at_checked(usize::from(len)) else {
        return Err("內容被截斷");
    };
    *buf = rest;
    Ok(frame)
}

fn main() {
    println!("{:?}", read_frame(&mut [1, b'x'].as_slice()));
}
```

```console
error[E0106]: missing lifetime specifier
  | fn read_frame(buf: &mut &[u8]) -> Result<&[u8], &'static str> {
  |                    ----------            ^ expected named lifetime parameter
  = help: this function's return type contains a borrowed value, but the signature
          does not say which one of `buf`'s 2 lifetimes it is borrowed from
help: consider introducing a named lifetime parameter
  | fn read_frame<'a>(buf: &'a mut &'a [u8]) -> Result<&'a [u8], &'static str> {
```

錯誤訊息說得很清楚：有兩個生命週期，它不知道你要哪一個。

但**最後那行建議不能照抄**。它把兩層都標成 `'a`，等於說「只要片段還在用，讀取位置就一直被借走」。函式本身編得過，連續讀兩次時才會出錯：

```rust
// 反例：把外層的 &mut 也標成 'a
fn read_frame<'a>(buf: &'a mut &'a [u8]) -> Result<&'a [u8], &'static str> {
    let Some((&len, rest)) = buf.split_first() else {
        return Err("缺少長度");
    };
    let Some((frame, rest)) = rest.split_at_checked(usize::from(len)) else {
        return Err("內容被截斷");
    };
    *buf = rest;
    Ok(frame)
}

fn main() {
    let input = [2, b'u', b'p', 1, b'x'];
    let mut buf = input.as_slice();
    let first = read_frame(&mut buf);
    let second = read_frame(&mut buf);
    println!("{first:?} {second:?}");
}
```

```console
error[E0499]: cannot borrow `buf` as mutable more than once at a time
   |     let first = read_frame(&mut buf);
   |                            -------- first mutable borrow occurs here
   |     let second = read_frame(&mut buf);
   |                             ^^^^^^^^ second mutable borrow occurs here
```

Positive
: 生命週期標註不會延長任何值的壽命，它只是描述借用關係。呼叫端出現看似不合理的借用錯誤時，先回頭檢查被呼叫函式的簽名。

### Go 那個 bug，在這裡編譯不過

```rust
// 反例：first 還在用，就想清空原始緩衝區
fn read_frame<'a>(buf: &mut &'a [u8]) -> Result<&'a [u8], &'static str> {
    let Some((&len, rest)) = buf.split_first() else {
        return Err("缺少長度");
    };
    let Some((frame, rest)) = rest.split_at_checked(usize::from(len)) else {
        return Err("內容被截斷");
    };
    *buf = rest;
    Ok(frame)
}

fn main() {
    let mut input = vec![2, b'u', b'p'];
    let mut buf = input.as_slice();
    let first = read_frame(&mut buf);
    input.clear();
    println!("{first:?}");
}
```

```console
error[E0502]: cannot borrow `input` as mutable because it is also borrowed as immutable
   |     let mut buf = input.as_slice();
   |                   ----- immutable borrow occurs here
   |     input.clear();
   |     ^^^^^^^^^^^^^ mutable borrow occurs here
   |     println!("{first:?}");
   |                ----- immutable borrow later used here
```

### 什麼時候該複製：借來查，存才擁有

借用的資料不能活得比來源久。要長期保存，就得在**存進去的那一刻**複製一份：

```rust
use std::collections::HashMap;

/// 把名稱對應到小整數。
#[derive(Debug, Default)]
struct Registry {
    ids: HashMap<String, usize>,
}

impl Registry {
    /// 已經註冊過就直接回傳，只有新名稱才會複製字串。
    fn register(&mut self, name: &str) -> usize {
        if let Some(&id) = self.ids.get(name) {
            return id;
        }
        let id = self.ids.len();
        self.ids.insert(name.to_owned(), id);
        id
    }
}

fn main() {
    let mut registry = Registry::default();
    for name in ["up", "http_requests_total", "up"] {
        println!("{name} = {}", registry.register(name));
    }
}

#[test]
fn same_name_gets_same_id() {
    let mut registry = Registry::default();
    let first = registry.register("up");
    assert_ne!(first, registry.register("process_cpu_seconds_total"));
    assert_eq!(first, registry.register("up"));
}
```

`HashMap<String, _>` 可以直接用 `&str` 查詢，所以重複的名稱完全不需要配置記憶體。監控資料的名稱絕大多數都重複，省下的量很可觀。

### 回去讀原始碼

- [`read_len_delimited`](https://github.com/prometheus-community/prometheus.rs/blob/cd82fa9/crates/ingest/src/wire.rs#L117-L126)：和這章的 `read_frame` 是同一個簽名。
- [`scan_request`](https://github.com/prometheus-community/prometheus.rs/blob/cd82fa9/crates/ingest/src/wire.rs#L238-L265)：用 `while !raw.is_empty()` 一段一段往前讀。
- [`string_value`](https://github.com/prometheus-community/prometheus.rs/blob/cd82fa9/crates/storage/src/chunk_batch.rs#L74-L82)：函式庫的方法把回傳值綁在 `&self` 上，借得太短，所以專案自己寫了一個簽名更精確的版本。
- [`CanonicalLabels`](https://github.com/prometheus-community/prometheus.rs/blob/cd82fa9/crates/storage/src/series.rs#L43-L49) 與 [`SeriesLabels`](https://github.com/prometheus-community/prometheus.rs/blob/cd82fa9/crates/storage/src/series.rs#L106-L112)：前者借用，拿來查詢；後者擁有，拿來保存。

看到 `struct Something<'a>`，就問一句：「**它借了誰的資料？**」找到那個來源，這個型別能活多久就清楚了。

### 動手試

把 `read_all` 的回傳型別改成 `Result<Vec<String>, String>`，遇到不是 UTF-8 的內容就回傳錯誤（提示：`std::str::from_utf8`）。改完之後，回傳值就不再借用輸入了。

## 錯誤型別：讓呼叫端知道該怎麼做
Duration: 12

### 問題：同樣是失敗，回應卻不同

接收端收到壞掉的請求時，要回對的 HTTP 狀態碼，因為傳送端會依狀態碼決定要不要重送。例如 [Remote Write 規格](https://prometheus.io/docs/specs/prw/remote_write_spec_2_0/)要求傳送端遇到 5xx 必須重試；如果資料本身有錯卻回了 500，對方就會一直重送同一份壞資料。

### Go：漏掉一種錯誤，不會有人提醒

```go
package main

import (
	"errors"
	"fmt"
)

var ErrInvalidName = errors.New("名稱無效")

type PayloadTooLargeError struct {
	Limit int
}

func (e *PayloadTooLargeError) Error() string {
	return fmt.Sprintf("內容超過 %d bytes", e.Limit)
}

func statusCode(err error) int {
	var tooLarge *PayloadTooLargeError
	switch {
	case errors.As(err, &tooLarge):
		return 413
	case errors.Is(err, ErrInvalidName):
		return 400
	default:
		return 500
	}
}

func main() {
	fmt.Println(statusCode(&PayloadTooLargeError{Limit: 8}))
	fmt.Println(statusCode(fmt.Errorf("寫入失敗：%w", ErrInvalidName)))
}
```

之後新增一種錯誤，卻忘了改 `statusCode`，它就會默默落到 `default`，變成 500。

### Rust：用 enum 列出所有情況

```rust
use std::error::Error;
use std::fmt;

/// 資料格式層的錯誤。在原專案裡，它屬於另一個 crate。
#[derive(Debug)]
enum SchemaError {
    InvalidData(String),
    InvalidConfig(String),
}

impl fmt::Display for SchemaError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidData(reason) => write!(formatter, "資料無效：{reason}"),
            Self::InvalidConfig(reason) => write!(formatter, "設定無效：{reason}"),
        }
    }
}

impl Error for SchemaError {}

/// 接收端的錯誤。
#[derive(Debug)]
enum IngestError {
    UnsupportedContentType(String),
    PayloadTooLarge { limit: usize },
    Schema(SchemaError),
}

impl fmt::Display for IngestError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::UnsupportedContentType(kind) => write!(formatter, "不支援的格式：{kind}"),
            Self::PayloadTooLarge { limit } => write!(formatter, "內容超過 {limit} bytes"),
            Self::Schema(error) => write!(formatter, "格式錯誤：{error}"),
        }
    }
}

impl Error for IngestError {
    fn source(&self) -> Option<&(dyn Error + 'static)> {
        match self {
            Self::Schema(error) => Some(error),
            Self::UnsupportedContentType(_) | Self::PayloadTooLarge { .. } => None,
        }
    }
}

/// 讓 `?` 能自動轉換。
impl From<SchemaError> for IngestError {
    fn from(error: SchemaError) -> Self {
        Self::Schema(error)
    }
}

impl IngestError {
    /// 沒有 `_` 分支：新增錯誤時，編譯器會要求在這裡決定狀態碼。
    fn http_status_code(&self) -> u16 {
        match self {
            Self::UnsupportedContentType(_) => 415,
            Self::PayloadTooLarge { .. } => 413,
            Self::Schema(SchemaError::InvalidData(_)) => 400,
            Self::Schema(SchemaError::InvalidConfig(_)) => 500,
        }
    }
}

fn check_name(name: &str, max_len: usize) -> Result<(), SchemaError> {
    if max_len == 0 {
        return Err(SchemaError::InvalidConfig(String::from("長度上限為 0")));
    }
    if name.is_empty() || name.len() > max_len {
        return Err(SchemaError::InvalidData(format!("名稱 {name:?}")));
    }
    Ok(())
}

fn ingest(content_type: &str, body: &str, limit: usize) -> Result<(), IngestError> {
    if content_type != "application/x-protobuf" {
        return Err(IngestError::UnsupportedContentType(content_type.to_owned()));
    }
    if body.len() > limit {
        return Err(IngestError::PayloadTooLarge { limit });
    }
    check_name(body, 64)?;
    Ok(())
}

fn main() {
    let requests = [
        ("application/x-protobuf", "up"),
        ("application/x-protobuf", ""),
        ("application/x-protobuf", "a_very_long_name"),
        ("text/plain", "up"),
    ];
    for (content_type, body) in requests {
        match ingest(content_type, body, 8) {
            Ok(()) => println!("204"),
            Err(error) => println!("{} {error}", error.http_status_code()),
        }
    }
}

#[test]
fn maps_every_variant_to_a_status() {
    let cases = [
        (
            IngestError::UnsupportedContentType(String::from("a/b")),
            415,
        ),
        (IngestError::PayloadTooLarge { limit: 1 }, 413),
        (SchemaError::InvalidData(String::from("x")).into(), 400),
        (SchemaError::InvalidConfig(String::from("x")).into(), 500),
    ];
    for (error, expected) in cases {
        assert_eq!(error.http_status_code(), expected, "{error}");
    }
}

#[test]
fn schema_error_keeps_its_source() {
    let error = check_name("up", 0)
        .map_err(IngestError::from)
        .expect_err("上限為 0");
    assert!(error.source().is_some());
}
```

這裡有三個設計重點：

- **依「呼叫端要做什麼」分類**，不是依「錯在哪一行」。狀態碼不同，就值得分成不同的變體。
- **同一個底層錯誤可以有不同處理**。`Schema` 裡面，資料有錯是對方的問題（400），設定有錯是自己的問題（500），用巢狀 pattern 就能分開。
- **`match` 不寫 `_`**，新增變體時才會被提醒。

```rust
// 反例：新增了 RateLimited，卻忘了決定狀態碼
enum IngestError {
    TooLarge,
    InvalidName,
    RateLimited,
}

impl IngestError {
    fn http_status_code(&self) -> u16 {
        match self {
            Self::TooLarge => 413,
            Self::InvalidName => 400,
        }
    }
}

fn main() {
    println!("{}", IngestError::RateLimited.http_status_code());
}
```

```console
error[E0004]: non-exhaustive patterns: `&IngestError::RateLimited` not covered
   |         match self {
   |               ^^^^ pattern `&IngestError::RateLimited` not covered
```

### thiserror 幫你寫了什麼

上面的 `Display`、`source` 和 `From` 都是固定的樣板。prometheus.rs 用 [thiserror](https://docs.rs/thiserror) 產生它們，讀原始碼時可以這樣對照：

| 看到這個 | 等於手寫了 |
|----------|------------|
| `#[derive(Error)]` | `impl Error for ...` |
| `#[error("內容超過 {limit} bytes")]` | `Display` 裡的那個分支 |
| 欄位上的 `#[from]` | `impl From<...>`，加上 `source()` 的那個分支 |
| `#[error(transparent)]` | `Display` 和 `source()` 都直接轉給內層錯誤 |

### non_exhaustive：保留以後新增的空間

原專案的錯誤 enum 都標了 `#[non_exhaustive]`，意思是「之後可能會有新的變體」。它只影響**別的 crate**：

| 在哪裡 `match` | 要不要寫 `_` |
|----------------|--------------|
| 同一個 crate 內 | 不用，編譯器仍會檢查是否全部列出 |
| 其他 crate | 一定要，否則編譯不過 |

這樣函式庫新增錯誤種類時，不會讓使用者的程式突然編譯失敗。代價是使用者的 `_` 分支要選一個安全的預設值。

### 回去讀原始碼

- [`IngestError`](https://github.com/prometheus-community/prometheus.rs/blob/cd82fa9/crates/ingest/src/error.rs#L18-L69)：變體與 `http_status_code`。測試把每個變體都[列成一張表](https://github.com/prometheus-community/prometheus.rs/blob/cd82fa9/crates/ingest/src/error.rs#L95-L124)。
- [`storage` 的 `Error`](https://github.com/prometheus-community/prometheus.rs/blob/cd82fa9/crates/storage/src/error.rs#L16-L73)：註解不只說明發生什麼事，還寫了**該怎麼處理**，例如「重新註冊就能拿到有效的參考」。
- [`engine_error`](https://github.com/prometheus-community/prometheus.rs/blob/cd82fa9/monolith/src/api.rs#L178-L199)：處理其他 crate 的 `#[non_exhaustive]` 錯誤，最後用 `_` 回 500。

### 動手試

替完整範例的 `IngestError` 加上 `RateLimited`。編譯器會指出三個要改的 `match`，全部改完（狀態碼用 429）就能編過。

## trait 當接縫：抽換資料來源
Duration: 11

### 問題：儲存層還沒寫好，查詢 API 要先做

prometheus.rs 的單機版還沒有真正的儲存層，但查詢 API 已經可以跑。做法是在中間放一個 trait：API 只認得這個 trait，現在接假資料，以後換成真的儲存層。

這和 Go 用 interface 隔開兩層的想法一樣，差別在 Rust 多要求講清楚一件事：**這個東西能不能跨執行緒共用**。

### 完整範例

```rust
use std::collections::HashMap;
use std::fmt;
use std::sync::Arc;
use std::thread;

#[derive(Debug, Clone, Copy, PartialEq)]
struct Sample {
    timestamp_ms: i64,
    value: f64,
}

/// 資料來源。
///
/// 回傳的 sample 必須落在 `[start_ms, end_ms]`（含兩端），且時間嚴格遞增。
trait SeriesSource: fmt::Debug + Send + Sync {
    fn select(&self, name: &str, start_ms: i64, end_ms: i64) -> Vec<Sample>;
}

/// 假資料：每 15 秒一筆，查詢當下才產生。
#[derive(Debug)]
struct FakeSource;

impl SeriesSource for FakeSource {
    fn select(&self, name: &str, start_ms: i64, end_ms: i64) -> Vec<Sample> {
        const INTERVAL_MS: i64 = 15_000;
        if name != "up" {
            return Vec::new();
        }
        (start_ms..=end_ms)
            .filter(|timestamp_ms| timestamp_ms.rem_euclid(INTERVAL_MS) == 0)
            .map(|timestamp_ms| Sample {
                timestamp_ms,
                value: 1.0,
            })
            .collect()
    }
}

/// 真的把資料存在記憶體裡。
#[derive(Debug, Default)]
struct MemorySource {
    series: HashMap<String, Vec<Sample>>,
}

impl SeriesSource for MemorySource {
    fn select(&self, name: &str, start_ms: i64, end_ms: i64) -> Vec<Sample> {
        let samples = self.series.get(name).map_or(&[][..], Vec::as_slice);
        samples
            .iter()
            .filter(|sample| (start_ms..=end_ms).contains(&sample.timestamp_ms))
            .copied()
            .collect()
    }
}

/// 所有請求共用的狀態。它不知道資料從哪裡來。
#[derive(Debug)]
struct AppState {
    source: Arc<dyn SeriesSource>,
}

impl AppState {
    fn new(source: Arc<dyn SeriesSource>) -> Self {
        Self { source }
    }

    /// 回傳最近 5 分鐘內的最後一個值。
    fn latest(&self, name: &str, now_ms: i64) -> Option<f64> {
        const LOOKBACK_MS: i64 = 300_000;
        let samples = self.source.select(name, now_ms - LOOKBACK_MS, now_ms);
        samples.last().map(|sample| sample.value)
    }
}

fn main() {
    let state = Arc::new(AppState::new(Arc::new(FakeSource)));
    let workers: Vec<_> = (1..=3)
        .map(|worker| {
            let state = Arc::clone(&state);
            thread::spawn(move || println!("{worker}: {:?}", state.latest("up", 60_000)))
        })
        .collect();
    for worker in workers {
        worker.join().expect("執行緒沒有 panic");
    }

    let empty = AppState::new(Arc::new(MemorySource::default()));
    println!("{:?}", empty.latest("up", 60_000));
}

/// 每個實作都要通過同一份檢查。
#[cfg(test)]
fn check_contract(source: &dyn SeriesSource) {
    let samples = source.select("up", 15_000, 60_000);
    assert!(!samples.is_empty(), "{source:?}");
    assert!(samples
        .iter()
        .all(|s| (15_000..=60_000).contains(&s.timestamp_ms)));
    assert!(samples
        .windows(2)
        .all(|w| w[0].timestamp_ms < w[1].timestamp_ms));
    assert!(source.select("missing", 15_000, 60_000).is_empty());
}

#[test]
fn every_source_follows_the_contract() {
    let samples = [0, 15_000, 60_000, 75_000].map(|timestamp_ms| Sample {
        timestamp_ms,
        value: 1.0,
    });
    let memory = MemorySource {
        series: HashMap::from([(String::from("up"), samples.to_vec())]),
    };
    check_contract(&FakeSource);
    check_contract(&memory);
}
```

### 逐一拆解 `Arc<dyn SeriesSource>`

| 部分 | 為什麼需要 |
|------|------------|
| `dyn SeriesSource` | 執行時才決定用哪個實作，`AppState` 不用變成泛型 |
| `Arc` | 多個請求共用同一份，最後一個用完才釋放 |
| trait 上的 `Send + Sync` | 保證任何實作都能跨執行緒共用 |
| trait 上的 `Debug` | 讓包著它的型別也能 `#[derive(Debug)]` |

什麼時候改用泛型 `AppState<S: SeriesSource>`？當呼叫非常頻繁，連查表的成本都要省的時候。這裡每次查詢只呼叫一次 `select`，用 `dyn` 比較單純。

### Send + Sync 寫在 trait 上，錯誤會出現在對的地方

假設有人寫了一個會計數的來源，用了不能跨執行緒的 `Cell`：

```rust
// 反例：Cell 不能跨執行緒共用
use std::cell::Cell;

trait SeriesSource: Send + Sync {
    fn select(&self) -> f64;
}

struct CountingSource {
    calls: Cell<u64>,
}

impl SeriesSource for CountingSource {
    fn select(&self) -> f64 {
        self.calls.set(self.calls.get() + 1);
        1.0
    }
}

fn main() {}
```

```console
error[E0277]: `Cell<u64>` cannot be shared between threads safely
   | impl SeriesSource for CountingSource {
   |                       ^^^^^^^^^^^^^^ `Cell<u64>` cannot be shared between threads safely
   = note: if you want to do aliasing and mutation between multiple threads,
           use `std::sync::RwLock` or `std::sync::atomic::AtomicU64` instead
```

錯誤指向**寫錯的那個實作**，還順便告訴你可以改用什麼。如果 trait 上沒寫 `Send + Sync`，錯誤會出現在遠處呼叫 `thread::spawn` 的地方，很難看出是誰造成的。

在 Go，同樣的程式會編譯成功，要等 `-race` 剛好測到才會發現。

### 型別管不到的，寫成約定並測試

「時間嚴格遞增」這種規則無法用型別表達。真實專案的做法是：

1. 把約定寫在 trait 的文件裡。
2. 寫一份共用的檢查（上面的 `check_contract`），每個實作都跑一遍。

### 真實版本是 async

原專案的 `select` 是 async 方法。目前 `async fn` 直接寫在 trait 裡，就不能用 `dyn`：

```rust
// 反例：有 async fn 的 trait 不能當 dyn 使用
trait SeriesSource {
    async fn select(&self) -> f64;
}

fn use_source(_source: &dyn SeriesSource) {}

fn main() {}
```

```console
error[E0038]: the trait `SeriesSource` is not dyn compatible
  | trait SeriesSource {
  |       ------------ this trait is not dyn compatible...
  |     async fn select(&self) -> f64;
  |              ^^^^^^ ...because method `select` is `async`
```

所以原始碼在 trait 和每個 `impl` 上面都加了 `#[async_trait]`，由這個 crate 改寫成 `dyn` 能用的形式。讀的時候把它當成一般的 async 方法就好。

### 回去讀原始碼

- [`AppState`](https://github.com/prometheus-community/prometheus.rs/blob/cd82fa9/monolith/src/api.rs#L24-L39) 與[把假資料接進去的那一行](https://github.com/prometheus-community/prometheus.rs/blob/cd82fa9/monolith/src/main.rs#L70)：以後換成真的儲存層，主要就是改這裡。
- [`FakeSource`](https://github.com/prometheus-community/prometheus.rs/blob/cd82fa9/monolith/src/fake.rs#L212-L225)：檔案第一行的 `PLACEHOLDER(#38)` 註明了它會被什麼取代。
- [`SeriesSource`](https://github.com/prometheus-community/promql-rs/blob/8675a14beddcc333ae3dbd644875979ffd823dd2/promql-engine/src/source.rs#L204-L221)：trait 由**使用資料的一方**（查詢引擎）定義，和 Go「interface 由使用端定義」的習慣相同。

### 動手試

替 `FakeSource` 加上查詢次數統計。先用 `Cell<u64>` 看錯誤訊息，再依提示改成 `AtomicU64`（提示：`fetch_add(1, Ordering::Relaxed)`）。

## 速查表與閱讀路線
Duration: 5

### 看到這個寫法，就這樣讀

| 寫法 | 意思 |
|------|------|
| `fn commit(self)` | 這是最後一步，之後不能再用 |
| `impl Drop for X` | 找出 X 離開作用域時會自動做什麼 |
| `Option` 欄位加上 `.take()` | 告訴 `drop` 已經處理完，不用再做 |
| `#[must_use = "..."]` | 忽略這個值通常是 bug，引號裡會說原因 |
| `let _guard = ...` | 故意留著，等作用域結束才釋放 |
| `struct X<'a>` | X 借了別人的資料，去找來源 |
| `&mut &'a [u8]` | 會往前移動的讀取位置 |
| `match` 沒有 `_` | 希望新增變體時編譯失敗 |
| `#[non_exhaustive]` | 其他 crate 必須準備預設分支 |
| `Arc<dyn Trait>` | 可以抽換、可以共用的元件 |
| `trait X: Send + Sync` | 每個實作都必須能跨執行緒 |

### 建議的閱讀順序

從小檔案開始，帶著問題讀：

1. [`storage/src/budget.rs`](https://github.com/prometheus-community/prometheus.rs/blob/cd82fa9/crates/storage/src/budget.rs)（約 100 行）：`Budget` 被丟棄時，會把什麼還給 `parent`？
2. [`storage/src/flush.rs`](https://github.com/prometheus-community/prometheus.rs/blob/cd82fa9/crates/storage/src/flush.rs)（約 200 行）：如果寫檔失敗，沒有呼叫 `finish`，資料會怎樣？
3. [`monolith/src/fake.rs`](https://github.com/prometheus-community/prometheus.rs/blob/cd82fa9/monolith/src/fake.rs)（約 400 行）：哪些步驟刻意放在產生資料之前？為什麼？
4. [`ingest/src/wire.rs`](https://github.com/prometheus-community/prometheus.rs/blob/cd82fa9/crates/ingest/src/wire.rs) 的前 270 行：遇到不認識的欄位時怎麼跳過？
5. [`storage/src/mem_table.rs`](https://github.com/prometheus-community/prometheus.rs/blob/cd82fa9/crates/storage/src/mem_table.rs) 的 `Appender`：哪些事在 `append` 時就先做完，讓 `commit` 不會失敗？

### 跑跑看

```console
git clone https://github.com/prometheus-community/prometheus.rs
cd prometheus.rs
cargo test -p prometheus-storage
```

改壞一行再跑測試，是確認自己有沒有讀懂最快的方法。例如把 `SealedTable` 的 `Drop` 內容清空，看看哪個測試會失敗。

### 延伸閱讀

- [The Rust Programming Language：Drop](https://doc.rust-lang.org/book/ch15-03-drop.html)
- [The Rust Programming Language：生命週期](https://doc.rust-lang.org/book/ch10-03-lifetime-syntax.html)
- [Google Rust Style Guide](https://google.github.io/styleguide/rustguide.html)
- [thiserror 文件](https://docs.rs/thiserror)

Positive
: 完成！接下來挑一個上面的檔案，不看說明先猜每個型別借了誰、擁有什麼，再對照註解。猜錯的地方就是最值得學的地方。
