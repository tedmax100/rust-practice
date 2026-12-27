//! 直接呼叫路由，不開網路連線。`#[sqlx::test]` 會為每個測試建立獨立的資料庫。

use axum::body::{self, Body};
use axum::http::{header, Request, StatusCode};
use axum::Router;
use serde_json::{json, Value};
use sqlx::SqlitePool;
use todo::{api, store::Store};
use tower::ServiceExt;

async fn call(app: &Router, method: &str, uri: &str, body: Option<Value>) -> (StatusCode, Value) {
    let request = Request::builder().method(method).uri(uri);
    let request = match body {
        Some(json) => request
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(json.to_string())),
        None => request.body(Body::empty()),
    };
    let response = app
        .clone()
        .oneshot(request.expect("請求合法"))
        .await
        .expect("路由不會失敗");
    let status = response.status();
    let bytes = body::to_bytes(response.into_body(), 1 << 20)
        .await
        .expect("可以讀取內容");
    (
        status,
        serde_json::from_slice(&bytes).unwrap_or(Value::Null),
    )
}

#[sqlx::test]
async fn create_complete_and_delete(pool: SqlitePool) {
    let app = api::router(Store::new(pool));
    let new = json!({"title": "  買牛奶 "});
    let (status, todo) = call(&app, "POST", "/todos", Some(new)).await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(todo, json!({"id": 1, "title": "買牛奶", "done": false}));

    let (status, todo) = call(&app, "PATCH", "/todos/1", Some(json!({"done": true}))).await;
    assert_eq!((status, &todo["done"]), (StatusCode::OK, &json!(true)));
    let (_, list) = call(&app, "GET", "/todos", None).await;
    assert_eq!(list, json!([todo]));

    let (status, _) = call(&app, "DELETE", "/todos/1", None).await;
    assert_eq!(status, StatusCode::NO_CONTENT);
    assert_eq!(call(&app, "GET", "/todos", None).await.1, json!([]));

    // 刪除後的 id 不會重複使用。
    let (_, todo) = call(&app, "POST", "/todos", Some(json!({"title": "下一個"}))).await;
    assert_eq!(todo["id"], json!(2));
}

#[sqlx::test]
async fn invalid_input_is_rejected(pool: SqlitePool) {
    let app = api::router(Store::new(pool));
    for title in [String::from("   "), "字".repeat(101)] {
        let (status, body) = call(&app, "POST", "/todos", Some(json!({"title": title}))).await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
        assert!(body["error"].is_string());
    }
    let (status, _) = call(&app, "POST", "/todos", Some(json!({"name": "x"}))).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    let (status, _) = call(&app, "DELETE", "/todos/abc", None).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(call(&app, "GET", "/todos", None).await.1, json!([]));
}

#[sqlx::test]
async fn missing_todo_is_404(pool: SqlitePool) {
    let app = api::router(Store::new(pool));
    let (status, _) = call(&app, "PATCH", "/todos/9", Some(json!({"done": true}))).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    let (status, body) = call(&app, "DELETE", "/todos/9", None).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body, json!({"error": "找不到這個項目"}));
}

#[sqlx::test]
async fn sql_in_a_title_is_just_text(pool: SqlitePool) {
    let app = api::router(Store::new(pool));
    let title = "x'); DROP TABLE todos; --";
    let (status, todo) = call(&app, "POST", "/todos", Some(json!({"title": title}))).await;
    assert_eq!(
        (status, &todo["title"]),
        (StatusCode::CREATED, &json!(title))
    );
    assert_eq!(call(&app, "GET", "/todos", None).await.1, json!([todo]));
}
