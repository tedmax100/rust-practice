//! 待辦清單的終端機介面：先啟動伺服器，再執行 `cargo run --bin tui`。

use std::env;
use std::io;

use ratatui::crossterm::event::{self, Event};
use ratatui::DefaultTerminal;
use todo::app::{App, Step};
use todo::client::{Client, Request};
use todo::ui;

fn main() -> io::Result<()> {
    let url = env::var("TODO_URL").unwrap_or_else(|_| String::from("http://127.0.0.1:3000"));
    let client = Client::new(&url);
    let mut app = App::default();
    app.finish(client.send(&Request::Refresh));
    // `ratatui::run` 會在離開或 panic 時還原終端機。
    ratatui::run(|terminal| run(terminal, &mut app, &client))
}

/// 主迴圈：畫面 → 按鍵 → 更新狀態。
fn run(terminal: &mut DefaultTerminal, app: &mut App, client: &Client) -> io::Result<()> {
    loop {
        terminal.draw(|frame| ui::draw(frame, app))?;
        let Event::Key(key) = event::read()? else {
            continue;
        };
        match app.on_key(key) {
            Step::Continue => {}
            Step::Quit => return Ok(()),
            // 同步等待回應，最多 3 秒。連本機時感覺不到；要連遠端，可改用執行緒加 channel。
            Step::Send(request) => app.finish(client.send(&request)),
        }
    }
}
