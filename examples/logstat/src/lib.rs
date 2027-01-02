//! 統計存取記錄裡每種狀態碼出現幾次、平均花多久。

use std::collections::BTreeMap;
use std::fmt;
use std::io::{self, BufRead};
use std::str::FromStr;

/// 使用者在命令列要求的事。
#[derive(Debug, PartialEq)]
pub struct Config {
    pub path: String,
    pub min_status: u16,
}

impl Config {
    /// 解析命令列參數，不含程式自己的名字。
    ///
    /// # Errors
    ///
    /// 沒有給檔案、選項的值不是數字，或出現不認識的參數時，回傳說明文字。
    pub fn parse(mut args: impl Iterator<Item = String>) -> Result<Self, String> {
        let mut path = None;
        let mut min_status = 0;
        while let Some(arg) = args.next() {
            match arg.as_str() {
                "--min-status" => {
                    let value = args.next().ok_or("--min-status 後面要接數字")?;
                    min_status = value.parse().map_err(|_| format!("不是狀態碼：{value}"))?;
                }
                flag if flag.starts_with("--") => return Err(format!("不認識的選項：{flag}")),
                _ if path.is_none() => path = Some(arg),
                _ => return Err(format!("多了一個參數：{arg}")),
            }
        }
        let path = path.ok_or("用法：logstat [--min-status 400] <記錄檔>")?;
        Ok(Self { path, min_status })
    }
}

/// 一行記錄裡，我們需要的部分。
#[derive(Debug, PartialEq)]
pub struct Entry {
    pub status: u16,
    pub millis: u64,
}

/// 為什麼看不懂這一行。
#[derive(Debug, PartialEq)]
pub enum ParseError {
    MissingField(&'static str),
    BadStatus(String),
    BadDuration(String),
}

impl fmt::Display for ParseError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::MissingField(name) => write!(formatter, "少了{name}"),
            Self::BadStatus(text) => write!(formatter, "不是狀態碼：{text}"),
            Self::BadDuration(text) => write!(formatter, "不是耗時：{text}"),
        }
    }
}

impl std::error::Error for ParseError {}

impl FromStr for Entry {
    type Err = ParseError;

    /// 格式是「時間 方法 路徑 狀態碼 耗時」，用空白分開。
    fn from_str(line: &str) -> Result<Self, ParseError> {
        let mut fields = line.split_whitespace().skip(3);
        let status = fields.next().ok_or(ParseError::MissingField("狀態碼"))?;
        let duration = fields.next().ok_or(ParseError::MissingField("耗時"))?;
        Ok(Self {
            status: status
                .parse()
                .map_err(|_| ParseError::BadStatus(status.to_string()))?,
            millis: duration
                .strip_suffix("ms")
                .and_then(|number| number.parse().ok())
                .ok_or_else(|| ParseError::BadDuration(duration.to_string()))?,
        })
    }
}

#[derive(Debug, Default, PartialEq)]
struct Group {
    count: u32,
    total_millis: u64,
}

/// 依狀態碼整理好的統計。
#[derive(Debug, Default, PartialEq)]
pub struct Summary {
    groups: BTreeMap<u16, Group>,
    skipped: u32,
}

impl Summary {
    /// 逐行讀取，不會把整個檔案放進記憶體。看不懂的行只計數，不會中斷。
    ///
    /// # Errors
    ///
    /// 讀取途中發生 I/O 錯誤時回傳。
    pub fn read(input: impl BufRead, min_status: u16) -> io::Result<Self> {
        let mut summary = Self::default();
        for line in input.lines() {
            match line?.parse::<Entry>() {
                Ok(entry) if entry.status >= min_status => summary.add(&entry),
                Ok(_) => {}
                Err(_) => summary.skipped += 1,
            }
        }
        Ok(summary)
    }

    fn add(&mut self, entry: &Entry) {
        let group = self.groups.entry(entry.status).or_default();
        group.count += 1;
        group.total_millis += entry.millis;
    }
}

impl fmt::Display for Summary {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        writeln!(formatter, "{:<8}{:>6}{:>12}", "status", "count", "average")?;
        for (status, group) in &self.groups {
            let average = group.total_millis as f64 / f64::from(group.count);
            writeln!(formatter, "{status:<8}{:>6}{average:>9.1} ms", group.count)?;
        }
        if self.skipped > 0 {
            writeln!(formatter, "略過 {} 行看不懂的記錄", self.skipped)?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config(args: &[&str]) -> Result<Config, String> {
        Config::parse(args.iter().map(ToString::to_string))
    }

    #[test]
    fn options_can_come_before_or_after_the_path() {
        let expected = Config {
            path: String::from("a.log"),
            min_status: 400,
        };
        assert_eq!(
            config(&["--min-status", "400", "a.log"]).as_ref(),
            Ok(&expected)
        );
        assert_eq!(
            config(&["a.log", "--min-status", "400"]).as_ref(),
            Ok(&expected)
        );
    }

    #[test]
    fn wrong_arguments_explain_what_is_wrong() {
        for (args, expected) in [
            (&[][..], "用法"),
            (&["--min-status"], "後面要接數字"),
            (&["--min-status", "abc", "a.log"], "不是狀態碼：abc"),
            (&["--verbose", "a.log"], "不認識的選項：--verbose"),
            (&["a.log", "b.log"], "多了一個參數：b.log"),
        ] {
            let message = config(args).expect_err("這組參數應該被拒絕");
            assert!(message.contains(expected), "{args:?} 的訊息是 {message}");
        }
    }

    #[test]
    fn a_line_becomes_an_entry() {
        let line = "2027-01-02T09:00:01 GET /api/users 200 12ms";
        let expected = Entry {
            status: 200,
            millis: 12,
        };
        assert_eq!(line.parse(), Ok(expected));
    }

    #[test]
    fn a_broken_line_says_which_part_is_broken() {
        for (line, expected) in [
            ("server restarted", ParseError::MissingField("狀態碼")),
            ("t GET / 200", ParseError::MissingField("耗時")),
            ("t GET / OK 12ms", ParseError::BadStatus("OK".to_string())),
            ("t GET / 200 12", ParseError::BadDuration("12".to_string())),
        ] {
            assert_eq!(line.parse::<Entry>(), Err(expected), "{line}");
        }
    }

    #[test]
    fn summary_groups_by_status_and_counts_skipped_lines() {
        let log = "t GET /a 200 10ms\nt GET /b 200 20ms\noops\nt GET /c 500 7ms\n";
        let summary = Summary::read(log.as_bytes(), 0).expect("記憶體裡的資料不會讀取失敗");
        assert_eq!(
            summary.to_string(),
            "status   count     average\n\
             200          2     15.0 ms\n\
             500          1      7.0 ms\n\
             略過 1 行看不懂的記錄\n"
        );
    }

    #[test]
    fn min_status_hides_lower_codes() {
        let log = "t GET /a 200 10ms\nt GET /c 500 7ms\n";
        let summary = Summary::read(log.as_bytes(), 400).expect("記憶體裡的資料不會讀取失敗");
        assert!(!summary.to_string().contains("200"));
        assert!(summary.to_string().contains("500"));
    }
}
