fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(
            tauri_build::AppManifest::new().commands(&[
                "list_documents", "get_document", "save_document",
                "get_recovery", "replace_recovery",
                "list_revisions", "get_revision", "create_backup", "export_markdown",
            ]),
        ),
    ).expect("Failed to build Atlas native manifest");
}
