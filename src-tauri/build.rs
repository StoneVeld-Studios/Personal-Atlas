fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(
            tauri_build::AppManifest::new().commands(&[
                "list_documents", "search_documents", "get_document", "save_document",
                "get_recovery", "replace_recovery", "finish_close",
                "list_revisions", "get_revision", "create_backup", "export_markdown",
                "list_notebooks", "create_notebook", "move_document",
                "list_regions", "create_region", "rename_region", "move_notebook",
                "read_mission_ledger",
            ]),
        ),
    ).expect("Failed to build Atlas native manifest");
}
