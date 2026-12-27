//! Web API。handler 需要什麼就寫在參數裡，由 axum 從請求中取出。

use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, patch};
use axum::{Json, Router};

use crate::store::Store;
use crate::todo::{ErrorBody, InvalidTitle, NewTodo, SetDone, Title, Todo};

/// 建立路由。
pub fn router(store: Store) -> Router {
    Router::new()
        .route("/todos", get(list).post(add))
        .route("/todos/{id}", patch(set_done).delete(remove))
        .with_state(store)
}

async fn list(State(store): State<Store>) -> Result<Json<Vec<Todo>>, ApiError> {
    Ok(Json(store.list().await?))
}

async fn add(
    State(store): State<Store>,
    Json(new): Json<NewTodo>,
) -> Result<(StatusCode, Json<Todo>), ApiError> {
    let title = Title::parse(&new.title)?;
    Ok((StatusCode::CREATED, Json(store.add(&title).await?)))
}

async fn set_done(
    State(store): State<Store>,
    Path(id): Path<i64>,
    Json(change): Json<SetDone>,
) -> Result<Json<Todo>, ApiError> {
    let todo = store.set_done(id, change.done).await?;
    todo.map(Json).ok_or(ApiError::NotFound)
}

async fn remove(State(store): State<Store>, Path(id): Path<i64>) -> Result<StatusCode, ApiError> {
    if store.delete(id).await? {
        Ok(StatusCode::NO_CONTENT)
    } else {
        Err(ApiError::NotFound)
    }
}

/// handler 可能的失敗。`?` 會透過 `From` 自動轉換，再由 `IntoResponse` 決定狀態碼。
#[derive(Debug)]
enum ApiError {
    InvalidTitle(InvalidTitle),
    NotFound,
    Database(sqlx::Error),
}

impl From<InvalidTitle> for ApiError {
    fn from(reason: InvalidTitle) -> Self {
        Self::InvalidTitle(reason)
    }
}

impl From<sqlx::Error> for ApiError {
    fn from(cause: sqlx::Error) -> Self {
        Self::Database(cause)
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, error) = match self {
            Self::InvalidTitle(reason) => (StatusCode::UNPROCESSABLE_ENTITY, reason.to_string()),
            Self::NotFound => (StatusCode::NOT_FOUND, String::from("找不到這個項目")),
            Self::Database(cause) => {
                // 細節只寫進伺服器的紀錄，不回傳給使用者。
                eprintln!("資料庫錯誤：{cause}");
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    String::from("伺服器內部錯誤"),
                )
            }
        };
        (status, Json(ErrorBody { error })).into_response()
    }
}
