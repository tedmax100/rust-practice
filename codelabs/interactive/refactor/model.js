/* 「重構一下就編譯不過」的四個案例。
 * scripts/check_refactor.mjs 會拿每一個步驟和真正的 rustc 比對錯誤、行號與輸出。 */
globalThis.Refactor = (() => {
  'use strict';

  /* 每個步驟：label 是按鈕，mark 是要標出來的程式（用開頭比對），why 是說明。 */
  const program = text => text.replace(/^\n/, '');

  const CASES = {
    method: {
      steps: [
        { label: '重構前', mark: ['let name'], out: ['gopher 得到 5 分'], why: '<code>name</code> 借走 <code>self.name</code>，下一行改的是 <code>self.score</code>。編譯器看得出是兩個不同的欄位，所以沒問題。',
          code: `
struct Player {
    name: String,
    score: u32,
}

impl Player {
    fn reward(&mut self) {
        let name = &self.name;
        self.score += 5;
        println!("{name} 得到 {} 分", self.score);
    }
}

fn main() {
    let mut player = Player {
        name: String::from("gopher"),
        score: 0,
    };
    player.reward();
}
` },
        { label: '抽成方法', mark: ['let name', 'self.add('], why: '把 <code>self.score += 5</code> 抽成 <code>self.add(5)</code>，看起來完全一樣。但 <code>add</code> 的簽名是 <code>&amp;mut self</code>，意思是要借走<b>整個</b> <code>Player</code>，包括還在用的 <code>name</code>。編譯器只看簽名，不看方法裡面改了什麼。',
          error: { at: 'self.add(', code: 'E0502', message: 'cannot borrow `*self` as mutable because it is also borrowed as immutable' },
          code: `
struct Player {
    name: String,
    score: u32,
}

impl Player {
    fn add(&mut self, points: u32) {
        self.score += points;
    }

    fn reward(&mut self) {
        let name = &self.name;
        self.add(5);
        println!("{name} 得到 {} 分", self.score);
    }
}

fn main() {
    let mut player = Player {
        name: String::from("gopher"),
        score: 0,
    };
    player.reward();
}
` },
        { label: '修法：調整順序', mark: ['self.add(', 'let name'], out: ['gopher 得到 5 分'], why: '先改完，再借 <code>name</code>。兩個借用錯開，就不衝突了。<b>大部分時候這樣就夠了。</b>',
          code: `
struct Player {
    name: String,
    score: u32,
}

impl Player {
    fn add(&mut self, points: u32) {
        self.score += points;
    }

    fn reward(&mut self) {
        self.add(5);
        let name = &self.name;
        println!("{name} 得到 {} 分", self.score);
    }
}

fn main() {
    let mut player = Player {
        name: String::from("gopher"),
        score: 0,
    };
    player.reward();
}
` },
        { label: '修法：只借欄位', mark: ['fn add(', 'add(&mut'], out: ['gopher 得到 5 分'], why: '順序不能換的時候，讓函式只要求它真正會改的欄位。借走的範圍變小，就能和 <code>name</code> 並存。',
          code: `
struct Player {
    name: String,
    score: u32,
}

fn add(score: &mut u32, points: u32) {
    *score += points;
}

impl Player {
    fn reward(&mut self) {
        let name = &self.name;
        add(&mut self.score, 5);
        println!("{name} 得到 {} 分", self.score);
    }
}

fn main() {
    let mut player = Player {
        name: String::from("gopher"),
        score: 0,
    };
    player.reward();
}
` },
      ],
    },

    guard: {
      steps: [
        { label: '重構前', mark: ['let text', 'page.output'], out: ['hi'], why: '<code>page</code> 是一般的 <code>&amp;mut Page</code>。借一個欄位來讀，改另一個欄位，沒有問題。',
          code: `
struct Page {
    text: String,
    output: String,
}

fn render(page: &mut Page) {
    let text = &page.text;
    page.output.push_str(text);
}

fn main() {
    let mut page = Page {
        text: String::from("hi"),
        output: String::new(),
    };
    render(&mut page);
    println!("{}", page.output);
}
` },
        { label: '改用 RefCell', mark: ['let text', 'page.output.push'], why: '裡面兩行一個字都沒改，卻編譯不過。因為 <code>borrow_mut()</code> 給你的不是 <code>&amp;mut Page</code>，而是一個<b>守衛</b>（<code>RefMut</code>）。每次寫 <code>page.欄位</code>，都要先向守衛借走<b>整個</b> <code>Page</code>。<code>MutexGuard</code> 也一樣。',
          error: { at: 'page.output.push', code: 'E0502', message: 'cannot borrow `page` as mutable because it is also borrowed as immutable' },
          code: `
use std::cell::RefCell;

struct Page {
    text: String,
    output: String,
}

fn render(page: &RefCell<Page>) {
    let mut page = page.borrow_mut();
    let text = &page.text;
    page.output.push_str(text);
}

fn main() {
    let page = RefCell::new(Page {
        text: String::from("hi"),
        output: String::new(),
    });
    render(&page);
    println!("{}", page.borrow().output);
}
` },
        { label: '修法：先換成參考', mark: ['let page = &mut'], out: ['hi'], why: '用 <code>&amp;mut *guard</code> 向守衛借<b>一次</b>，拿到真正的 <code>&amp;mut Page</code>。之後編譯器又能分清楚每個欄位了。',
          code: `
use std::cell::RefCell;

struct Page {
    text: String,
    output: String,
}

fn render(page: &RefCell<Page>) {
    let mut guard = page.borrow_mut();
    let page = &mut *guard;
    let text = &page.text;
    page.output.push_str(text);
}

fn main() {
    let page = RefCell::new(Page {
        text: String::from("hi"),
        output: String::new(),
    });
    render(&page);
    println!("{}", page.borrow().output);
}
` },
      ],
    },

    cache: {
      steps: [
        { label: '重構前', mark: ['if !cache', 'cache.insert', '&cache[key]'], out: ['GO', 'GO'], why: '先確認有沒有，沒有就放進去，最後再借出來。每一步的借用都很短。',
          code: `
use std::collections::HashMap;

fn lookup<'a>(cache: &'a mut HashMap<String, String>, key: &str) -> &'a String {
    if !cache.contains_key(key) {
        cache.insert(key.to_string(), key.to_uppercase());
    }
    &cache[key]
}

fn main() {
    let mut cache = HashMap::new();
    println!("{}", lookup(&mut cache, "go"));
    println!("{}", lookup(&mut cache, "go"));
}
` },
        { label: '少查一次', mark: ['if let Some', 'cache.insert'], why: '查兩次有點浪費，改成「找到就直接回傳」。邏輯完全正確，編譯器卻不接受：<code>value</code> 有可能被回傳出去，所以它認為這個借用要<b>一直活到函式結束</b>，連沒找到的那條路也算在內。這是目前編譯器的限制，不是你寫錯。',
          error: { at: 'cache.insert', code: 'E0502', message: 'cannot borrow `*cache` as mutable because it is also borrowed as immutable' },
          code: `
use std::collections::HashMap;

fn lookup<'a>(cache: &'a mut HashMap<String, String>, key: &str) -> &'a String {
    if let Some(value) = cache.get(key) {
        return value;
    }
    cache.insert(key.to_string(), key.to_uppercase());
    &cache[key]
}

fn main() {
    let mut cache = HashMap::new();
    println!("{}", lookup(&mut cache, "go"));
    println!("{}", lookup(&mut cache, "go"));
}
` },
        { label: '修法：entry', mark: ['cache', '.entry', '.or_insert_with'], out: ['GO', 'GO'], why: '<code>entry</code> 就是為這件事設計的：只查一次，沒有才計算並放進去，最後回傳參考。代價是每次都要建立 <code>String</code> 當 key。',
          code: `
use std::collections::HashMap;

fn lookup<'a>(cache: &'a mut HashMap<String, String>, key: &str) -> &'a String {
    cache
        .entry(key.to_string())
        .or_insert_with(|| key.to_uppercase())
}

fn main() {
    let mut cache = HashMap::new();
    println!("{}", lookup(&mut cache, "go"));
    println!("{}", lookup(&mut cache, "go"));
}
` },
      ],
    },

    iterator: {
      steps: [
        { label: '重構前', mark: ['let words'], out: ['3 個字：["a", "b", "c"]'], why: '<code>words</code> 是一個 <code>Vec</code>，東西都在裡面，要數幾次、印幾次都可以。',
          code: `
fn main() {
    let words: Vec<&str> = "a b c".split(' ').collect();
    let count = words.len();
    println!("{count} 個字：{words:?}");
}
` },
        { label: '拿掉 collect', mark: ['let words', 'let count', 'let rest'], why: '想省下一個 <code>Vec</code>，就把 <code>collect</code> 拿掉。現在 <code>words</code> 是迭代器，要數有幾個，就得<b>從頭走到尾</b>。走完就沒了，所以 <code>count()</code> 會把整個迭代器拿走。',
          error: { at: 'let rest', code: 'E0382', message: 'use of moved value: `words`' },
          code: `
fn main() {
    let words = "a b c".split(' ');
    let count = words.count();
    let rest: Vec<&str> = words.collect();
    println!("{count} 個字：{rest:?}");
}
` },
        { label: '修法：複製迭代器', mark: ['let count'], out: ['3 個字：["a", "b", "c"]'], why: '<code>split</code> 的迭代器只記得走到哪裡，複製很便宜。數的是複製品，原本的還在起點。代價是整段文字要走兩次。',
          code: `
fn main() {
    let words = "a b c".split(' ');
    let count = words.clone().count();
    let rest: Vec<&str> = words.collect();
    println!("{count} 個字：{rest:?}");
}
` },
        { label: '修法：留著 Vec', mark: ['let words'], out: ['3 個字：["a", "b", "c"]'], why: '會用到兩次以上，就老實收集起來。這裡的 <code>Vec</code> 只存參考，沒有複製文字，成本很低。<b>原本的寫法其實就是對的。</b>',
          code: `
fn main() {
    let words: Vec<&str> = "a b c".split(' ').collect();
    println!("{} 個字：{words:?}", words.len());
}
` },
      ],
    },
  };

  for (const { steps } of Object.values(CASES)) {
    for (const step of steps) {
      step.program = program(step.code);
      step.lines = step.program.trimEnd().split('\n');
      // 有定義和呼叫兩處時，錯誤在呼叫那一行，也就是最後出現的那一行。
      if (step.error) step.error.line = step.lines.findLastIndex(line => line.trim().startsWith(step.error.at));
    }
  }
  /** 和前一步相比，新增或改過的行號。 */
  const changed = (before, after) => after.flatMap((line, i) => line.trim() && !before.includes(line) ? [i] : []);

  return { CASES, changed };
})();
