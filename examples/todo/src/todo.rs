//! 伺服器與終端機介面共用的資料型別。

use std::error;
use std::fmt;

use serde::{Deserialize, Serialize};

/// 一個待辦項目。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Todo {
    pub id: i64,
    pub title: String,
    pub done: bool,
}

/// `POST /todos` 的內容。
#[derive(Debug, Serialize, Deserialize)]
pub struct NewTodo {
    pub title: String,
}

/// `PATCH /todos/{id}` 的內容。
#[derive(Debug, Serialize, Deserialize)]
pub struct SetDone {
    pub done: bool,
}

/// 失敗時的回應內容。
#[derive(Debug, Serialize, Deserialize)]
pub struct ErrorBody {
    pub error: String,
}

/// 檢查過的標題。拿得到這個型別，就代表內容合法，後面不必再檢查。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Title(String);

impl Title {
    /// 標題最多幾個字元。
    pub const MAX_CHARS: usize = 100;

    /// 去掉前後空白並檢查長度。
    ///
    /// # Errors
    ///
    /// 沒有內容或超過 [`Self::MAX_CHARS`] 時回傳錯誤。
    pub fn parse(text: &str) -> Result<Self, InvalidTitle> {
        let text = text.trim();
        if text.is_empty() {
            return Err(InvalidTitle::Empty);
        }
        if text.chars().count() > Self::MAX_CHARS {
            return Err(InvalidTitle::TooLong);
        }
        Ok(Self(text.to_owned()))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// 標題不合法的原因。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum InvalidTitle {
    Empty,
    TooLong,
}

impl fmt::Display for InvalidTitle {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Empty => f.write_str("標題不能是空白"),
            Self::TooLong => write!(f, "標題最多 {} 個字", Title::MAX_CHARS),
        }
    }
}

impl error::Error for InvalidTitle {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn title_is_trimmed_and_checked() {
        assert_eq!(
            Title::parse("  買牛奶 ").as_ref().map(Title::as_str),
            Ok("買牛奶")
        );
        assert_eq!(Title::parse(" \n"), Err(InvalidTitle::Empty));
        // 以字元計算，不是 bytes：100 個中文字是 300 bytes，但仍然合法。
        assert!(Title::parse(&"字".repeat(100)).is_ok());
        assert_eq!(Title::parse(&"字".repeat(101)), Err(InvalidTitle::TooLong));
    }
}
