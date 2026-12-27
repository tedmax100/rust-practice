# 待辦清單：axum + SQLx + Ratatui

一個 Web API，加上操作它的終端機介面。資料存在 SQLite，不用另外安裝資料庫。

```text
┌ 待辦清單：完成 1 / 3 ──────────────────────────────────┐
│  [ ] 買牛奶                                            │
│  [x] 寫 Rust 教學                                      │
│> [ ] 倒垃圾                                            │
└────────────────────────────────────────────────────────┘
↑↓ 移動  空白鍵 完成  a 新增  d 刪除  r 重新整理  q 離開
```

## 執行

需要 Rust 1.94 以上。開兩個終端機：

```bash
cargo run --bin server   # http://127.0.0.1:3000，資料存在 todo.db
cargo run --bin tui
```

也可以直接呼叫 API：

```bash
curl http://127.0.0.1:3000/todos
curl -X POST http://127.0.0.1:3000/todos -H 'content-type: application/json' -d '{"title":"買牛奶"}'
curl -X PATCH http://127.0.0.1:3000/todos/1 -H 'content-type: application/json' -d '{"done":true}'
curl -X DELETE http://127.0.0.1:3000/todos/1
```

| 環境變數 | 預設值 | 用途 |
|---|---|---|
| `TODO_ADDR` | `127.0.0.1:3000` | 伺服器監聽的位址 |
| `TODO_DB` | `todo.db` | SQLite 檔案 |
| `TODO_URL` | `http://127.0.0.1:3000` | 終端機介面要連的伺服器 |

這個範例沒有登入機制，請不要把 `TODO_ADDR` 改成對外開放的位址。

## 從哪裡開始讀

| 檔案 | 內容 | 值得看的地方 |
|---|---|---|
| `src/todo.rs` | 共用的資料型別 | `Title` 用 newtype 保證內容檢查過 |
| `src/store.rs` | 資料庫 | `query_as!` 在編譯時檢查 SQL |
| `src/api.rs` | Web API | `ApiError` 搭配 `?`，錯誤自動變成狀態碼 |
| `src/client.rs` | HTTP 用戶端 | `Request` 用 enum 列出所有能做的事 |
| `src/app.rs` | 介面的狀態 | 不碰終端機和網路，所以好測試 |
| `src/ui.rs` | 畫面 | 每次重畫整個畫面，由狀態決定長相 |

資料的流向：

```text
按鍵 → App::on_key → Request → Client → axum → Store → SQLite
畫面 ← ui::draw ← App::finish ←────── 最新的清單 ←──────┘
```

## 測試

```bash
cargo test
```

`tests/api.rs` 直接呼叫路由；`tests/end_to_end.rs` 會啟動真的伺服器，從按鍵一路測到資料庫。

## 修改 SQL 或資料表之後

`query!` 系列巨集需要知道資料表的結構。`.sqlx/` 存了檢查結果，所以平常編譯不需要資料庫。改了 SQL 或 `migrations/` 之後，要重新產生：

```bash
cargo install sqlx-cli --no-default-features --features sqlite   # 只需要一次
export DATABASE_URL=sqlite:dev.db
cargo sqlx database setup
cargo sqlx prepare
```

設了 `DATABASE_URL` 之後，欄位打錯字會直接無法編譯：

```text
error: error returned from database: (code: 1) no such column: titel
```
