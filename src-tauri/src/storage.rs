//! On-disk layout.
//!
//! ```text
//! <app-data>/
//!   vault/
//!     maps/<id>.jsonl   one record per line
//!     assets/<sha256>.<ext>
//!     templates/<id>.jsonl
//!   cache/<id>.json    derived data (thumbnail, search text); never synced
//!   plugin-settings/<built-in-id>.json
//! ```
//! Maps written by older versions (`maps/<id>.json`, one JSON document) are still read and
//! are replaced by a `.jsonl` file on the next save. Writes are atomic (temp file + rename).

use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};

use serde_json::Value;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Manager, Runtime};

pub type CmdResult<T> = Result<T, String>;

#[derive(Clone)]
pub struct Paths {
    pub root: PathBuf,
}

impl Paths {
    pub fn vault(&self) -> PathBuf {
        self.root.join("vault")
    }
    pub fn maps(&self) -> PathBuf {
        self.vault().join("maps")
    }
    pub fn templates(&self) -> PathBuf {
        self.vault().join("templates")
    }
    pub fn assets(&self) -> PathBuf {
        self.vault().join("assets")
    }
    pub fn cache(&self) -> PathBuf {
        self.root.join("cache")
    }
    pub fn settings(&self) -> PathBuf {
        self.root.join("plugin-settings")
    }
    /// Create the folders and move a pre-vault `maps/` folder into place (once).
    pub fn ensure(&self) -> CmdResult<()> {
        if let Some(parent) = self.root.parent() {
            adopt_legacy(&self.root, &parent.join(LEGACY_APP_DIR))?;
        }
        let old = self.root.join("maps");
        if old.is_dir() && !self.maps().exists() {
            fs::create_dir_all(self.vault()).map_err(|e| e.to_string())?;
            fs::rename(&old, self.maps()).map_err(|e| e.to_string())?;
        }
        for d in [self.maps(), self.templates(), self.assets(), self.cache(), self.settings()] {
            fs::create_dir_all(d).map_err(|e| e.to_string())?;
        }
        Ok(())
    }
}

/// The app-data folder name of the app before it was renamed to Mindroot.
const LEGACY_APP_DIR: &str = "app.branchmint.desktop";
/// Built-in plugin ids started with this before the rename.
const LEGACY_ID_PREFIX: &str = "branchmint.";
const ID_PREFIX: &str = "mindroot.";

/// First start after the rename: copy the data of the old app into the new folder (once).
/// The old folder is left as it is, so it stays as a backup. The vault is copied to a
/// temporary name and renamed last: an interrupted copy starts again on the next start.
pub fn adopt_legacy(root: &Path, legacy: &Path) -> CmdResult<()> {
    let has_data = |d: &Path| d.join("vault").exists() || d.join("maps").exists();
    if has_data(root) || !has_data(legacy) {
        return Ok(());
    }
    let err = |e: std::io::Error| format!("无法从 {} 复制旧版应用的数据：{e}", legacy.display());
    fs::create_dir_all(root).map_err(err)?;
    for name in ["cache", "maps"] {
        let source = legacy.join(name);
        if source.symlink_metadata().is_ok_and(|meta| meta.is_dir()) {
            copy_dir(&source, &root.join(name)).map_err(err)?;
        }
    }
    let settings = legacy.join("plugin-settings");
    if settings.is_dir() {
        fs::create_dir_all(root.join("plugin-settings")).map_err(err)?;
        for entry in fs::read_dir(&settings).map_err(err)?.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            if !entry.path().is_file() {
                continue;
            }
            // Settings are stored by plugin id, and the core settings list plugin ids.
            let text = fs::read_to_string(entry.path()).map_err(err)?;
            let (name, text) = match name.strip_prefix(LEGACY_ID_PREFIX) {
                Some(rest) => (format!("{ID_PREFIX}{rest}"), text.replace(&format!("\"{LEGACY_ID_PREFIX}"), &format!("\"{ID_PREFIX}"))),
                None => (name, text),
            };
            fs::write(root.join("plugin-settings").join(name), text).map_err(err)?;
        }
    }
    let legacy_vault = legacy.join("vault");
    if legacy_vault.symlink_metadata().is_ok_and(|meta| meta.is_dir()) {
        let tmp = root.join("vault.adopting");
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).map_err(err)?;
        // Carry over the actual vault data. History and retired integrations stay in the backup.
        for name in ["maps", "assets", "templates"] {
            let source = legacy_vault.join(name);
            if source.symlink_metadata().is_ok_and(|meta| meta.is_dir()) {
                copy_dir(&source, &tmp.join(name)).map_err(err)?;
            }
        }
        fs::rename(&tmp, root.join("vault")).map_err(err)?;
    }
    Ok(())
}

/// Copy a folder with all files and sub-folders. Symbolic links are not followed and not copied.
fn copy_dir(from: &Path, to: &Path) -> std::io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let kind = entry.file_type()?;
        let target = to.join(entry.file_name());
        if kind.is_dir() {
            copy_dir(&entry.path(), &target)?;
        } else if kind.is_file() {
            fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}

pub fn paths<R: Runtime>(app: &AppHandle<R>) -> CmdResult<Paths> {
    let p = Paths { root: app.path().app_data_dir().map_err(|e| e.to_string())? };
    p.ensure()?;
    Ok(p)
}

/// Ids are generated by the frontend. A safe charset means an id can never escape its folder.
pub fn validate_id(id: &str) -> CmdResult<()> {
    let ok = !id.is_empty()
        && id.len() <= 64
        && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    if ok { Ok(()) } else { Err(format!("无效的 ID： {id:?}")) }
}

/// Plugin ids look like `mindroot.sync`.
pub fn validate_plugin_id(id: &str) -> CmdResult<()> {
    let ok = !id.is_empty()
        && id.len() <= 64
        && !id.starts_with('.')
        && !id.contains("..")
        && id.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'));
    if ok { Ok(()) } else { Err(format!("无效的插件 ID： {id:?}")) }
}

/// `<64 hex>.<png|jpg|webp|gif>`
pub fn validate_asset_name(name: &str) -> CmdResult<()> {
    let ok = name.split_once('.').is_some_and(|(h, ext)| {
        h.len() == 64 && h.chars().all(|c| matches!(c, '0'..='9' | 'a'..='f')) && (matches!(ext, "png" | "jpg" | "webp" | "gif") || is_attachment_ext(ext))
    });
    if ok { Ok(()) } else { Err(format!("无效的资源名称： {name:?}")) }
}

/// Attachment files: a short lower-case alphanumeric extension. `tmp` is reserved for atomic writes.
fn is_attachment_ext(ext: &str) -> bool {
    (1..=8).contains(&ext.len()) && ext.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()) && ext != "tmp"
}

pub fn atomic_write(path: &Path, bytes: &[u8]) -> CmdResult<()> {
    let tmp = path.with_extension("tmp");
    {
        let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
        f.write_all(bytes).map_err(|e| e.to_string())?;
        f.sync_all().map_err(|e| e.to_string())?;
    }
    fs::rename(&tmp, path).map_err(|e| e.to_string())
}

/// A map file is valid when every non-empty line is a JSON value (JSONL, or a one-line JSON doc).
pub fn validate_map_text(text: &str) -> CmdResult<()> {
    let mut lines = 0;
    for (i, line) in text.lines().enumerate() {
        if line.trim().is_empty() {
            continue;
        }
        serde_json::from_str::<Value>(line).map_err(|e| format!("无法保存，第 {} 行的 JSON 格式无效（{e}）", i + 1))?;
        lines += 1;
    }
    if lines == 0 { Err("无法保存空导图".into()) } else { Ok(()) }
}

// ---------- pure helpers (unit-tested) ----------

fn first_line_json(path: &Path) -> Option<Value> {
    let mut line = String::new();
    BufReader::new(fs::File::open(path).ok()?).read_line(&mut line).ok()?;
    serde_json::from_str(&line).ok()
}

/// Header `meta` of every map in the vault, with cached thumbnail/search text when still fresh.
pub fn read_metas(p: &Paths) -> CmdResult<Vec<Value>> {
    let mut out: Vec<Value> = Vec::new();
    let mut seen = std::collections::HashSet::new();
    let mut entries: Vec<_> = fs::read_dir(p.maps()).map_err(|e| e.to_string())?.flatten().collect();
    entries.sort_by_key(|e| std::cmp::Reverse(e.file_name())); // ".jsonl" sorts after ".json": prefer it
    for entry in entries {
        let path = entry.path();
        let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("");
        let Some(id) = path.file_stem().and_then(|s| s.to_str()).map(str::to_owned) else { continue };
        if !matches!(ext, "json" | "jsonl") || seen.contains(&id) {
            continue;
        }
        let doc = if ext == "jsonl" {
            first_line_json(&path)
        } else {
            fs::read_to_string(&path).ok().and_then(|t| serde_json::from_str(&t).ok())
        };
        let Some(mut meta) = doc.and_then(|mut d| d.get_mut("meta").map(Value::take)) else { continue };
        if !meta.is_object() {
            continue;
        }
        if let Some(cache) = fs::read_to_string(p.cache().join(format!("{id}.json"))).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()) {
            if cache.get("updatedAt") == meta.get("updatedAt") {
                for k in ["thumb", "search"] {
                    if let Some(v) = cache.get(k) {
                        meta[k] = v.clone();
                    }
                }
            }
        }
        seen.insert(id);
        out.push(meta);
    }
    Ok(out)
}

pub fn load_map_text(p: &Paths, id: &str) -> CmdResult<Option<String>> {
    validate_id(id)?;
    for ext in ["jsonl", "json"] {
        let path = p.maps().join(format!("{id}.{ext}"));
        if path.exists() {
            return fs::read_to_string(path).map(Some).map_err(|e| e.to_string());
        }
    }
    Ok(None)
}

pub fn write_map(p: &Paths, id: &str, text: &str) -> CmdResult<()> {
    validate_id(id)?;
    validate_map_text(text)?;
    atomic_write(&p.maps().join(format!("{id}.jsonl")), text.as_bytes())?;
    let legacy = p.maps().join(format!("{id}.json"));
    if legacy.exists() {
        let _ = fs::remove_file(legacy);
    }
    Ok(())
}

pub fn remove_map(p: &Paths, id: &str) -> CmdResult<()> {
    validate_id(id)?;
    for path in [p.maps().join(format!("{id}.jsonl")), p.maps().join(format!("{id}.json")), p.cache().join(format!("{id}.json"))] {
        if path.exists() {
            fs::remove_file(path).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

// ---------- commands ----------

#[tauri::command]
pub fn list_maps<R: Runtime>(app: AppHandle<R>) -> CmdResult<Vec<Value>> {
    read_metas(&paths(&app)?)
}

#[tauri::command]
pub fn load_map<R: Runtime>(app: AppHandle<R>, id: String) -> CmdResult<Option<String>> {
    load_map_text(&paths(&app)?, &id)
}

#[tauri::command]
pub fn save_map<R: Runtime>(app: AppHandle<R>, id: String, text: String) -> CmdResult<()> {
    write_map(&paths(&app)?, &id, &text)
}

#[tauri::command]
pub fn delete_map<R: Runtime>(app: AppHandle<R>, id: String) -> CmdResult<()> {
    remove_map(&paths(&app)?, &id)
}

#[tauri::command]
pub fn save_cache<R: Runtime>(app: AppHandle<R>, id: String, json: String) -> CmdResult<()> {
    validate_id(&id)?;
    serde_json::from_str::<Value>(&json).map_err(|e| e.to_string())?;
    atomic_write(&paths(&app)?.cache().join(format!("{id}.json")), json.as_bytes())
}

#[tauri::command]
pub fn asset_exists<R: Runtime>(app: AppHandle<R>, name: String) -> CmdResult<bool> {
    validate_asset_name(&name)?;
    Ok(paths(&app)?.assets().join(name).exists())
}

/// Raw body = file bytes, `name` header = asset name.
#[tauri::command]
pub fn save_asset<R: Runtime>(app: AppHandle<R>, request: Request<'_>) -> CmdResult<()> {
    let InvokeBody::Raw(bytes) = request.body() else { return Err("请求正文必须为原始字节".into()) };
    let name = request.headers().get("name").and_then(|v| v.to_str().ok()).ok_or("缺少 name 请求头")?;
    validate_asset_name(name)?;
    let path = paths(&app)?.assets().join(name);
    if path.exists() {
        return Ok(()); // content-addressed: same name means same bytes
    }
    atomic_write(&path, bytes)
}

#[tauri::command]
pub fn load_asset<R: Runtime>(app: AppHandle<R>, name: String) -> CmdResult<Response> {
    validate_asset_name(&name)?;
    fs::read(paths(&app)?.assets().join(name)).map(Response::new).map_err(|e| e.to_string())
}

/// Writes raw bytes (PNG/PDF/...) to a path chosen in the save dialog. The path comes in the
/// `path` header (URI-encoded) so big binaries are not serialised as JSON number arrays.
#[tauri::command]
pub fn save_bytes(request: Request<'_>) -> CmdResult<()> {
    let InvokeBody::Raw(bytes) = request.body() else { return Err("请求正文必须为原始字节".into()) };
    let encoded = request.headers().get("path").and_then(|v| v.to_str().ok()).ok_or("缺少 path 请求头")?;
    atomic_write(Path::new(&percent_decode(encoded)?), bytes)
}

pub fn percent_decode(s: &str) -> CmdResult<String> {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            let hex = std::str::from_utf8(&b[i + 1..i + 3]).map_err(|e| e.to_string())?;
            out.push(u8::from_str_radix(hex, 16).map_err(|e| e.to_string())?);
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8(out).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn plugin_settings_get<R: Runtime>(app: AppHandle<R>, id: String) -> CmdResult<Option<String>> {
    validate_plugin_id(&id)?;
    let path = paths(&app)?.settings().join(format!("{id}.json"));
    if path.exists() { fs::read_to_string(path).map(Some).map_err(|e| e.to_string()) } else { Ok(None) }
}

#[tauri::command]
pub fn plugin_settings_set<R: Runtime>(app: AppHandle<R>, id: String, json: String) -> CmdResult<()> {
    validate_plugin_id(&id)?;
    serde_json::from_str::<Value>(&json).map_err(|e| e.to_string())?;
    atomic_write(&paths(&app)?.settings().join(format!("{id}.json")), json.as_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_paths(name: &str) -> Paths {
        let root = std::env::temp_dir().join(format!("mindroot-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let p = Paths { root };
        p.ensure().unwrap();
        p
    }
    const MAP: &str = "{\"t\":\"map\",\"meta\":{\"id\":\"abc\",\"title\":\"One\",\"updatedAt\":5}}\n{\"t\":\"node\",\"id\":\"n1\"}\n";

    #[test]
    fn ids_assets_and_plugin_ids_are_validated() {
        assert!(validate_id("abc-123_X").is_ok());
        for bad in ["../etc/passwd", "", "a/b", "a.b"] {
            assert!(validate_id(bad).is_err(), "{bad}");
        }
        assert!(validate_plugin_id("mindroot.ai").is_ok());
        for bad in [".hidden", "a..b", "a/b", ""] {
            assert!(validate_plugin_id(bad).is_err(), "{bad}");
        }
        let hash = "a".repeat(64);
        assert!(validate_asset_name(&format!("{hash}.png")).is_ok());
        // attachments: any short lower-case alphanumeric extension may be stored (opening risky ones is refused elsewhere)
        assert!(validate_asset_name(&format!("{hash}.pdf")).is_ok());
        assert!(validate_asset_name(&format!("{hash}.tmp")).is_err()); // reserved for atomic writes
        for bad in ["PDF", "toolongext", "a/b", "p.df", ""] {
            assert!(validate_asset_name(&format!("{hash}.{bad}")).is_err(), "{bad}");
        }
        assert!(validate_asset_name(&format!("{hash}.png/../x")).is_err());
        assert!(validate_asset_name("../x.png").is_err());
        assert!(validate_asset_name(&format!("{}.png", "A".repeat(64))).is_err());
    }

    #[test]
    fn save_load_list_round_trip_leaves_no_temp_files() {
        let p = temp_paths("roundtrip");
        write_map(&p, "abc", MAP).unwrap();
        write_map(&p, "abc", &MAP.replace("One", "Two")).unwrap();
        let metas = read_metas(&p).unwrap();
        assert_eq!(metas.len(), 1);
        assert_eq!(metas[0]["title"], "Two");
        assert!(load_map_text(&p, "abc").unwrap().unwrap().contains("Two"));
        assert!(load_map_text(&p, "missing").unwrap().is_none());
        assert!(fs::read_dir(p.maps()).unwrap().flatten().all(|e| e.path().extension().unwrap() == "jsonl"));
        fs::remove_dir_all(&p.root).unwrap();
    }

    #[test]
    fn bad_input_never_touches_disk() {
        let p = temp_paths("reject");
        assert!(write_map(&p, "abc", "{ not json").is_err());
        assert!(write_map(&p, "abc", "  \n").is_err());
        assert!(write_map(&p, "../evil", MAP).is_err());
        assert_eq!(fs::read_dir(p.maps()).unwrap().count(), 0);
        fs::remove_dir_all(&p.root).unwrap();
    }

    #[test]
    fn legacy_json_is_listed_and_replaced_on_save() {
        let p = temp_paths("legacy");
        fs::write(p.maps().join("old.json"), r#"{"v":1,"meta":{"id":"old","title":"Legacy","updatedAt":1},"nodes":{}}"#).unwrap();
        assert_eq!(read_metas(&p).unwrap()[0]["title"], "Legacy");
        assert!(load_map_text(&p, "old").unwrap().unwrap().contains("Legacy"));
        write_map(&p, "old", &MAP.replace("abc", "old")).unwrap();
        assert!(!p.maps().join("old.json").exists());
        assert_eq!(read_metas(&p).unwrap().len(), 1);
        fs::remove_dir_all(&p.root).unwrap();
    }

    #[test]
    fn cache_is_used_only_while_fresh() {
        let p = temp_paths("cache");
        write_map(&p, "abc", MAP).unwrap();
        fs::write(p.cache().join("abc.json"), r#"{"updatedAt":5,"thumb":"<svg/>","search":"one"}"#).unwrap();
        assert_eq!(read_metas(&p).unwrap()[0]["thumb"], "<svg/>");
        fs::write(p.cache().join("abc.json"), r#"{"updatedAt":4,"thumb":"<svg/>"}"#).unwrap(); // stale
        assert!(read_metas(&p).unwrap()[0].get("thumb").is_none());
        fs::remove_dir_all(&p.root).unwrap();
    }

    #[test]
    fn corrupt_and_foreign_files_are_skipped() {
        let p = temp_paths("corrupt");
        write_map(&p, "good", &MAP.replace("abc", "good")).unwrap();
        fs::write(p.maps().join("bad.jsonl"), "{ truncated").unwrap();
        fs::write(p.maps().join("notes.txt"), "ignore me").unwrap();
        assert_eq!(read_metas(&p).unwrap().len(), 1);
        fs::remove_dir_all(&p.root).unwrap();
    }

    #[test]
    fn old_maps_folder_moves_into_the_vault() {
        let root = std::env::temp_dir().join(format!("mindroot-test-migrate-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("maps")).unwrap();
        fs::write(root.join("maps/a.json"), r#"{"meta":{"id":"a","title":"A","updatedAt":1}}"#).unwrap();
        let p = Paths { root: root.clone() };
        p.ensure().unwrap();
        assert!(!root.join("maps").exists());
        assert_eq!(read_metas(&p).unwrap().len(), 1);
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn data_of_the_old_app_is_adopted_once() {
        let base = std::env::temp_dir().join(format!("mindroot-test-adopt-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let (legacy, root) = (base.join(LEGACY_APP_DIR), base.join("app.mindroot.desktop"));
        fs::create_dir_all(legacy.join("vault/maps")).unwrap();
        fs::create_dir_all(legacy.join("vault/assets")).unwrap();
        fs::create_dir_all(legacy.join("vault/templates")).unwrap();
        fs::create_dir_all(legacy.join("vault/.git")).unwrap();
        fs::create_dir_all(legacy.join("plugins/demo")).unwrap();
        fs::create_dir_all(legacy.join("plugin-settings")).unwrap();
        fs::write(legacy.join("vault/maps/abc.jsonl"), MAP).unwrap();
        fs::write(legacy.join("vault/assets/photo.png"), b"asset").unwrap();
        fs::write(legacy.join("vault/templates/start.jsonl"), MAP).unwrap();
        fs::write(legacy.join("vault/.git/HEAD"), "ref: refs/heads/main").unwrap();
        fs::write(legacy.join("plugins/demo/index.js"), "export default {}").unwrap();
        fs::write(legacy.join("plugin-settings/branchmint.ai.json"), r#"{"model":"local-model"}"#).unwrap();
        fs::write(legacy.join("plugin-settings/branchmint.core.json"), r#"{"disabled":["branchmint.ai"]}"#).unwrap();

        let p = Paths { root: root.clone() };
        p.ensure().unwrap();
        assert_eq!(read_metas(&p).unwrap().len(), 1);
        assert_eq!(fs::read(p.assets().join("photo.png")).unwrap(), b"asset");
        assert_eq!(fs::read_to_string(p.templates().join("start.jsonl")).unwrap(), MAP);
        assert!(!p.vault().join(".git").exists());
        assert!(!root.join("plugins").exists());
        assert_eq!(fs::read_to_string(p.settings().join("mindroot.ai.json")).unwrap(), r#"{"model":"local-model"}"#);
        assert_eq!(fs::read_to_string(p.settings().join("mindroot.core.json")).unwrap(), r#"{"disabled":["mindroot.ai"]}"#);
        assert!(!p.settings().join("branchmint.ai.json").exists());
        assert!(legacy.join("vault/maps/abc.jsonl").exists(), "the old folder stays as a backup");
        assert!(legacy.join("vault/.git/HEAD").is_file());
        assert!(legacy.join("plugins/demo/index.js").is_file());

        // A later start must not copy again: a map deleted in the new app stays deleted.
        fs::remove_file(p.maps().join("abc.jsonl")).unwrap();
        p.ensure().unwrap();
        assert_eq!(read_metas(&p).unwrap().len(), 0);
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn percent_decoding() {
        assert_eq!(percent_decode("a%20b%2Fc").unwrap(), "a b/c");
        assert_eq!(percent_decode("%E2%9C%93").unwrap(), "✓");
        assert_eq!(percent_decode("end%2").unwrap(), "end%2");
    }
}
