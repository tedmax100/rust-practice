//! 只新增 migration、沒有改 Rust 程式時，也要重新編譯，否則 `sqlx::migrate!` 會漏掉它。

fn main() {
    println!("cargo:rerun-if-changed=migrations");
}
