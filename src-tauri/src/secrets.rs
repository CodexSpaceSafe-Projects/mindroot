//! Built-in feature credentials live in the local application data directory, outside the vault.

use std::collections::BTreeMap;
use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};

use tauri::{AppHandle, Runtime};

use crate::storage::{paths, validate_plugin_id, CmdResult};

/// Secrets in the user’s application data directory. New files have mode 0600 on Unix.
struct FileStore {
    path: PathBuf,
    lock: Mutex<()>,
}

impl FileStore {
    fn new(path: PathBuf) -> Self {
        Self { path, lock: Mutex::new(()) }
    }

    fn read(&self, replace_corrupt: bool) -> CmdResult<BTreeMap<String, String>> {
        match fs::read(&self.path) {
            Ok(bytes) => match serde_json::from_slice(&bytes) {
                Err(_) if replace_corrupt => Ok(BTreeMap::new()),
                contents => contents.map_err(|e| format!("密钥文件已损坏（{e}）。请重新保存密钥。")),
            },
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(BTreeMap::new()),
            Err(e) => Err(format!("密钥文件：{e}")),
        }
    }

    /// Write through a temporary file that is private from the moment it exists, then rename.
    fn write(&self, all: &BTreeMap<String, String>) -> CmdResult<()> {
        if all.is_empty() {
            return match fs::remove_file(&self.path) {
                Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(format!("密钥文件：{e}")),
                _ => Ok(()),
            };
        }
        if let Some(dir) = self.path.parent() {
            fs::create_dir_all(dir).map_err(|e| format!("密钥文件：{e}"))?;
        }
        let tmp = self.path.with_extension("tmp");
        let _ = fs::remove_file(&tmp);
        let mut opts = fs::OpenOptions::new();
        opts.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            opts.mode(0o600);
        }
        let bytes = serde_json::to_vec_pretty(all).map_err(|e| e.to_string())?;
        let mut file = opts.open(&tmp).map_err(|e| format!("密钥文件：{e}"))?;
        let synced = file.write_all(&bytes).and_then(|_| file.sync_all());
        drop(file);
        let saved = synced.and_then(|_| fs::rename(&tmp, &self.path));
        if saved.is_err() {
            let _ = fs::remove_file(&tmp);
        }
        saved.map_err(|e| format!("密钥文件：{e}"))
    }

    fn get(&self, account: &str) -> CmdResult<Option<String>> {
        let _guard = self.lock.lock().unwrap();
        Ok(self.read(false)?.get(account).cloned())
    }

    fn set(&self, account: &str, value: &str) -> CmdResult<()> {
        let _guard = self.lock.lock().unwrap();
        // Allow restoring credentials after invalid JSON, but propagate file access errors.
        let mut all = self.read(true)?;
        all.insert(account.into(), value.into());
        self.write(&all)
    }

    fn remove(&self, account: &str) -> CmdResult<()> {
        let _guard = self.lock.lock().unwrap();
        let mut all = self.read(false)?;
        if all.remove(account).is_some() {
            return self.write(&all);
        }
        Ok(())
    }
}

static STORE: OnceLock<FileStore> = OnceLock::new();

fn store<R: Runtime>(app: &AppHandle<R>) -> CmdResult<&'static FileStore> {
    if let Some(store) = STORE.get() {
        return Ok(store);
    }
    let path = paths(app)?.root.join("secrets.json");
    Ok(STORE.get_or_init(|| FileStore::new(path)))
}

fn account(plugin_id: &str, key: &str) -> CmdResult<String> {
    validate_plugin_id(plugin_id)?;
    if key.is_empty() || key.len() > 128 || key.chars().any(|c| c.is_control()) {
        return Err("无效的密钥标识".into());
    }
    Ok(format!("{plugin_id}/{key}"))
}

#[tauri::command]
pub fn secret_get<R: Runtime>(app: AppHandle<R>, plugin_id: String, key: String) -> CmdResult<Option<String>> {
    store(&app)?.get(&account(&plugin_id, &key)?)
}

#[tauri::command]
pub fn secret_set<R: Runtime>(app: AppHandle<R>, plugin_id: String, key: String, value: String) -> CmdResult<()> {
    store(&app)?.set(&account(&plugin_id, &key)?, &value)
}

#[tauri::command]
pub fn secret_remove<R: Runtime>(app: AppHandle<R>, plugin_id: String, key: String) -> CmdResult<()> {
    store(&app)?.remove(&account(&plugin_id, &key)?)
}

/// Kept for compatibility with earlier frontends.
#[tauri::command]
pub fn secret_store_get() -> &'static str {
    "file"
}

#[tauri::command]
pub fn secret_store_set(mode: String) -> CmdResult<()> {
    match mode.trim() {
        "file" => Ok(()),
        "keychain" => Err("此版本使用本机文件保存密钥。曾存入系统钥匙串的密钥需要重新输入。".into()),
        _ => Err("未知的密钥存储位置".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("mindroot-secrets-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn the_file_keeps_secrets_private_and_out_of_the_vault() {
        let root = temp_root("file");
        let path = root.join("secrets.json");
        let store = FileStore::new(path.clone());

        store.set("mindroot.ai/apikey", "test-key").unwrap();
        store.set("mindroot.cloud/session", "test-token").unwrap();
        assert!(path.exists() && !root.join("vault").join("secrets.json").exists());
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(fs::metadata(&path).unwrap().permissions().mode() & 0o777, 0o600);
        }

        let again = FileStore::new(path.clone());
        assert_eq!(again.get("mindroot.cloud/session").unwrap().as_deref(), Some("test-token"));
        store.remove("mindroot.cloud/session").unwrap();
        assert_eq!(again.get("mindroot.cloud/session").unwrap(), None);
        assert_eq!(again.get("mindroot.ai/apikey").unwrap().as_deref(), Some("test-key"));
        store.remove("mindroot.ai/apikey").unwrap();
        assert!(!path.exists());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn an_existing_file_is_read_even_if_the_old_mode_was_keychain() {
        let root = temp_root("upgrade");
        let path = root.join("secrets.json");
        fs::write(&path, br#"{"mindroot.ai/apikey":"existing-key"}"#).unwrap();
        fs::write(root.join("secret-store"), "keychain").unwrap();

        let store = FileStore::new(path);
        assert_eq!(store.get("mindroot.ai/apikey").unwrap().as_deref(), Some("existing-key"));
        assert_eq!(store.get("mindroot.cloud/session").unwrap(), None);
        assert_eq!(secret_store_get(), "file");
        assert!(secret_store_set("keychain".into()).is_err());
        assert!(secret_store_set("file".into()).is_ok());
        assert_eq!(store.get("mindroot.ai/apikey").unwrap().as_deref(), Some("existing-key"));
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn resaving_a_credential_repairs_invalid_json() {
        let root = temp_root("damaged");
        let path = root.join("secrets.json");
        fs::write(&path, b"{not json").unwrap();
        let store = FileStore::new(path);

        assert!(store.get("mindroot.ai/apikey").unwrap_err().contains("已损坏"));
        store.set("mindroot.ai/apikey", "new-key").unwrap();
        assert_eq!(store.get("mindroot.ai/apikey").unwrap().as_deref(), Some("new-key"));
        fs::remove_dir_all(root).unwrap();
    }
}
