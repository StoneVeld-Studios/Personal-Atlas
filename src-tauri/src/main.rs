#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod documents;
mod protection;
mod mission_ledger;
mod host_bootstrap;

use documents::{Document, DocumentSummary, DraftState, Notebook, Region, RevisionSummary, SaveDocument, Store};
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
async fn search_documents(store: State<'_, Store>, query: String, notebook_id: Option<i64>, loose_only: bool) -> Result<Vec<DocumentSummary>, String> {
    let store = store.inner().clone();
    run_db(move || store.search(&query, notebook_id, loose_only)).await
}

#[tauri::command]
async fn get_document(store: State<'_, Store>, id: i64) -> Result<Document, String> {
    let store = store.inner().clone();
    run_db(move || store.get(id)).await
}

#[tauri::command]
async fn save_document(store: State<'_, Store>, request: SaveDocument, draft_generation: i64) -> Result<Document, String> {
    let store = store.inner().clone();
    run_db(move || store.save(request, Some(draft_generation))).await
}

#[tauri::command]
async fn get_recovery(store: State<'_, Store>) -> Result<DraftState, String> {
    let store = store.inner().clone();
    run_db(move || store.draft()).await
}

#[tauri::command]
async fn replace_recovery(store: State<'_, Store>, generation: i64, draft: Option<SaveDocument>) -> Result<i64, String> {
    let store = store.inner().clone();
    run_db(move || store.recover(generation, draft)).await
}

#[tauri::command]
async fn list_revisions(store: State<'_, Store>, id: i64) -> Result<Vec<RevisionSummary>, String> {
    let store = store.inner().clone();
    run_db(move || store.history(id)).await
}

#[tauri::command]
async fn get_revision(store: State<'_, Store>, id: i64, revision: i64) -> Result<Document, String> {
    let store = store.inner().clone();
    run_db(move || store.revision(id, revision)).await
}

#[tauri::command]
async fn create_backup(store: State<'_, Store>) -> Result<String, String> {
    let store = store.inner().clone();
    run_db(move || store.backup()).await
}

#[tauri::command]
async fn export_markdown(store: State<'_, Store>, id: i64, revision: i64) -> Result<String, String> {
    let store = store.inner().clone();
    run_db(move || store.export(id, revision)).await
}

#[tauri::command]
async fn list_notebooks(store: State<'_, Store>) -> Result<Vec<Notebook>, String> {
    let store = store.inner().clone();
    run_db(move || store.notebooks()).await
}

#[tauri::command]
async fn create_notebook(store: State<'_, Store>, name: String) -> Result<Notebook, String> {
    let store = store.inner().clone();
    run_db(move || store.create_notebook(&name)).await
}

#[tauri::command]
async fn move_document(store: State<'_, Store>, id: i64, expected_notebook_id: Option<i64>, notebook_id: Option<i64>) -> Result<(), String> {
    let store = store.inner().clone();
    run_db(move || store.move_document(id, expected_notebook_id, notebook_id)).await
}

#[tauri::command]
async fn list_regions(store: State<'_, Store>) -> Result<Vec<Region>, String> {
    let store = store.inner().clone();
    run_db(move || store.regions()).await
}

#[tauri::command]
async fn create_region(store: State<'_, Store>, name: String) -> Result<Region, String> {
    let store = store.inner().clone();
    run_db(move || store.create_region(&name)).await
}

#[tauri::command]
async fn move_notebook(store: State<'_, Store>, id: i64, expected_region_id: Option<i64>, region_id: Option<i64>) -> Result<(), String> {
    let store = store.inner().clone();
    run_db(move || store.move_notebook(id, expected_region_id, region_id)).await
}

#[tauri::command]
async fn read_mission_ledger(app: tauri::AppHandle) -> Result<mission_ledger::Snapshot, String> {
    let directory = app.path().app_data_dir()
        .map_err(|_| "Mission ledger is unavailable. No changes were made.".to_string())?;
    run_db(move || mission_ledger::read(&directory)).await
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
        .invoke_handler(tauri::generate_handler![list_documents, search_documents, get_document, save_document, get_recovery, replace_recovery, list_revisions, get_revision, create_backup, export_markdown, list_notebooks, create_notebook, move_document, list_regions, create_region, move_notebook, read_mission_ledger])
        .run(tauri::generate_context!());
    if let Err(error) = result {
        eprintln!("Atlas runtime failed: {error}");
        std::process::exit(1);
    }
}
