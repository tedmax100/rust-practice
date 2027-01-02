//! 互動圖「async 的時間花在哪裡」使用的數字，以 tokio 的虛擬時間驗證。
//! `scripts/check_diagrams.mjs` 會確認頁面算出的結果和這裡相同。

use std::cell::Cell;
use std::time::Duration;
use tokio::time::{self, Instant};

const DURATIONS: [u64; 3] = [300, 100, 200];

/// 每種寫法的總時間（毫秒），以及有幾個工作做完。
const EXPECTED: [(&str, u64, u32); 4] = [
    ("sequence", 600, 3),
    ("join", 300, 3),
    ("select", 100, 1),
    ("lazy", 0, 0),
];

async fn work(millis: u64, done: &Cell<u32>) {
    time::sleep(Duration::from_millis(millis)).await;
    done.set(done.get() + 1);
}

#[tokio::test(start_paused = true)]
async fn matches_the_diagram() {
    for (mode, total, finished) in EXPECTED {
        let done = Cell::new(0);
        let start = Instant::now();
        let [a, b, c] = DURATIONS.map(|millis| work(millis, &done));
        match mode {
            "sequence" => {
                a.await;
                b.await;
                c.await;
            }
            "join" => {
                tokio::join!(a, b, c);
            }
            "select" => {
                tokio::select! {
                    () = a => {}
                    () = b => {}
                    () = c => {}
                }
            }
            // 沒有人 await，三個 future 直接被丟棄。
            _ => drop((a, b, c)),
        }
        assert_eq!(start.elapsed(), Duration::from_millis(total), "{mode}");
        assert_eq!(done.get(), finished, "{mode}");
    }
}
