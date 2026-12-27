//! 資料庫存取。`query!` 系列巨集會在編譯時檢查 SQL 的語法、欄位與型別。

use std::path::Path;

use sqlx::sqlite::{SqliteConnectOptions, SqlitePool};

use crate::todo::{Title, Todo};

/// 待辦項目的儲存庫。複製的成本很低，內部共用同一個連線池。
#[derive(Debug, Clone)]
pub struct Store {
    pool: SqlitePool,
}

impl Store {
    /// 使用已經建好資料表的連線池。
    pub fn new(pool: SqlitePool) -> Self {
        Self { pool }
    }

    /// 開啟 SQLite 檔案，不存在就建立，並執行尚未套用的 migration。
    ///
    /// # Errors
    ///
    /// 檔案無法開啟，或 migration 失敗時回傳錯誤。
    pub async fn open(path: &Path) -> Result<Self, sqlx::Error> {
        let options = SqliteConnectOptions::new()
            .filename(path)
            .create_if_missing(true);
        let pool = SqlitePool::connect_with(options).await?;
        sqlx::migrate!().run(&pool).await?;
        Ok(Self::new(pool))
    }

    /// 依建立順序列出全部項目。
    ///
    /// # Errors
    ///
    /// 資料庫查詢失敗時回傳錯誤。
    pub async fn list(&self) -> Result<Vec<Todo>, sqlx::Error> {
        sqlx::query_as!(Todo, "SELECT id, title, done FROM todos ORDER BY id")
            .fetch_all(&self.pool)
            .await
    }

    /// 新增一個項目。
    ///
    /// # Errors
    ///
    /// 資料庫寫入失敗時回傳錯誤。
    pub async fn add(&self, title: &Title) -> Result<Todo, sqlx::Error> {
        let title = title.as_str();
        // 用 `?` 帶入參數，不要自己拼 SQL 字串，才不會有 SQL injection。
        sqlx::query_as!(
            Todo,
            "INSERT INTO todos (title) VALUES (?) RETURNING id, title, done",
            title
        )
        .fetch_one(&self.pool)
        .await
    }

    /// 設定是否完成。找不到這個 `id` 就回傳 `None`。
    ///
    /// # Errors
    ///
    /// 資料庫寫入失敗時回傳錯誤。
    pub async fn set_done(&self, id: i64, done: bool) -> Result<Option<Todo>, sqlx::Error> {
        sqlx::query_as!(
            Todo,
            "UPDATE todos SET done = ? WHERE id = ? RETURNING id, title, done",
            done,
            id
        )
        .fetch_optional(&self.pool)
        .await
    }

    /// 刪除一個項目，回傳是否真的刪到東西。
    ///
    /// # Errors
    ///
    /// 資料庫寫入失敗時回傳錯誤。
    pub async fn delete(&self, id: i64) -> Result<bool, sqlx::Error> {
        let result = sqlx::query!("DELETE FROM todos WHERE id = ?", id)
            .execute(&self.pool)
            .await?;
        Ok(result.rows_affected() > 0)
    }
}
