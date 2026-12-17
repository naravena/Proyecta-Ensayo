use std::process::ExitCode;

use proyecta_android_scripts::configure::{configure_android, default_repo_root, home_dir};

fn main() -> ExitCode {
    let root = default_repo_root();
    let home = match home_dir() {
        Ok(h) => h,
        Err(err) => {
            eprintln!("{err}");
            return ExitCode::from(1);
        }
    };
    if let Err(err) = configure_android(&root, &home) {
        eprintln!("{err}");
        return ExitCode::from(1);
    }
    ExitCode::SUCCESS
}
