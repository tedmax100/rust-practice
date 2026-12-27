//! 把 [`App`] 畫到終端機。每次都重畫整個畫面，Ratatui 只會送出有變動的部分。

use ratatui::layout::{Constraint, Layout, Position, Rect};
use ratatui::style::{Color, Modifier, Style};
use ratatui::text::Line;
use ratatui::widgets::{Block, List, ListItem, Paragraph};
use ratatui::Frame;

use crate::app::{App, Mode};
use crate::todo::Todo;

const BROWSE_HELP: &str = "↑↓ 移動  空白鍵 完成  a 新增  d 刪除  r 重新整理  q 離開";
const TYPING_HELP: &str = "Enter 新增  Esc 取消";

/// 畫出整個畫面。
pub fn draw(frame: &mut Frame, app: &mut App) {
    let input_height = match app.mode() {
        Mode::Browse => 0,
        Mode::Typing(_) => 3,
    };
    let [list, input, status] = Layout::vertical([
        Constraint::Min(3),
        Constraint::Length(input_height),
        Constraint::Length(1),
    ])
    .areas(frame.area());

    draw_list(frame, app, list);
    if let Mode::Typing(title) = app.mode() {
        draw_input(frame, title, input);
    }
    draw_status(frame, app, status);
}

fn draw_list(frame: &mut Frame, app: &mut App, area: Rect) {
    let (todos, state) = app.list_parts();
    let done = todos.iter().filter(|todo| todo.done).count();
    let title = format!(" 待辦清單：完成 {done} / {} ", todos.len());
    let items: Vec<ListItem> = todos.iter().map(item).collect();
    let list = List::new(items)
        .block(Block::bordered().title(title))
        .highlight_symbol("> ")
        .highlight_style(Style::new().add_modifier(Modifier::BOLD));
    frame.render_stateful_widget(list, area, state);
}

fn item(todo: &Todo) -> ListItem<'_> {
    if todo.done {
        ListItem::new(format!("[x] {}", todo.title)).style(Color::DarkGray)
    } else {
        ListItem::new(format!("[ ] {}", todo.title))
    }
}

fn draw_input(frame: &mut Frame, title: &str, area: Rect) {
    let block = Block::bordered().title(" 新項目 ");
    let inner = block.inner(area);
    // 中文字佔兩格，所以用顯示寬度計算游標位置，不能用字數。
    let width = u16::try_from(Line::from(title).width()).unwrap_or(u16::MAX);
    // 文字比輸入框長時往左捲，讓游標保持在框內。
    let scroll = width.saturating_sub(inner.width.saturating_sub(1));
    frame.render_widget(Paragraph::new(title).scroll((0, scroll)).block(block), area);
    frame.set_cursor_position(Position::new(inner.x + width - scroll, inner.y));
}

fn draw_status(frame: &mut Frame, app: &App, area: Rect) {
    let line = match (app.error(), app.mode()) {
        (Some(error), _) => Line::styled(error, Color::Red),
        (None, Mode::Browse) => Line::from(BROWSE_HELP),
        (None, Mode::Typing(_)) => Line::from(TYPING_HELP),
    };
    frame.render_widget(line, area);
}

#[cfg(test)]
mod tests {
    use ratatui::backend::TestBackend;
    use ratatui::crossterm::event::{KeyCode, KeyEvent};
    use ratatui::Terminal;

    use super::*;
    use crate::client::ClientError;

    /// 畫到記憶體，回傳每一列的文字與游標位置。中文字佔的第二格是空白，先去掉。
    fn render(app: &mut App, width: u16) -> (String, Position) {
        let mut terminal = Terminal::new(TestBackend::new(width, 9)).expect("記憶體終端機");
        terminal.draw(|frame| draw(frame, app)).expect("可以繪製");
        let screen = terminal.backend().to_string().replace(' ', "");
        let cursor = terminal.get_cursor_position().expect("有游標");
        (screen, cursor)
    }

    fn sample() -> App {
        let mut app = App::default();
        let todos = [(1, "買牛奶", true), (2, "寫 Rust", false)];
        app.finish(Ok(todos
            .map(|(id, title, done)| Todo {
                id,
                title: title.to_owned(),
                done,
            })
            .to_vec()));
        app
    }

    #[test]
    fn shows_progress_selection_and_help() {
        let (screen, _) = render(&mut sample(), 70);
        for expected in ["完成1/2", ">[x]買牛奶", "[]寫Rust", "a新增"] {
            assert!(screen.contains(expected), "少了 {expected}：\n{screen}");
        }
    }

    #[test]
    fn cursor_follows_the_display_width() {
        let mut app = sample();
        app.on_key(KeyEvent::from(KeyCode::Char('a')));
        for letter in "買x".chars() {
            app.on_key(KeyEvent::from(KeyCode::Char(letter)));
        }
        // 左框線 1 格 + 「買」2 格 + 「x」1 格。
        assert_eq!(render(&mut app, 70).1.x, 4);
        for _ in 0..50 {
            app.on_key(KeyEvent::from(KeyCode::Char('字')));
        }
        assert_eq!(render(&mut app, 20).1.x, 18, "游標不能跑出輸入框");
    }

    #[test]
    fn error_replaces_the_help_line() {
        let mut app = sample();
        app.finish(Err(ClientError::Rejected(String::from("找不到這個項目"))));
        let (screen, _) = render(&mut app, 70);
        assert!(screen.contains("找不到這個項目") && !screen.contains("a新增"));
    }
}
