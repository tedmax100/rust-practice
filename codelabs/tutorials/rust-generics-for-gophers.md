author: Nathan
summary: 用 Go 泛型當對照學 Rust 泛型：trait bound、記憶體佈局、GC shape 與單態化，並用編譯器的實際輸出驗證每個差異
id: rust-generics-for-gophers
categories: rust,go,generics,intermediate
environments: Web
status: Published

# Go 開發者學 Rust 泛型：從 GC shape 到單態化

## 課程簡介
Duration: 5

### 語法很像，機器碼很不像

這兩個函式簽名，你大概一眼就能對起來：

| Go | Rust |
|----|------|
| `func Total[T Speaker](items []T) int` | `fn total<T: Speaker>(items: &[T]) -> i64` |

但編譯之後，Go 版呼叫 `T` 的方法時要先查表，Rust 版連函式呼叫都可能消失。這門課要看懂這個差別從哪裡來，以及它怎麼影響你寫程式的習慣。

### Go 不是 Java

網路上常見的教學是拿 Java 對照 Rust，例如 Amos 的 [Rust generics vs Java generics](https://fasterthanli.me/articles/rust-vs-java-generics)，這門課的切入點就來自這篇文章。但 Java 的兩個重點，裝箱與型別擦除，**在 Go 都不成立**。Go 的位置在兩者之間：

| | Java | Go | Rust |
|---|------|----|------|
| 容器放 1 byte 的整數 | 裝箱，存參考 | 直接存值 | 直接存值 |
| 執行期查得到 `T` 嗎 | 查不到，已擦除 | 查得到 | 查不到，但編譯期已全部展開 |
| 泛型程式碼有幾份 | 一份 | 每種 GC shape 一份 | 每種型別一份 |
| 呼叫 `T` 的方法 | 虛擬呼叫 | 查字典，間接呼叫 | 直接呼叫，可以內聯 |

第一列 Go 和 Rust 相同，第二列開始分開。後面每一章就是在驗證這張表。

### 你需要先會什麼

- Go 泛型的基本寫法：型別參數與 constraint
- Rust 的所有權、借用與 trait 基本寫法

Rust 的部分還不熟，先看姊妹課程「Go 開發者學 Rust：從 go mod 到 Cargo」。

### 關於範例

標示「反例」的程式**故意無法編譯**，後面附的是編譯器的實際輸出，只刪去無關的部分。大小與組合語言是在 x86-64 Linux 上，用 Go 1.27.5 和 rustc 1.100.1 量測的。

Positive
: Rust 範例下方有「執行」按鈕，不用安裝任何東西。按「編輯」可以改程式再執行，改壞了就按「還原」。程式會送到官方的 Rust Playground 編譯。

## 從 any 到型別參數
Duration: 8

### 沒有泛型的時代

Go 1.18 之前，通用容器只能存 `interface{}`，也就是現在的 `any`：

```go
package main

import "fmt"

type Dog struct{}

func (Dog) Bark() { fmt.Println("汪") }

type Cat struct{}

func main() {
	items := []any{Dog{}, Cat{}}
	for _, item := range items {
		item.(Dog).Bark()
	}
}
```

```console
汪
panic: interface conversion: interface {} is main.Cat, not main.Dog
```

編譯器只知道裡面是 `any`，型別對不對要等執行時才知道。泛型把這個檢查移到編譯期，這一點 Go、Java、Rust 都一樣。

### 同一個 Stack，兩種寫法

```go
package main

import "fmt"

type Stack[T any] struct {
	items []T
}

func (s *Stack[T]) Push(item T) {
	s.items = append(s.items, item)
}

func (s *Stack[T]) Pop() (T, bool) {
	if len(s.items) == 0 {
		var zero T
		return zero, false
	}
	last := len(s.items) - 1
	item := s.items[last]
	s.items = s.items[:last]
	return item, true
}

func main() {
	var stack Stack[int]
	stack.Push(1)
	fmt.Println(stack.Pop())
	fmt.Println(stack.Pop())
}
```

```rust
use std::fmt::Display;

#[derive(Debug)]
struct Stack<T> {
    items: Vec<T>,
}

impl<T> Stack<T> {
    fn new() -> Self {
        Self { items: Vec::new() }
    }

    fn push(&mut self, item: T) {
        self.items.push(item);
    }

    fn pop(&mut self) -> Option<T> {
        self.items.pop()
    }
}

/// 只有 `T` 能顯示時，才有這個方法。
impl<T: Display> Stack<T> {
    fn render(&self) -> String {
        let items: Vec<String> = self.items.iter().map(T::to_string).collect();
        items.join(" | ")
    }
}

fn main() {
    let mut stack = Stack::new();
    stack.push(1);
    stack.push(2);
    println!("{}", stack.render());
    println!("{:?} {:?} {:?}", stack.pop(), stack.pop(), stack.pop());
}

#[test]
fn pop_returns_items_in_reverse_order() {
    let mut stack = Stack::new();
    stack.push("a");
    stack.push("b");
    assert_eq!(stack.pop(), Some("b"));
    assert_eq!(stack.pop(), Some("a"));
    assert_eq!(stack.pop(), None);
}
```

```console
1 | 2
Some(2) Some(1) None
```

三個值得注意的地方：

- **`impl<T> Stack<T>` 的 `T` 出現兩次。** 第一個是宣告，第二個是使用，等於 Go 的 `func (s *Stack[T])` 拆成兩步。
- **不需要 `var zero T`。** 沒有值就回傳 `None`，所以 `T` 不必有零值。
- **方法可以只開放給部分的 `T`。** `render` 只在 `T: Display` 時存在。Go 的 receiver 不能另外加條件，只能改寫成獨立的函式。

### 語法對照

| 用途 | Go | Rust |
|------|----|------|
| 泛型函式 | `func F[T any](x T)` | `fn f<T>(x: T)` |
| 泛型型別 | `type Stack[T any] struct` | `struct Stack<T>` |
| 指定型別 | `F[int](x)` | `f::<i32>(x)` |
| 多個條件 | 在 interface 裡列出多個方法 | `T: Display + Clone` |
| 方法自己的型別參數 | Go 1.27 起支援 | 支援 |
| interface / trait 方法的型別參數 | 不支援 | 支援，但該 trait 通常就不能用 `dyn` |

`f::<i32>(x)` 的 `::<>` 俗稱 turbofish，只有編譯器推導不出來時才需要寫。

## constraint 與 trait bound
Duration: 10

### Go 列出型別，Rust 說明能力

要找出最大值，`T` 必須能比大小。Go 用 `cmp.Ordered`：

```go
package main

import (
	"cmp"
	"fmt"
)

func Largest[T cmp.Ordered](items []T) (T, bool) {
	if len(items) == 0 {
		var zero T
		return zero, false
	}
	best := items[0]
	for _, item := range items[1:] {
		if item > best {
			best = item
		}
	}
	return best, true
}

func main() {
	fmt.Println(Largest([]int{1, 3, 2}))
	fmt.Println(Largest([]string{"a", "c", "b"}))
}
```

`cmp.Ordered` 是一張**型別清單**：`~int | ~int8 | ... | ~string`。自己定義的 struct 不在清單上，也沒有辦法加進去：

```console
Version does not satisfy cmp.Ordered (Version missing in ~int | ~int8 | ... | ~string)
```

所以 Go 才會有 `slices.Max` 和 `slices.MaxFunc` 兩個版本。

Rust 的 trait bound 描述的是**能力**。只要實作了 `PartialOrd`，任何型別都可以用 `>`：

```rust
#[derive(Debug, PartialEq, PartialOrd)]
struct Version {
    major: u32,
    minor: u32,
}

fn largest<T: PartialOrd>(items: &[T]) -> Option<&T> {
    let mut best = items.first()?;
    for item in items {
        if item > best {
            best = item;
        }
    }
    Some(best)
}

fn main() {
    println!("{:?}", largest(&[1, 3, 2]));
    println!("{:?}", largest(&["a", "c", "b"]));
    let versions = [
        Version { major: 1, minor: 2 },
        Version {
            major: 1,
            minor: 10,
        },
    ];
    println!("{:?}", largest(&versions));
}

#[test]
fn compares_fields_in_order() {
    let old = Version { major: 1, minor: 2 };
    let new = Version { major: 2, minor: 0 };
    assert_eq!(largest(&[old, new]).map(|version| version.major), Some(2));
    assert_eq!(largest::<i32>(&[]), None);
}
```

```console
Some(3)
Some("c")
Some(Version { major: 1, minor: 10 })
```

`#[derive(PartialOrd)]` 會依欄位順序比較，不用自己寫。

### 忘了寫條件

兩個語言都會**在定義的地方**檢查函式內容，不會等到有人呼叫才報錯：

```rust
// 反例：沒有說 T 可以比大小
fn largest<T>(items: &[T]) -> Option<&T> {
    let mut best = items.first()?;
    for item in items {
        if item > best {
            best = item;
        }
    }
    Some(best)
}

fn main() {
    println!("{:?}", largest(&[1, 3, 2]));
}
```

```console
error[E0369]: binary operation `>` cannot be applied to type `&T`
  |         if item > best {
  |            ---- ^ ---- &T
help: consider restricting type parameter `T` with trait `PartialOrd`
  | fn largest<T: std::cmp::PartialOrd>(items: &[T]) -> Option<&T> {
  |             ++++++++++++++++++++++
```

Go 對應的訊息是 `type parameter T cannot use operator >`。

### Go 沒有的問題：T 能不能複製

照 Go 的習慣直接回傳 `T`，在 Rust 會被擋下來：

```rust
// 反例：T 不一定可以複製
fn largest<T: PartialOrd>(items: &[T]) -> T {
    let mut best = items[0];
    for &item in items {
        if item > best {
            best = item;
        }
    }
    best
}

fn main() {
    println!("{}", largest(&[1, 3, 2]));
}
```

```console
error[E0508]: cannot move out of type `[T]`, a non-copy slice
  |     let mut best = items[0];
  |                    ^^^^^^^^
  |                    cannot move out of here
  |                    move occurs because `items[_]` has type `T`, which does not implement the `Copy` trait
```

Go 的賦值一律是複製，所以從來不用考慮這件事。Rust 的 `T` 可能是 `String`，把它從 slice 裡搬走，原本的位置就空了。有三種解法：

| 寫法 | 適合 |
|------|------|
| 回傳 `&T` | 預設選擇，什麼型別都能用 |
| 加上 `T: Copy` | 只處理數字這類小型別 |
| 加上 `T: Clone` 並呼叫 `.clone()` | 呼叫端真的需要擁有一份 |

Positive
: 寫 Rust 泛型時，先當作自己對 T 一無所知：不能比較、不能印出、也不能複製。需要什麼能力，就加什麼條件。

### 常用條件對照

| 你在 Go 寫 | Rust 寫 |
|------------|---------|
| `T any` | `T`，不加條件 |
| `T comparable`，當 map 的鍵 | `T: Eq + Hash` |
| `T cmp.Ordered` | `T: PartialOrd`，要排序則用 `T: Ord` |
| `T fmt.Stringer` | `T: Display` |
| `var zero T` | `T: Default`，然後 `T::default()` |
| 用型別清單取得 `+` | `T: Add<Output = T>`，加總用 `T: Sum` |

條件一長，就移到 `where`：

```rust
use std::collections::HashMap;
use std::hash::Hash;

fn count_by<T, K, F>(items: &[T], key: F) -> HashMap<K, usize>
where
    K: Eq + Hash,
    F: Fn(&T) -> K,
{
    let mut counts = HashMap::new();
    for item in items {
        *counts.entry(key(item)).or_default() += 1;
    }
    counts
}

fn main() {
    let words = ["go", "rust", "c", "zig", "java"];
    let counts = count_by(&words, |word| word.len());
    println!("四個字母的有 {} 個", counts[&4]);
}
```

```console
四個字母的有 2 個
```

注意 `F: Fn(&T) -> K`：在 Rust，**每個閉包都是不同的型別**，所以接收閉包的函式通常也是泛型函式。這在後面談內聯時很重要。

## 記憶體佈局：這裡 Go 和 Rust 一樣
Duration: 7

### 量量看

Java 的 `Container<Byte>` 存的是三個參考，跟存三隻狗佔一樣的空間。Go 呢？

```go
package main

import (
	"fmt"
	"unsafe"
)

type Dog struct{ name string }

type Container[T any] struct {
	items [3]T
}

func main() {
	fmt.Println("uint8 ", unsafe.Sizeof(Container[uint8]{}))
	fmt.Println("uint32", unsafe.Sizeof(Container[uint32]{}))
	fmt.Println("*Dog  ", unsafe.Sizeof(Container[*Dog]{}))
	fmt.Println("any   ", unsafe.Sizeof(Container[any]{}))
}
```

```console
uint8  3
uint32 12
*Dog   24
any    48
```

```rust
use std::mem::size_of;

struct Container<T> {
    items: [T; 3],
}

fn main() {
    println!("u8     {}", size_of::<Container<u8>>());
    println!("u32    {}", size_of::<Container<u32>>());
    println!("String {}", size_of::<Container<String>>());

    let container = Container {
        items: [1_u8, 2, 3],
    };
    println!("總和   {}", container.items.iter().sum::<u8>());
}
```

```console
u8     3
u32    12
String 72
總和   6
```

`uint8` 是 3 bytes，`uint32` 是 12 bytes，兩個語言完全相同：

```console
Container[uint8]  / Container<u8>       Container[uint32] / Container<u32>
┌───┬───┬───┐                           ┌───────┬───────┬───────┐
│ 1 │ 2 │ 3 │  3 bytes                  │   1   │   2   │   3   │  12 bytes
└───┴───┴───┘                           └───────┴───────┴───────┘
      值直接放在裡面，沒有裝箱，也沒有指標
```

所以「Rust 泛型比較省記憶體」是跟 Java 比的結論，跟 Go 比並不成立。`Container[any]` 的 48 bytes 才是 Go 的裝箱：每個 `any` 要兩個指標的空間。

### 長度也可以是參數

上面的 `3` 寫死在型別裡。Rust 可以把它變成參數，叫做 const generics：

```rust
#[derive(Debug)]
struct Window<T, const N: usize> {
    samples: [T; N],
}

impl<const N: usize> Window<f64, N> {
    fn average(&self) -> f64 {
        self.samples.iter().sum::<f64>() / N as f64
    }
}

fn main() {
    let window = Window {
        samples: [1.0, 2.0, 6.0],
    };
    println!("{}", window.average());
}
```

Go 的型別參數只能是型別，`[N]T` 的 `N` 不能由呼叫端決定。長度不固定時，Go 就得用 slice。

## 機器碼：GC shape 與單態化
Duration: 12

### Go：形狀相同就共用一份

資料的佈局一樣，那差別在哪？在**函式被編譯成幾份**。

```go
package main

import "fmt"

type Speaker interface{ Speak() int }

type Dog struct{ n int }

func (d *Dog) Speak() int { return d.n }

type Cat struct{ n int }

func (c *Cat) Speak() int { return c.n * 2 }

type Bird struct{ n int }

func (b Bird) Speak() int { return b.n * 3 }

//go:noinline
func Total[T Speaker](items []T) int {
	total := 0
	for _, item := range items {
		total += item.Speak()
	}
	return total
}

func main() {
	fmt.Println(Total([]*Dog{{1}, {2}}))
	fmt.Println(Total([]*Cat{{1}, {2}}))
	fmt.Println(Total([]Bird{{1}, {2}}))
}
```

`Total` 用了三種型別，看看執行檔裡有幾份：

```console
$ go build -o app . && go tool nm app | grep 'Total'
R main..dict.Total[*main.Cat]
R main..dict.Total[*main.Dog]
R main..dict.Total[main.Bird]
T main.Total[go.shape.*uint8]
T main.Total[go.shape.struct { main.n int }]
```

（省略位址。`T` 是程式碼，`R` 是唯讀資料。）

**三種型別，只有兩份程式碼。** `*Dog` 和 `*Cat` 共用 `go.shape.*uint8`，因為對垃圾回收器來說，指標都長得一樣。底層型別相同的，例如 `float64` 和 `type Celsius float64`，也會共用。

共用的程式碼怎麼知道該叫 `Dog.Speak` 還是 `Cat.Speak`？靠每種型別各一份的**字典**（`.dict`），呼叫時當成隱藏參數傳進去：

```console
Total([]*Dog) ──┐ 字典 Total[*Dog]：Speak → (*Dog).Speak
                ├──► Total[go.shape.*uint8] ──► 查字典 ──► CALL BX
Total([]*Cat) ──┘ 字典 Total[*Cat]：Speak → (*Cat).Speak
```

組合語言裡的 `item.Speak()` 就是先讀字典，再跳到讀出來的位址：

```console
$ go tool objdump -s 'main.Total' app
MOVQ 0(AX), BX      # 從字典取出函式位址
...
CALL BX             # 間接呼叫
```

`Bird` 是值型別，自己獨占一份程式碼，但它的 `Speak` **一樣要查字典**。拿掉 `//go:noinline`，讓 `Total` 內聯進 `main`，這個只有一行的 `Speak` 也還是一次函式呼叫。

Negative
: 這些是 Go 編譯器目前的實作方式，不是語言規範，以後可能改變。另外，只用到比較或加減這類運算子時，Go 會直接產生對應的指令，不需要查字典。

### Rust：每種型別一份

```rust
use std::hint::black_box;

trait Speaker {
    fn speak(&self) -> i64;
}

struct Dog {
    n: i64,
}

struct Cat {
    n: i64,
}

impl Speaker for Dog {
    fn speak(&self) -> i64 {
        self.n
    }
}

impl Speaker for Cat {
    fn speak(&self) -> i64 {
        self.n * 2
    }
}

#[inline(never)]
fn total<T: Speaker>(items: &[T]) -> i64 {
    items.iter().map(|item| item.speak()).sum()
}

#[inline(never)]
fn total_dyn(items: &[&dyn Speaker]) -> i64 {
    items.iter().map(|item| item.speak()).sum()
}

fn main() {
    let dogs = [Dog { n: 1 }, Dog { n: 2 }];
    let cats = [Cat { n: 1 }, Cat { n: 2 }];
    println!("{}", total(black_box(&dogs)));
    println!("{}", total(black_box(&cats)));

    let mixed: [&dyn Speaker; 2] = [&dogs[0], &cats[1]];
    println!("{}", total_dyn(black_box(&mixed)));
}
```

```console
$ rustc -O main.rs && nm -C main | grep 'main::total'
t main::total::<main::Cat>
t main::total::<main::Dog>
t main::total_dyn
```

`Dog` 和 `Cat` 各有一份 `total`，沒有字典。等於編譯器替你手寫了 `total_dog` 和 `total_cat`，這就叫**單態化**（monomorphization）。

點選不同的型別，比較兩個語言各產生幾份：

[互動圖：同一個泛型函式，編譯成幾份？](https://tedmax100.github.io/rust-practice/diagrams/?part=mono)

再數一數每一份裡面有幾個 `call` 指令：

| 函式 | `call` 數量 |
|------|-------------|
| `total::<Dog>` | 0 |
| `total::<Cat>` | 0 |
| `total_dyn` | 1，`call *0x18(%rax)` |

編譯 `total::<Dog>` 時，編譯器確定 `speak` 就是讀 `self.n`，於是直接展開，連 `map` 的閉包和 `sum` 也一起消失，只剩下加法。

`total_dyn` 才是 Go 熟悉的樣子：`&dyn Speaker` 和 Go 的 interface 值一樣，由資料指標和方法表指標組成，呼叫時查表。

Positive
: 內聯真正的價值不是省下一次呼叫，而是讓編譯器看見裡面的內容，才能繼續做常數折疊、消除邊界檢查和向量化。姊妹課程「Rust 效能提升技巧與慣用法（二）」有更多例子。

### 這會改變你的習慣

Go 官方部落格的 [When To Use Generics](https://go.dev/blog/when-generics) 建議：如果只是要呼叫某個值的方法，就用 interface，不要用型別參數。看過上面的組合語言就知道原因：兩種寫法都要查表，泛型沒有比較快。

**Rust 的預設剛好相反**：優先用泛型，需要在執行期混用不同型別時才用 `dyn`。

## 執行期知不知道 T
Duration: 8

### Go：可以在執行期問

Go 沒有型別擦除，`T` 的資訊一直都在：

```go
package main

import "fmt"

type Box[T any] struct{ value T }

func Describe[T any](value T) string {
	switch v := any(value).(type) {
	case int:
		return fmt.Sprintf("整數 %d", v)
	case string:
		return fmt.Sprintf("字串 %s", v)
	default:
		return "不支援"
	}
}

func main() {
	fmt.Printf("%T\n", Box[int]{})
	fmt.Println(Describe(42), Describe("hi"), Describe(1.5))
}
```

```console
main.Box[int]
整數 42 字串 hi 不支援
```

代價是 `Describe(1.5)` 可以通過編譯，漏掉的型別要到執行時才會發現。

### Rust：把差異寫在 trait 上

Rust 的泛型函式不能對型別做 `match`。每一份程式碼在編譯時就已經展開完，執行期沒有 `T` 的資訊可以查（前面 `nm` 看到的名稱只是給除錯工具用的符號）。不同型別要有不同行為，就各寫一個 `impl`：

```rust
trait Describe {
    /// 不需要值就能取得，屬於型別本身。
    const KIND: &'static str;

    fn describe(&self) -> String;
}

impl Describe for i32 {
    const KIND: &'static str = "整數";

    fn describe(&self) -> String {
        format!("{} {self}", Self::KIND)
    }
}

impl Describe for &str {
    const KIND: &'static str = "字串";

    fn describe(&self) -> String {
        format!("{} {self}", Self::KIND)
    }
}

fn header<T: Describe>(items: &[T]) -> String {
    format!("{} 個{}", items.len(), T::KIND)
}

fn main() {
    println!("{} {}", 42.describe(), "hi".describe());
    println!("{}", header::<i32>(&[]));
}
```

```console
整數 42 字串 hi
0 個整數
```

`header::<i32>(&[])` 裡一個值都沒有，照樣拿得到 `T::KIND`。Go 要呼叫 `T` 的方法，手上一定要先有一個 `T` 的值。

傳入沒有實作的型別，編譯就會失敗：

```rust
// 反例：f64 沒有實作 Describe
trait Describe {
    fn describe(&self) -> String;
}

impl Describe for i32 {
    fn describe(&self) -> String {
        format!("整數 {self}")
    }
}

fn show<T: Describe>(value: T) {
    println!("{}", value.describe());
}

fn main() {
    show(42);
    show(1.5);
}
```

```console
error[E0277]: the trait bound `{float}: Describe` is not satisfied
  |     show(1.5);
  |     ---- ^^^ the trait `Describe` is not implemented for `{float}`
help: the trait `Describe` is implemented for `i32`
```

### 由回傳型別決定行為

既然型別本身就能帶著行為，`T` 甚至可以只出現在回傳值：

```rust
use std::str::FromStr;

fn parse_all<T: FromStr>(items: &[&str]) -> Result<Vec<T>, T::Err> {
    items.iter().map(|item| item.parse()).collect()
}

fn main() {
    let ports: Result<Vec<u16>, _> = parse_all(&["80", "443"]);
    let ratios: Result<Vec<f64>, _> = parse_all(&["0.5", "1"]);
    println!("{ports:?} {ratios:?}");

    let too_big: Result<Vec<u16>, _> = parse_all(&["70000"]);
    println!("{too_big:?}");
}

#[test]
fn target_type_decides_what_is_valid() {
    assert!(parse_all::<u32>(&["70000"]).is_ok());
    assert!(parse_all::<u16>(&["70000"]).is_err());
}
```

```console
Ok([80, 443]) Ok([0.5, 1.0])
Err(ParseIntError { kind: PosOverflow })
```

同一個函式，左邊宣告成 `Vec<u16>` 就用 `u16` 的規則解析。`T::Err` 是**關聯型別**：每個實作了 `FromStr` 的型別，自己決定錯誤是什麼型別。平常寫的 `.collect()` 和 `.parse()` 靠的都是這個機制。

## 單態化的代價
Duration: 10

### 代價一：型別越疊越大

迭代器每接一個方法，就多包一層型別，而且每個型別的大小都要在編譯期確定：

```rust
use std::mem::{size_of_val, take};

fn main() {
    let mut first = vec![1, 2, 3];
    let second = vec![4, 5, 6];

    let simple = first.iter();
    println!("iter            {}", size_of_val(&simple));

    let chained = first.iter().chain(second.iter());
    println!("chain           {}", size_of_val(&chained));

    let filtered = first.iter().chain(second.iter()).filter(|n| **n > 1);
    println!("chain + filter  {}", size_of_val(&filtered));

    let boxed: Box<dyn Iterator<Item = &i32>> = Box::new(first.iter().chain(second.iter()));
    println!("Box<dyn>        {}", size_of_val(&boxed));
    println!("Box<dyn> 的內容 {}", size_of_val(&*boxed));
    drop(boxed);

    let nested = [take(&mut first), second];
    println!("flatten         {}", size_of_val(&nested.iter().flatten()));
}
```

```console
iter            16
chain           32
chain + filter  32
Box<dyn>        16
Box<dyn> 的內容 32
flatten         48
```

- `chain` 裝了兩個 `iter`，所以是兩倍大。它的完整型別是 `Chain<Iter<'_, i32>, Iter<'_, i32>>`。
- 加上 `filter` 沒有變大，因為**沒有捕捉變數的閉包不佔空間**。
- `Box<dyn Iterator>` 固定 16 bytes，內容放在 heap，跟 Go 的 interface 值一樣大。

Positive
: 確切的數字會隨編譯器版本改變。Amos 的文章當年量到的 chain 是 40 bytes，現在是 32。

### 代價二：一個函式只能回傳一種型別

Go 開發者很容易在這裡卡住：

```rust
// 反例：兩個分支是不同的型別
fn numbers(values: &[i32], only_even: bool) -> impl Iterator<Item = &i32> {
    if only_even {
        values.iter().filter(|value| **value % 2 == 0)
    } else {
        values.iter()
    }
}

fn main() {
    println!("{}", numbers(&[1, 2, 3], true).count());
}
```

```console
error[E0308]: `if` and `else` have incompatible types
  |         values.iter()
  |         ^^^^^^^^^^^^^ expected `Filter<Iter<'_, i32>, {closure@...}>`, found `Iter<'_, i32>`
help: you could change the return type to be a boxed trait object
```

`impl Iterator` 看起來像「回傳某個 interface」，實際的意思是「**回傳一個確定的型別，只是我不想寫出名字**」。真的需要在執行期選擇，才是 Go 的 interface，也就是 `Box<dyn>`：

```rust
#[derive(Clone, Copy, Debug)]
enum Selection {
    All,
    Even,
}

fn numbers(values: &[i32], selection: Selection) -> Box<dyn Iterator<Item = &i32> + '_> {
    match selection {
        Selection::All => Box::new(values.iter()),
        Selection::Even => Box::new(values.iter().filter(|value| **value % 2 == 0)),
    }
}

fn main() {
    let values = [1, 2, 3, 4];
    println!("{}", numbers(&values, Selection::All).count());
    println!("{}", numbers(&values, Selection::Even).count());
}

#[test]
fn even_keeps_only_even_numbers() {
    let evens: Vec<_> = numbers(&[1, 2, 3, 4], Selection::Even).collect();
    assert_eq!(evens, [&2, &4]);
}
```

### 代價三：編譯時間與執行檔大小

一個大函式被 20 種型別使用，就可能編譯 20 份。Go 選擇 GC shape，正是為了避免這件事。

Rust 的解法是自己決定哪一段要展開。**外層保持泛型，內層用固定型別**：

```rust
use std::io;
use std::path::Path;

fn count_lines<P: AsRef<Path>>(path: P) -> io::Result<usize> {
    // 真正的工作只會編譯一份。
    fn inner(path: &Path) -> io::Result<usize> {
        let content = std::fs::read_to_string(path)?;
        Ok(content.lines().count())
    }
    inner(path.as_ref())
}

fn main() -> io::Result<()> {
    let path = std::env::temp_dir().join("rust-generics-for-gophers.txt");
    std::fs::write(&path, "a\nb\n")?;
    println!("{}", count_lines(&path)?);
    println!("{}", count_lines(path.display().to_string())?);
    std::fs::remove_file(&path)
}
```

呼叫端可以傳 `&str`、`String` 或 `PathBuf`，每種型別只多一小段轉換。標準函式庫的 `std::fs::read` 就是這樣寫的。

## 該選哪一個
Duration: 5

### 決策表

| 情況 | 用什麼 |
|------|--------|
| 每次呼叫只處理一種型別 | 泛型 `T: Trait` |
| 只有一個參數要用，不需要叫出 `T` 的名字 | `impl Trait` 參數 |
| 同一個集合要放不同型別 | `Vec<Box<dyn Trait>>` |
| 執行期依設定抽換實作 | `Box<dyn Trait>`、`Arc<dyn Trait>` |
| 種類固定，而且都由你定義 | `enum` 加 `match` |
| 大函式被很多型別使用 | 泛型外層加非泛型內層 |

### 看到這個寫法，就這樣讀

| 寫法 | 意思 |
|------|------|
| `fn f<T: Trait>(x: T)` | 每種 `T` 編譯一份，可以內聯 |
| `fn f(x: impl Trait)` | 同上，只是沒有替 `T` 取名字 |
| `fn f() -> impl Trait` | 回傳一個確定的型別，但不公開名字 |
| `fn f(x: &dyn Trait)` | 只有一份程式碼，執行期查表，等於 Go 的 interface |
| `f::<i32>()` | 編譯器推導不出來，所以直接指定 |
| `T::default()`、`T::KIND` | 使用型別本身的能力，不需要值 |
| `T::Err` | 關聯型別，由實作的型別決定 |
| `const N: usize` | 參數是一個數字，通常是陣列長度 |

### 從 Go 帶過來的習慣，要改的三個

1. **「能用 interface 就別用泛型」**：Rust 反過來，先用泛型，需要混用型別才用 `dyn`。
2. **「賦值就是複製」**：泛型函式先考慮收 `&[T]`、回傳 `&T`，真的需要才加 `Copy` 或 `Clone`。
3. **「在函式裡用 type switch 分流」**：改成替每個型別寫 `impl`，漏掉的型別會編譯失敗。

### 動手試

1. 替 Go 範例加上 `type Fish struct{ n int }`，方法用值接收者，再看一次 `go tool nm`。`Fish` 和 `Bird` 會共用一份程式碼嗎？
2. 把 Rust 範例的 `#[inline(never)]` 和 `black_box` 都拿掉，再用 `nm` 找 `total`，還找得到嗎？
3. 寫一個 `fn smallest<T: PartialOrd>(items: &[T]) -> Option<&T>`，再用 `Iterator::reduce` 改寫成一行。

### 延伸閱讀

- [Rust generics vs Java generics](https://fasterthanli.me/articles/rust-vs-java-generics)：本課程的切入點，用 Java 對照
- [When To Use Generics](https://go.dev/blog/when-generics)：Go 官方的使用建議
- [Go 泛型的字典實作](https://github.com/golang/proposal/blob/master/design/generics-implementation-dictionaries-go1.18.md)與 [GC shape 設計文件](https://github.com/golang/proposal/blob/master/design/generics-implementation-gcshape.md)
- [The Rust Programming Language：泛型](https://doc.rust-lang.org/book/ch10-01-syntax.html)
- [rustc 開發指南：單態化](https://rustc-dev-guide.rust-lang.org/backend/monomorph.html)
