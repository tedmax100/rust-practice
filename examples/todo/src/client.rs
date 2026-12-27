//! 呼叫 Web API 的 HTTP 用戶端。

use std::error;
use std::fmt;
use std::time::Duration;

use ureq::http::Response;
use ureq::{Agent, Body};

use crate::todo::{ErrorBody, NewTodo, SetDone, Todo};

const TIMEOUT: Duration = Duration::from_secs(3);

/// 終端機介面想請伺服器做的事。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Request {
    Refresh,
    Add { title: String },
    SetDone { id: i64, done: bool },
    Delete { id: i64 },
}

/// 請求失敗的原因。
#[derive(Debug)]
pub enum ClientError {
    /// 連不上、逾時，或回應的格式不對。
    Http(ureq::Error),
    /// 伺服器拒絕了請求。
    Rejected(String),
}

impl fmt::Display for ClientError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Http(cause) => write!(f, "無法連到伺服器：{cause}"),
            Self::Rejected(reason) => f.write_str(reason),
        }
    }
}

impl error::Error for ClientError {}

impl From<ureq::Error> for ClientError {
    fn from(cause: ureq::Error) -> Self {
        Self::Http(cause)
    }
}

/// 連到一個待辦清單伺服器。
#[derive(Debug, Clone)]
pub struct Client {
    agent: Agent,
    todos_url: String,
}

impl Client {
    pub fn new(base_url: &str) -> Self {
        let config = Agent::config_builder()
            .timeout_global(Some(TIMEOUT))
            // 4xx、5xx 由 `check` 處理，才讀得到伺服器說明的原因。
            .http_status_as_error(false)
            .build();
        Self {
            agent: config.into(),
            todos_url: format!("{}/todos", base_url.trim_end_matches('/')),
        }
    }

    /// 執行一個請求，再取回最新的清單。
    ///
    /// # Errors
    ///
    /// 連不上伺服器，或伺服器拒絕請求時回傳錯誤。
    pub fn send(&self, request: &Request) -> Result<Vec<Todo>, ClientError> {
        let url = &self.todos_url;
        match request {
            Request::Refresh => {}
            Request::Add { title } => {
                let title = title.clone();
                check(self.agent.post(url).send_json(NewTodo { title })?)?;
            }
            Request::SetDone { id, done } => {
                let change = SetDone { done: *done };
                check(self.agent.patch(format!("{url}/{id}")).send_json(change)?)?;
            }
            Request::Delete { id } => {
                check(self.agent.delete(format!("{url}/{id}")).call()?)?;
            }
        }
        let mut response = check(self.agent.get(url).call()?)?;
        Ok(response.body_mut().read_json()?)
    }
}

fn check(mut response: Response<Body>) -> Result<Response<Body>, ClientError> {
    let status = response.status();
    if status.is_success() {
        return Ok(response);
    }
    let reason = match response.body_mut().read_json::<ErrorBody>() {
        Ok(body) => body.error,
        Err(_) => format!("伺服器回應 {status}"),
    };
    Err(ClientError::Rejected(reason))
}
