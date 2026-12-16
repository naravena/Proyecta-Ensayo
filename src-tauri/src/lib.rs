mod lan;

use lan::{
    execute_remote_command, fetch_lan_snapshot, lan_http_client, parse_lan_link,
    parse_stage_songbook_url, remote_snapshot_from, summary_from_snapshot, viewer_snapshot_from,
    LanLinkSummary, LanRemoteSnapshot, LanRole, LanSessionStatus, LanSessionStore,
    LanViewerSnapshot, ParsedLanLink, RemoteControlCommand,
};
use lumenstage_core::{
    rehearsal::{EditableSong, ImportSummary, RehearsalLibrary, Setlist, MAX_IMPORT_BYTES},
    EntityId, Song,
};
use proyecta_songbook_store::{cloud::CloudStatus, SongbookStore};
use proyecta_turso_sync::{Cloud, WriteResult};
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::{sync::Mutex, time::Duration};
use tauri::{Manager, State};

struct MobileStore(Mutex<SongbookStore>, AtomicBool);
struct SyncGuard<'a>(&'a AtomicBool);
impl Drop for SyncGuard<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}
fn start_sync(store: &MobileStore) -> Result<SyncGuard<'_>, String> {
    store
        .1
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .map_err(|_| "Ya hay una sincronización en curso")?;
    Ok(SyncGuard(&store.1))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CloudReport {
    library: RehearsalLibrary,
    status: CloudStatus,
    sent: usize,
    received: usize,
}
fn cloud_report(store: &MobileStore, sent: usize, received: usize) -> Result<CloudReport, String> {
    let db = store
        .0
        .lock()
        .map_err(|_| "No se pudo abrir la biblioteca")?;
    Ok(CloudReport {
        library: db.load()?,
        status: db.cloud_status()?,
        sent,
        received,
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ImportedLibrary {
    library: RehearsalLibrary,
    summary: ImportSummary,
}

#[tauri::command]
fn get_mobile_library(store: State<'_, MobileStore>) -> Result<RehearsalLibrary, String> {
    store
        .0
        .lock()
        .map_err(|_| "No se pudo abrir la biblioteca")?
        .load()
}

#[tauri::command]
fn save_mobile_song(
    store: State<'_, MobileStore>,
    draft: EditableSong,
    base_cloud_version: Option<i64>,
) -> Result<RehearsalLibrary, String> {
    let mut db = store
        .0
        .lock()
        .map_err(|_| "No se pudo abrir la biblioteca")?;
    let id = draft.id;
    let (library, _) = db.update_cloud_checked(
        |library| library.save_editable_song(draft),
        id.zip(base_cloud_version),
    )?;
    Ok(library)
}

#[tauri::command]
fn delete_mobile_song(
    store: State<'_, MobileStore>,
    id: EntityId,
) -> Result<RehearsalLibrary, String> {
    store
        .0
        .lock()
        .map_err(|_| "No se pudo abrir la biblioteca")?
        .update(|library| library.delete_song(id))
        .map(|(library, _)| library)
}

#[tauri::command]
fn import_mobile_songs(
    store: State<'_, MobileStore>,
    content: String,
    filename: String,
) -> Result<ImportedLibrary, String> {
    let (library, summary) = store
        .0
        .lock()
        .map_err(|_| "No se pudo abrir la biblioteca")?
        .update(|library| library.import(&content, &filename))?;
    Ok(ImportedLibrary { library, summary })
}

#[tauri::command]
fn export_mobile_library(store: State<'_, MobileStore>) -> Result<String, String> {
    let library = store
        .0
        .lock()
        .map_err(|_| "No se pudo abrir la biblioteca")?
        .load()?;
    serde_json::to_string_pretty(&serde_json::json!({"formatVersion": 1, "songs": library.songs}))
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn save_mobile_setlist(
    store: State<'_, MobileStore>,
    setlist: Setlist,
) -> Result<RehearsalLibrary, String> {
    store
        .0
        .lock()
        .map_err(|_| "No se pudo abrir la biblioteca")?
        .update(|library| library.save_setlist(setlist))
        .map(|(library, _)| library)
}

#[tauri::command]
fn delete_mobile_setlist(
    store: State<'_, MobileStore>,
    id: EntityId,
) -> Result<RehearsalLibrary, String> {
    store
        .0
        .lock()
        .map_err(|_| "No se pudo abrir la biblioteca")?
        .update(|library| {
            library.setlists.retain(|setlist| setlist.id != id);
            Ok(())
        })
        .map(|(library, _)| library)
}

#[tauri::command]
fn mobile_rehearsal_view(
    store: State<'_, MobileStore>,
    id: EntityId,
    semitones: i8,
) -> Result<Song, String> {
    store
        .0
        .lock()
        .map_err(|_| "No se pudo abrir la biblioteca")?
        .load()?
        .rehearsal_view(id, semitones)
}

#[tauri::command]
fn get_cloud_status(store: State<'_, MobileStore>) -> Result<CloudStatus, String> {
    store
        .0
        .lock()
        .map_err(|_| "No se pudo abrir la biblioteca")?
        .cloud_status()
}

#[tauri::command]
async fn connect_cloud(
    store: State<'_, MobileStore>,
    url: String,
    token: String,
    write_enabled: bool,
) -> Result<CloudReport, String> {
    let _guard = start_sync(&store)?;
    let config = store
        .0
        .lock()
        .map_err(|_| "No se pudo abrir la biblioteca")?
        .candidate_cloud(url, token, write_enabled)?;
    tokio::time::timeout(Duration::from_secs(30), async {
        let cloud = Cloud::connect(config).await?;
        let remote = cloud.songs().await?;
        store
            .0
            .lock()
            .map_err(|_| "No se pudo abrir la biblioteca")?
            .accept_cloud(&cloud.config, &remote)?;
        cloud_report(&store, 0, remote.len())
    })
    .await
    .map_err(|_| {
        "Turso no respondió a tiempo. Se conservan las canciones del dispositivo.".to_owned()
    })?
}

#[tauri::command]
async fn sync_cloud(store: State<'_, MobileStore>, push: bool) -> Result<CloudReport, String> {
    let _guard = start_sync(&store)?;
    let config = store
        .0
        .lock()
        .map_err(|_| "No se pudo abrir la biblioteca")?
        .cloud_config()?
        .ok_or("Configura primero la conexión con Turso")?;
    tokio::time::timeout(Duration::from_secs(45), async {
        let cloud = Cloud::connect(config).await?;
        let mut sent = 0;
        if push && cloud.config.write_enabled {
            let pending = store
                .0
                .lock()
                .map_err(|_| "No se pudo abrir la biblioteca")?
                .pending_songs()?;
            for op in pending.into_iter().take(20) {
                match cloud.push_song(&op).await? {
                    WriteResult::Applied(record) => {
                        store
                            .0
                            .lock()
                            .map_err(|_| "No se pudo abrir la biblioteca")?
                            .acknowledge_cloud(&op, &record)?;
                        sent += 1;
                    }
                    WriteResult::Conflict(record) => store
                        .0
                        .lock()
                        .map_err(|_| "No se pudo abrir la biblioteca")?
                        .mark_cloud_conflict(op.song_id, record.as_ref())?,
                }
            }
        }
        let remote = cloud.songs().await?;
        store
            .0
            .lock()
            .map_err(|_| "No se pudo abrir la biblioteca")?
            .merge_cloud(&remote)?;
        cloud_report(&store, sent, remote.len())
    })
    .await
    .map_err(|_| {
        "La sincronización tardó demasiado. Los cambios pendientes se conservan para reintentar."
            .to_owned()
    })?
}

#[tauri::command]
fn disconnect_cloud(store: State<'_, MobileStore>) -> Result<CloudReport, String> {
    let _guard = start_sync(&store)?;
    store
        .0
        .lock()
        .map_err(|_| "No se pudo abrir la biblioteca")?
        .disconnect_cloud()?;
    cloud_report(&store, 0, 0)
}

#[tauri::command]
fn resolve_cloud_conflict(
    store: State<'_, MobileStore>,
    id: EntityId,
    keep_local: bool,
) -> Result<CloudReport, String> {
    let _guard = start_sync(&store)?;
    store
        .0
        .lock()
        .map_err(|_| "No se pudo abrir la biblioteca")?
        .resolve_cloud(id, keep_local)?;
    cloud_report(&store, 0, 0)
}

async fn fetch_songbook(url: reqwest::Url) -> Result<String, String> {
    let client = lan_http_client(12)?;
    let mut response = client.get(url).send().await.map_err(|_| "No se pudo conectar. Abre Proyecta y activa LAN en el PC; ambos dispositivos deben estar en la misma red")?;
    if !response.status().is_success() {
        return Err(match response.status().as_u16() {
            403 => "El enlace ha caducado. Copia de nuevo el enlace de Escenario del PC",
            404 => "Actualiza Proyecta en el PC: esta versión todavía no comparte el cancionero",
            _ => "El PC no pudo enviar el cancionero",
        }
        .into());
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| "Se interrumpió la descarga; no se ha importado nada")?
    {
        if bytes.len() + chunk.len() > MAX_IMPORT_BYTES {
            return Err("El cancionero supera el límite de 16 MB".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    String::from_utf8(bytes).map_err(|_| "El PC no devolvió un cancionero válido".into())
}

#[tauri::command]
async fn download_mobile_songbook(
    store: State<'_, MobileStore>,
    url: String,
) -> Result<ImportedLibrary, String> {
    let url = parse_stage_songbook_url(&url)?;
    let content = fetch_songbook(url).await?;
    import_mobile_songs(store, content, "proyecta.json".into())
}

#[tauri::command]
fn inspect_lan_link(url: String) -> Result<LanLinkSummary, String> {
    let parsed = parse_lan_link(&url)?;
    Ok(LanLinkSummary {
        role: parsed.role,
        host_label: parsed.host_label,
    })
}

#[tauri::command]
async fn connect_lan_session(
    lan: State<'_, LanSessionStore>,
    url: String,
) -> Result<LanSessionStatus, String> {
    let parsed = parse_lan_link(&url)?;
    let snapshot = fetch_lan_snapshot(&parsed).await?;
    let status = summary_from_snapshot(&parsed, &snapshot);
    let mut guard = lan
        .0
        .lock()
        .map_err(|_| "No se pudo guardar la sesión LAN".to_owned())?;
    *guard = Some((parsed, status.clone()));
    Ok(status)
}

#[tauri::command]
fn get_lan_session(lan: State<'_, LanSessionStore>) -> Result<Option<LanSessionStatus>, String> {
    let guard = lan
        .0
        .lock()
        .map_err(|_| "No se pudo consultar la sesión LAN".to_owned())?;
    Ok(guard.as_ref().map(|(_, status)| status.clone()))
}

#[tauri::command]
fn disconnect_lan_session(lan: State<'_, LanSessionStore>) -> Result<(), String> {
    let mut guard = lan
        .0
        .lock()
        .map_err(|_| "No se pudo cerrar la sesión LAN".to_owned())?;
    *guard = None;
    Ok(())
}

#[tauri::command]
async fn download_from_lan_session(
    store: State<'_, MobileStore>,
    lan: State<'_, LanSessionStore>,
) -> Result<ImportedLibrary, String> {
    let songbook_url = {
        let guard = lan
            .0
            .lock()
            .map_err(|_| "No se pudo consultar la sesión LAN".to_owned())?;
        let (parsed, _): &(ParsedLanLink, LanSessionStatus) = guard
            .as_ref()
            .ok_or_else(|| "No hay ninguna sesión LAN conectada".to_owned())?;
        parsed.songbook_url()?
    };
    let content = fetch_songbook(songbook_url).await?;
    import_mobile_songs(store, content, "proyecta.json".into())
}

fn require_remote_link(lan: &State<'_, LanSessionStore>) -> Result<ParsedLanLink, String> {
    let guard = lan
        .0
        .lock()
        .map_err(|_| "No se pudo consultar la sesión LAN".to_owned())?;
    let (parsed, _) = guard
        .as_ref()
        .ok_or_else(|| "No hay ninguna sesión de control conectada".to_owned())?;
    if parsed.role != LanRole::Remote {
        return Err("El enlace conectado es de solo lectura (Escenario); escanea el QR de Control para operar Proyecta".into());
    }
    Ok(parsed.clone())
}

fn update_lan_summary(
    lan: &State<'_, LanSessionStore>,
    parsed: &ParsedLanLink,
    snapshot: &lumenstage_core::AppSnapshot,
) {
    if let Ok(mut guard) = lan.0.lock() {
        if let Some((current, status)) = guard.as_mut() {
            if current == parsed {
                *status = summary_from_snapshot(parsed, snapshot);
            }
        }
    }
}

#[tauri::command]
async fn get_lan_remote_state(lan: State<'_, LanSessionStore>) -> Result<LanRemoteSnapshot, String> {
    let parsed = require_remote_link(&lan)?;
    let snapshot = fetch_lan_snapshot(&parsed).await?;
    update_lan_summary(&lan, &parsed, &snapshot);
    Ok(remote_snapshot_from(&parsed, snapshot))
}

#[tauri::command]
async fn send_lan_control(
    lan: State<'_, LanSessionStore>,
    command: RemoteControlCommand,
) -> Result<LanRemoteSnapshot, String> {
    let parsed = require_remote_link(&lan)?;
    let snapshot = execute_remote_command(&parsed, command).await?;
    update_lan_summary(&lan, &parsed, &snapshot);
    Ok(remote_snapshot_from(&parsed, snapshot))
}

#[tauri::command]
async fn get_lan_viewer_state(lan: State<'_, LanSessionStore>) -> Result<LanViewerSnapshot, String> {
    let parsed = {
        let guard = lan
            .0
            .lock()
            .map_err(|_| "No se pudo consultar la sesión LAN".to_owned())?;
        let (parsed, _) = guard
            .as_ref()
            .ok_or_else(|| "No hay ninguna sesión de proyección conectada".to_owned())?;
        parsed.clone()
    };
    let snapshot = fetch_lan_snapshot(&parsed).await?;
    update_lan_summary(&lan, &parsed, &snapshot);
    Ok(viewer_snapshot_from(&parsed, snapshot))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init());
    #[cfg(mobile)]
    let builder = builder.plugin(tauri_plugin_barcode_scanner::init());
    builder
        .setup(|app| {
            let directory = app.path().app_data_dir()?;
            std::fs::create_dir_all(&directory)?;
            let store = SongbookStore::open(&directory.join("songbook.sqlite3")).map_err(std::io::Error::other)?;
            app.manage(MobileStore(Mutex::new(store),AtomicBool::new(false)));
            app.manage(LanSessionStore::default());
            let window = app.config().app.windows.iter().find(|window| window.label == "main")
                .ok_or_else(|| std::io::Error::other("Falta la configuración de la ventana principal"))?;
            tauri::WebviewWindowBuilder::from_config(app, window)?.build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![get_mobile_library, save_mobile_song, delete_mobile_song,
            import_mobile_songs, export_mobile_library, save_mobile_setlist, delete_mobile_setlist,
            mobile_rehearsal_view, download_mobile_songbook, inspect_lan_link, connect_lan_session,
            get_lan_session, disconnect_lan_session, download_from_lan_session, get_lan_remote_state,
            send_lan_control, get_lan_viewer_state, get_cloud_status, connect_cloud, sync_cloud, disconnect_cloud, resolve_cloud_conflict])
        .run(tauri::generate_context!())
        .expect("No se pudo iniciar Proyecta Ensayo; conserva los datos de la aplicación para recuperarlos");
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn songbook_download_enforces_streaming_size_limit() {
        use std::io::{Read, Write};
        use std::net::TcpListener;
        use std::thread;

        for size in [MAX_IMPORT_BYTES, MAX_IMPORT_BYTES + 1] {
            let listener = TcpListener::bind("127.0.0.1:0").unwrap();
            let addr = listener.local_addr().unwrap();
            let server = thread::spawn(move || {
                let (mut stream, _) = listener.accept().unwrap();
                let mut request = [0; 4096];
                stream.read(&mut request).unwrap();
                write!(stream, "HTTP/1.1 200 OK\r\nContent-Length: {size}\r\nConnection: close\r\n\r\n").unwrap();
                let chunk = [b'a'; 8192];
                let mut remaining = size;
                while remaining > 0 {
                    let len = remaining.min(chunk.len());
                    if stream.write_all(&chunk[..len]).is_err() { break; }
                    remaining -= len;
                }
            });
            let result = tauri::async_runtime::block_on(fetch_songbook(
                format!("http://{addr}/api/songbook").parse().unwrap(),
            ));
            server.join().unwrap();
            if size == MAX_IMPORT_BYTES {
                assert_eq!(result.unwrap().len(), MAX_IMPORT_BYTES);
            } else {
                assert_eq!(result.unwrap_err(), "El cancionero supera el límite de 16 MB");
            }
        }
    }

    #[test]
    fn lan_download_only_accepts_local_stage_links() {
        let key = "0123456789abcdef0123456789abcdef";
        assert_eq!(
            parse_stage_songbook_url(&format!("http://192.168.1.3:8080/?role=stage&key={key}"))
                .unwrap()
                .path(),
            "/api/songbook"
        );
        for host in [
            "https://192.168.1.3",
            "http://example.com",
            "http://8.8.8.8",
            "http://user@192.168.1.3",
        ] {
            assert!(parse_stage_songbook_url(&format!("{host}/?role=stage&key={key}")).is_err());
        }
        assert!(parse_stage_songbook_url(&format!("http://192.168.1.3/?role=remote&key={key}")).is_err());
    }
}
