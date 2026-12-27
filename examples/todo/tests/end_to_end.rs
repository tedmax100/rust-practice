//! 從按鍵一路走到資料庫：真的啟動伺服器，再用終端機介面的狀態和用戶端操作它。

use ratatui::crossterm::event::{KeyCode, KeyEvent};
use sqlx::SqlitePool;
use todo::app::{App, Mode, Step};
use todo::client::{Client, Request};
use todo::{api, store::Store};
use tokio::net::TcpListener;
use tokio::task;

/// 依序按下按鍵，需要送出請求時就真的送出。
fn press(app: &mut App, client: &Client, keys: &[KeyCode]) {
    for key in keys {
        if let Step::Send(request) = app.on_key(KeyEvent::from(*key)) {
            app.finish(client.send(&request));
        }
    }
}

fn type_title(app: &mut App, client: &Client, title: &str) {
    press(app, client, &[KeyCode::Char('a')]);
    let letters: Vec<KeyCode> = title.chars().map(KeyCode::Char).collect();
    press(app, client, &letters);
    press(app, client, &[KeyCode::Enter]);
}

#[sqlx::test]
async fn keys_reach_the_database(pool: SqlitePool) {
    let store = Store::new(pool);
    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .expect("有可用的 port");
    let address = listener.local_addr().expect("已經綁定");
    let app = api::router(store.clone());
    tokio::spawn(async move { axum::serve(listener, app).await });

    let session = task::spawn_blocking(move || {
        let client = Client::new(&format!("http://{address}/"));
        let mut app = App::default();
        app.finish(client.send(&Request::Refresh));

        type_title(&mut app, &client, "買牛奶");
        type_title(&mut app, &client, "寫 Rust");
        // 完成第一項，刪除第二項。
        press(
            &mut app,
            &client,
            &[KeyCode::Char(' '), KeyCode::Down, KeyCode::Char('d')],
        );
        assert_eq!(app.error(), None);

        // 空白標題被伺服器拒絕，畫面留在輸入模式並顯示原因。
        type_title(&mut app, &client, "  ");
        assert_eq!(app.error(), Some("標題不能是空白"));
        assert_eq!(app.mode(), &Mode::Typing(String::from("  ")));
        app.todos().to_vec()
    });
    let on_screen = session.await.expect("操作過程沒有 panic");

    assert_eq!(on_screen.len(), 1);
    assert!(on_screen[0].done && on_screen[0].title == "買牛奶");
    assert_eq!(store.list().await.expect("可以查詢"), on_screen);
}

#[test]
fn unreachable_server_is_reported() {
    // port 1 沒有服務在監聽。
    let client = Client::new("http://127.0.0.1:1");
    let mut app = App::default();
    app.finish(client.send(&Request::Refresh));
    assert!(app
        .error()
        .is_some_and(|error| error.starts_with("無法連到伺服器")));
}
