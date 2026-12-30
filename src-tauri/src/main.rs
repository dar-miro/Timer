#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use std::{thread, time::{Duration, SystemTime}};
use tauri::{Emitter, Manager};

#[tauri::command]
fn export_csv(app: tauri::AppHandle, name: String, data: String) -> Result<String, String> {
    let file = std::path::Path::new(&name).file_name().ok_or("bad name")?;
    let path = app.path().download_dir().map_err(|e| e.to_string())?.join(file);
    std::fs::write(&path, data).map_err(|e| e.to_string())?;
    Ok(path.display().to_string())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, None))
        .setup(|app| {
            let h = app.handle().clone();
            // Відлік іде з Rust: згорнуте вікно не сповільнює таймер. Великий розрив означає сон.
            thread::spawn(move || {
                let mut last = SystemTime::now();
                loop {
                    thread::sleep(Duration::from_millis(500));
                    let now = SystemTime::now();
                    let ms = now.duration_since(last).unwrap_or_default().as_millis() as i64;
                    last = now;
                    let _ = h.emit("tick", if ms > 5000 { -1 } else { ms });
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![export_csv])
        .run(tauri::generate_context!())
        .expect("error while running Timer");
}
