# Rust Practice & Codelabs

[![Deploy Codelabs to GitHub Pages](https://github.com/tedmax100/rust-practice/actions/workflows/deploy-codelabs.yml/badge.svg)](https://github.com/tedmax100/rust-practice/actions/workflows/deploy-codelabs.yml)
[![Security](https://github.com/tedmax100/rust-practice/actions/workflows/security.yml/badge.svg)](https://github.com/tedmax100/rust-practice/actions/workflows/security.yml)

Rust 實戰與進階教學系列，所有教學範例皆嚴格遵循 [Google Rust Style Guide](https://google.github.io/styleguide/rustguide.html)，並透過 CI 進行自動化格式檢查、靜態分析（Clippy）與單元測試。

---

## 🌐 線上閱讀（GitHub Pages）

教學網站已部署至 GitHub Pages，支援深淺色主題切換與程式碼語法高亮：

🔗 **教學網站首頁入口**：[https://tedmax100.github.io/rust-practice/](https://tedmax100.github.io/rust-practice/)

### 📚 教學課程清單與直達連結

| 課程 | 說明 | 直達連結 |
|---|---|---|
| **Rust 入門：從第一行就寫對** | 對照 Google Rust Style Guide，養成良好慣用法。涵蓋變數、所有權、字串、struct/enum、模式匹配、錯誤處理、集合、trait、閉包與測試文件。 | [進入課程 ➔](https://tedmax100.github.io/rust-practice/rust-style-basics/) |
| **從零寫完一個命令列工具** | 第一個完整的程式：讀參數、讀檔、解析、統計、錯誤處理與測試，每一步都附 Go 對照。 | [進入課程 ➔](https://tedmax100.github.io/rust-practice/rust-cli-tool/) |
| **Rust 互動圖解** | 十四張可以動手玩的圖，涵蓋所有權、字串、溢位、格式化、迭代器、閉包、async、泛型、Drop 與效能，也嵌在各課程的對應章節。 | [開啟互動頁 ➔](https://tedmax100.github.io/rust-practice/diagrams/) |
| **作用域互動圖解** | 用 Go 的角度學 Rust 作用域：遮蔽、`defer` 與 `Drop`、參考能不能帶出大括號、`pub` 的界線。 | [開啟互動頁 ➔](https://tedmax100.github.io/rust-practice/scope/) |
| **生命週期互動圖解** | `'a` 只回答一個問題：這個參考借自誰。切換簽名看參考能用到哪一行，再做六題小測驗。 | [開啟互動頁 ➔](https://tedmax100.github.io/rust-practice/lifetimes/) |
| **智慧指標互動圖解** | `Box`、`Rc`、`RefCell`、`Arc`、`Mutex` 該選哪一個：回答三個問題，再故意選錯看編譯器怎麼說。 | [開啟互動頁 ➔](https://tedmax100.github.io/rust-practice/pointers/) |
| **重構後編譯不過** | 四個「邏輯沒變卻編譯不過」的案例，一步一步切換重構前、出錯和修正後。 | [開啟互動頁 ➔](https://tedmax100.github.io/rust-practice/refactor/) |
| **&mut 互動圖解** | 為什麼編譯器說「不能同時借用」：調換程式順序、切開 slice、選擇借哪個欄位，看每個借用活多久，附 Go 對照。 | [開啟互動頁 ➔](https://tedmax100.github.io/rust-practice/mut-borrow/) |
| **Go 開發者學 Rust：從 go mod 到 Cargo** | 給熟悉 Go 的開發者：用 go mod、interface、goroutine 視角切入 Rust，全範例附 Go 對照。 | [進入課程 ➔](https://tedmax100.github.io/rust-practice/rust-for-gophers/) |
| **Go 開發者學 Rust 泛型：從 GC shape 到單態化** | 用 Go 泛型當對照：trait bound、記憶體佈局、字典與單態化的差別，以及何時用泛型、何時用 `dyn`。 | [進入課程 ➔](https://tedmax100.github.io/rust-practice/rust-generics-for-gophers/) |
| **讀懂真實 Rust 專案：prometheus.rs 的所有權設計** | 從真實程式碼學四種所有權設計：Drop 自動收尾、生命週期與零拷貝解析、錯誤型別、trait 接縫，附 Go 對照與原始碼閱讀路線。 | [進入課程 ➔](https://tedmax100.github.io/rust-practice/rust-ownership-design/) |
| **ES384 互動圖解** | 動手玩懂 SHA-384、P-384 曲線與 ECDSA：翻轉位元、拖曳曲線上的點、算出重複使用 k 的私鑰，再攻擊 JWT 驗證端。 | [開啟互動頁 ➔](https://tedmax100.github.io/rust-practice/es384/) |
| **ES384 實戰：用 Rust 打造零信任架構的 JWT 驗證** | OWASP 建議淘汰 P-256 之後：看懂 ES384、用 RFC 6979 與 Wycheproof 向量檢查實作、擋下 JWT 攻擊，並從 ES256 安全遷移。 | [進入課程 ➔](https://tedmax100.github.io/rust-practice/rust-es384-jwt/) |
| **安全的代價：揭秘 Rust 效能（一）** | 探討記憶體安全代價、動態邊界檢查與自動向量化瓶頸，以及零 unsafe 榨乾 CPU 的五大實戰技巧。 | [進入課程 ➔](https://tedmax100.github.io/rust-practice/rust-performance-safety/) |
| **Rust 效能提升技巧與慣用法（二）** | 寫出編譯器最愛的零成本抽象：迭代器消除邊界檢查、裸切片別名分析、Buffer 重用與結構體記憶體重排。 | [進入課程 ➔](https://tedmax100.github.io/rust-practice/rust-performance-idioms/) |

### 🧪 可以直接執行的範例

| 範例 | 內容 |
|---|---|
| [`examples/logstat`](examples/logstat) | 統計記錄檔狀態碼的命令列工具，只用標準函式庫，適合當第一個練習專案 |
| [`examples/todo`](examples/todo) | 待辦清單：axum + SQLx 的 Web API，加上 Ratatui 終端機介面 |
| [`examples/async-tokio`](examples/async-tokio) | tokio 的並發模式，對照 goroutine 與 channel |
| [`examples/es384-jwt`](examples/es384-jwt)、[`examples/es384-jwt-go`](examples/es384-jwt-go) | ES384 JWT 的簽發與驗證，Rust 與 Go 版本 |

---

## 🛠 專案特色

- **零違規保證**：每一段教學範例代碼均在 CI 中透過 `rustfmt`、`clippy-driver -D warnings` 與 `rustc --test` 自動測試。
- **Google Codelabs 體驗**：使用 Google 官方 `claat` 工具建置步驟式教學網站，並套用 DevSite 現代化主題與程式碼複製擴充。
- **直接在頁面上執行**：完整的 Rust 範例都能在瀏覽器裡編輯、執行、跑測試，由官方的 Rust Playground 編譯。
- **互動圖經過驗證**：圖上的答案在建置時和真正的 `rustc`、`go` 比對。邊界檢查與泛型份數另外用 `node scripts/check_diagrams.mjs --codegen` 測量。
- **供應鏈安全**：內建 `cargo audit`、`cargo deny` 與 `cargo machete`，自動防範有漏洞或未經授權的相依套件。
- **跨平台建置與容器化**：支援 Linux（glibc / musl）、macOS（Apple Silicon）、Windows 跨平台二進位檔案產出，並附極簡 Scratch / Distroless Dockerfile。

---

## 💻 本機開發與預覽

### 1. 環境需求

- Rust 1.86+ 工具鏈（含 `rustfmt`、`clippy`）
- Python 3
- Node.js 22+（檢查互動頁）
- [claat (Google Codelabs CLI)](https://github.com/googlecodelabs/tools)

### 2. 本機建置教學站

```bash
# 建置教學網站（含 Callout lint、Snippet 測試與 claat 匯出）
./scripts/build_site.sh
```

### 3. 本機預覽

```bash
# 預設啟動於 http://localhost:8088
./scripts/serve.sh
```

### 4. 執行專案風格與測試檢查

```bash
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```
