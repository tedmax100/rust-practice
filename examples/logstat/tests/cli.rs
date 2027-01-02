//! 像使用者一樣執行整個程式，檢查輸出與結束代碼。

use std::process::{Command, Output};

fn logstat(args: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_logstat"))
        .args(args)
        .output()
        .expect("執行檔已由 cargo test 編譯好")
}

#[test]
fn prints_a_table_to_stdout() {
    let output = logstat(&["--min-status", "400", "access.log"]);
    assert!(output.status.success());
    assert_eq!(
        String::from_utf8_lossy(&output.stdout),
        "status   count     average\n\
         404          1      5.0 ms\n\
         500          1   1310.0 ms\n\
         略過 1 行看不懂的記錄\n"
    );
    assert!(output.stderr.is_empty());
}

#[test]
fn errors_go_to_stderr_with_a_failing_exit_code() {
    let output = logstat(&["missing.log"]);
    assert_eq!(output.status.code(), Some(1));
    assert!(output.stdout.is_empty(), "錯誤不能混進正常的輸出");
    assert!(String::from_utf8_lossy(&output.stderr).contains("打不開 missing.log"));
}
