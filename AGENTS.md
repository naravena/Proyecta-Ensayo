# Proyecta Ensayo

- Android companion for Proyecta, built with Tauri 2 and Rust.
- Songs and setlists must work offline. Rust is authoritative for domain rules.
- Shared domain: `lumenstage-core` from `naravena/proyecta`, pinned by full commit SHA in root Cargo.toml. Do not copy core source into this repository.
- Keep both crates on the same workspace dependency. Update the pin deliberately and commit Cargo.lock after validation.
- SQLite persistence belongs in crates/songbook-store; Tauri adapters in src-tauri; presentation in web.
- Never commit generated Android projects, build outputs, credentials or signing keys.
- Never embed credentials in APKs or Git. A database-scoped JWT is entered at runtime for direct Turso access by a trusted team; keep it in private app storage and out of exports/status/logs. Songs sync with an offline queue and explicit conflicts; setlists and history remain local/pending.
- Run cargo test -p proyecta-turso-sync --features local-tests --lib --locked separately from cargo test -p proyecta-songbook-store --locked (do not unify the two native SQLite engines). Run the real Rust/SQLite browser smoke test for UI changes. APK build runs in GitHub Actions.
- Keep preview signing separate from production signing. Cache is temporary, not a durable key backup.
- Do not claim cloud sync, history or projection control is implemented until behavior exists.
