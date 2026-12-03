#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod documents;

use documents::{Document, DocumentSummary, SaveDocument, Store};
use tauri::{Manager, State};

// SQLite work runs on a blocking worker, rather than freezing the UI.
async fn run_db<T: Send + 'static>(
    operation: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(operation).await
        .map_err(|_| "Local storage worker stopped unexpectedly.".to_string())?
}

#[tauri::command]
async fn list_documents(store: State<'_, Store>) -> Result<Vec<DocumentSummary>, String> {
    let store = store.inner().clone();
    run_db(move || store.list()).await
}

#[tauri::command]
async fn get_document(store: State<'_, Store>, id: i64) -> Result<Document, String> {
    let store = store.inner().clone();
    run_db(move || store.get(id)).await
}

#[tauri::command]
async fn save_document(store: State<'_, Store>, request: SaveDocument) -> Result<Document, String> {
    let store = store.inner().clone();
    run_db(move || store.save(request)).await
}

fn main() {
    let result = tauri::Builder::default()
        .setup(|app| {
            let directory = app.path().app_data_dir()?;
            std::fs::create_dir_all(&directory)?;
            let store = Store::open(directory.join("atlas.sqlite3"))
                .map_err(std::io::Error::other)?;
            app.manage(store);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![list_documents, get_document, save_document])
        .run(tauri::generate_context!());
    if let Err(error) = result {
        eprintln!("Atlas runtime failed: {error}");
        std::process::exit(1);
    }
}
