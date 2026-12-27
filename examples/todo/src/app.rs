//! 終端機介面的狀態。這裡不碰終端機和網路，所以可以直接測試。

use ratatui::crossterm::event::{KeyCode, KeyEvent, KeyEventKind, KeyModifiers};
use ratatui::widgets::ListState;

use crate::client::{ClientError, Request};
use crate::todo::Todo;

/// 現在按鍵要用來做什麼。
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub enum Mode {
    /// 瀏覽清單，按鍵是指令。
    #[default]
    Browse,
    /// 正在輸入新項目的標題。
    Typing(String),
}

/// 處理完一個按鍵之後，主迴圈該做的事。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Step {
    Continue,
    Quit,
    Send(Request),
}

/// 畫面需要的所有資料。
#[derive(Debug, Default)]
pub struct App {
    todos: Vec<Todo>,
    mode: Mode,
    error: Option<String>,
    /// 選取的位置與捲動量，由 Ratatui 的清單元件使用。
    list: ListState,
}

impl App {
    pub fn todos(&self) -> &[Todo] {
        &self.todos
    }

    pub fn mode(&self) -> &Mode {
        &self.mode
    }

    pub fn error(&self) -> Option<&str> {
        self.error.as_deref()
    }

    pub fn selected(&self) -> Option<&Todo> {
        self.todos.get(self.list.selected()?)
    }

    /// 同時借出清單內容（唯讀）與選取狀態（可修改），給畫面使用。
    ///
    /// 分成兩個方法就無法編譯：`todos()` 會借用整個 `App`，不能再借 `&mut`（E0502）。
    /// 寫在同一個方法裡，編譯器看得出這是兩個不同的欄位。
    pub fn list_parts(&mut self) -> (&[Todo], &mut ListState) {
        (&self.todos, &mut self.list)
    }

    /// 處理一個按鍵。
    pub fn on_key(&mut self, key: KeyEvent) -> Step {
        // Windows 連放開按鍵也會送出事件，不處理的話每個字會輸入兩次。
        if key.kind == KeyEventKind::Release {
            return Step::Continue;
        }
        if key.modifiers.contains(KeyModifiers::CONTROL) {
            return match key.code {
                KeyCode::Char('c') => Step::Quit,
                _ => Step::Continue,
            };
        }
        match &mut self.mode {
            Mode::Browse => self.on_command(key.code),
            Mode::Typing(title) => match key.code {
                KeyCode::Char(letter) => {
                    title.push(letter);
                    Step::Continue
                }
                KeyCode::Backspace => {
                    title.pop();
                    Step::Continue
                }
                KeyCode::Enter => Step::Send(Request::Add {
                    title: title.clone(),
                }),
                KeyCode::Esc => {
                    self.mode = Mode::Browse;
                    self.error = None;
                    Step::Continue
                }
                _ => Step::Continue,
            },
        }
    }

    fn on_command(&mut self, code: KeyCode) -> Step {
        match code {
            KeyCode::Char('q') => return Step::Quit,
            KeyCode::Char('r') => return Step::Send(Request::Refresh),
            KeyCode::Char('a') => {
                self.mode = Mode::Typing(String::new());
                self.error = None;
            }
            KeyCode::Char('j') | KeyCode::Down => self.move_selection(1),
            KeyCode::Char('k') | KeyCode::Up => self.move_selection(-1),
            KeyCode::Char(' ') | KeyCode::Enter => {
                if let Some(&Todo { id, done, .. }) = self.selected() {
                    return Step::Send(Request::SetDone { id, done: !done });
                }
            }
            KeyCode::Char('d') => {
                if let Some(&Todo { id, .. }) = self.selected() {
                    return Step::Send(Request::Delete { id });
                }
            }
            _ => {}
        }
        Step::Continue
    }

    fn move_selection(&mut self, offset: isize) {
        let Some(last) = self.todos.len().checked_sub(1) else {
            return;
        };
        let current = self.list.selected().unwrap_or(0);
        self.list
            .select(Some(current.saturating_add_signed(offset).min(last)));
    }

    /// 收下請求的結果。失敗時保留原本的清單和輸入到一半的文字。
    pub fn finish(&mut self, result: Result<Vec<Todo>, ClientError>) {
        match result {
            Ok(todos) => {
                self.replace_todos(todos);
                self.mode = Mode::Browse;
                self.error = None;
            }
            Err(cause) => self.error = Some(cause.to_string()),
        }
    }

    /// 換上新的清單，並讓游標停在同一個項目；它不見了，就停在原本的位置。
    fn replace_todos(&mut self, todos: Vec<Todo>) {
        let selected_id = self.selected().map(|todo| todo.id);
        let same_item = todos.iter().position(|todo| Some(todo.id) == selected_id);
        let fallback = self.list.selected().unwrap_or(0);
        let last = todos.len().checked_sub(1);
        self.list
            .select(last.map(|last| same_item.unwrap_or(fallback.min(last))));
        self.todos = todos;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn todo(id: i64, title: &str) -> Todo {
        Todo {
            id,
            title: title.to_owned(),
            done: false,
        }
    }

    fn app_with(ids: &[i64]) -> App {
        let mut app = App::default();
        app.finish(Ok(ids.iter().map(|id| todo(*id, "項目")).collect()));
        app
    }

    fn press(app: &mut App, code: KeyCode) -> Step {
        app.on_key(KeyEvent::from(code))
    }

    fn rejected(reason: &str) -> Result<Vec<Todo>, ClientError> {
        Err(ClientError::Rejected(reason.to_owned()))
    }

    #[test]
    fn selection_stays_inside_the_list() {
        let mut app = app_with(&[1, 2]);
        for (code, expected) in [
            (KeyCode::Up, 1),
            (KeyCode::Down, 2),
            (KeyCode::Down, 2),
            (KeyCode::Char('k'), 1),
        ] {
            assert_eq!(press(&mut app, code), Step::Continue);
            assert_eq!(app.selected().map(|todo| todo.id), Some(expected));
        }
    }

    #[test]
    fn commands_on_an_empty_list_do_nothing() {
        let mut app = app_with(&[]);
        for code in [KeyCode::Down, KeyCode::Char(' '), KeyCode::Char('d')] {
            assert_eq!(press(&mut app, code), Step::Continue);
        }
        assert_eq!(app.selected(), None);
    }

    #[test]
    fn letters_are_commands_only_while_browsing() {
        let mut app = app_with(&[1]);
        press(&mut app, KeyCode::Char('a'));
        // 輸入中的 q 和 d 是文字，不是離開和刪除。
        for letter in ['q', 'd', '買', 'x'] {
            assert_eq!(press(&mut app, KeyCode::Char(letter)), Step::Continue);
        }
        press(&mut app, KeyCode::Backspace);
        let title = String::from("qd買");
        assert_eq!(
            press(&mut app, KeyCode::Enter),
            Step::Send(Request::Add { title })
        );
    }

    #[test]
    fn rejected_title_can_be_edited_again() {
        let mut app = app_with(&[1]);
        press(&mut app, KeyCode::Char('a'));
        press(&mut app, KeyCode::Char('x'));
        app.finish(rejected("標題最多 100 個字"));
        assert_eq!(app.mode(), &Mode::Typing(String::from("x")));
        assert_eq!(app.error(), Some("標題最多 100 個字"));
        assert_eq!(app.todos().len(), 1, "失敗時不能清掉畫面上的清單");
        press(&mut app, KeyCode::Esc);
        assert_eq!((app.mode(), app.error()), (&Mode::Browse, None));
    }

    #[test]
    fn selection_follows_the_item_when_the_list_changes() {
        let mut app = app_with(&[1, 2, 3]);
        press(&mut app, KeyCode::Down);
        app.finish(Ok(vec![todo(2, "b"), todo(3, "c")]));
        assert_eq!(app.selected().map(|todo| todo.id), Some(2));
        // 選取的項目被刪掉，就停在原本的位置。
        app.finish(Ok(vec![todo(3, "c")]));
        assert_eq!(app.selected().map(|todo| todo.id), Some(3));
        app.finish(Ok(vec![]));
        assert_eq!(app.selected(), None);
    }

    #[test]
    fn key_release_is_ignored_and_ctrl_c_always_quits() {
        let mut app = app_with(&[1]);
        let mut release = KeyEvent::from(KeyCode::Char('q'));
        release.kind = KeyEventKind::Release;
        assert_eq!(app.on_key(release), Step::Continue);
        press(&mut app, KeyCode::Char('a'));
        let ctrl_c = KeyEvent::new(KeyCode::Char('c'), KeyModifiers::CONTROL);
        assert_eq!(app.on_key(ctrl_c), Step::Quit);
    }
}
