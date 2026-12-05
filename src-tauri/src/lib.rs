//! Mindroot backend: local map storage, cloud sync, and built-in feature support.

mod attachments;
mod cloud;
mod net;
mod secrets;
mod storage;
mod templates;

/// Adds the plugins and every command the frontend can call. Shared by the app and the tests.
pub fn configure<R: tauri::Runtime>(builder: tauri::Builder<R>) -> tauri::Builder<R> {
    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            storage::list_maps,
            storage::load_map,
            storage::save_map,
            storage::delete_map,
            storage::save_cache,
            storage::asset_exists,
            storage::save_asset,
            storage::load_asset,
            storage::save_bytes,
            storage::plugin_settings_get,
            storage::plugin_settings_set,
            attachments::open_attachment,
            net::net_request,
            cloud::cloud_request,
            secrets::secret_get,
            secrets::secret_set,
            secrets::secret_remove,
            secrets::secret_store_get,
            secrets::secret_store_set,
            templates::template_list,
            templates::template_save,
            templates::template_delete,
        ])
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = configure(tauri::Builder::default());
    // Updates and restart live here, not in `configure`: the tests build the app without the real config,
    // and the updater needs its public key from tauri.conf.json.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build()).plugin(tauri_plugin_process::init());
    builder
        .run(tauri::generate_context!())
        .expect("Mindroot 运行出错");
}
