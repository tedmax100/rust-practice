//! 待辦清單伺服器：`cargo run --bin server`。

use std::env;
use std::error::Error;
use std::path::Path;

use todo::{api, store::Store};
use tokio::net::TcpListener;
use tokio::signal;

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
    let path = env::var("TODO_DB").unwrap_or_else(|_| String::from("todo.db"));
    // 這個範例沒有登入機制，所以預設只接受本機連線。
    let address = env::var("TODO_ADDR").unwrap_or_else(|_| String::from("127.0.0.1:3000"));

    let store = Store::open(Path::new(&path)).await?;
    let listener = TcpListener::bind(&address).await?;
    println!("http://{}（資料庫：{path}）", listener.local_addr()?);
    axum::serve(listener, api::router(store))
        .with_graceful_shutdown(async {
            // 等到 Ctrl+C，或是無法監聽訊號時，就停止接受新連線。
            let _ = signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}
