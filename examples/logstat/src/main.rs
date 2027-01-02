use logstat::{Config, Summary};
use std::env;
use std::fs::File;
use std::io::BufReader;
use std::process::ExitCode;

fn run() -> Result<Summary, String> {
    let config = Config::parse(env::args().skip(1))?;
    let file =
        File::open(&config.path).map_err(|error| format!("打不開 {}：{error}", config.path))?;
    Summary::read(BufReader::new(file), config.min_status)
        .map_err(|error| format!("讀取 {} 時出錯：{error}", config.path))
}

fn main() -> ExitCode {
    match run() {
        Ok(summary) => {
            print!("{summary}");
            ExitCode::SUCCESS
        }
        Err(message) => {
            eprintln!("logstat：{message}");
            ExitCode::FAILURE
        }
    }
}
