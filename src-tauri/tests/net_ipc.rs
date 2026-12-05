//! `net_request` and the secrets commands, called through Tauri's real IPC layer.

use std::io::{Read, Write};
use std::net::TcpListener;

use serde_json::{json, Value};
use tauri::test::{get_ipc_response, mock_builder, mock_context, noop_assets, INVOKE_KEY};
use tauri::webview::InvokeRequest;
use tauri::{ipc::{CallbackFn, InvokeBody}, WebviewWindowBuilder};

type W = tauri::WebviewWindow<tauri::test::MockRuntime>;

fn call(w: &W, cmd: &str, args: Value) -> Result<Value, Value> {
    get_ipc_response(
        w,
        InvokeRequest {
            cmd: cmd.into(),
            callback: CallbackFn(0),
            error: CallbackFn(1),
            url: "tauri://localhost".parse().unwrap(),
            body: InvokeBody::Json(args),
            headers: Default::default(),
            invoke_key: INVOKE_KEY.to_string(),
        },
    )
    .map(|r| r.deserialize().unwrap())
}

/// One-shot HTTP server: replies to the first request with `status` and `body`, and returns the raw request text.
fn serve(status: &str, body: Vec<u8>) -> (u16, std::thread::JoinHandle<String>) {
    let l = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = l.local_addr().unwrap().port();
    let status = status.to_string();
    let h = std::thread::spawn(move || {
        let (mut s, _) = l.accept().unwrap();
        let mut buf = vec![0u8; 8192];
        let n = s.read(&mut buf).unwrap();
        let req = String::from_utf8_lossy(&buf[..n]).to_string();
        let head = format!("HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
        let _ = s.write_all(head.as_bytes());
        let _ = s.write_all(&body);
        req
    });
    (port, h)
}

fn set_local_endpoint(w: &W, port: u16) -> String {
    let base = format!("http://127.0.0.1:{port}/v1");
    call(w, "plugin_settings_set", json!({
        "id": "mindroot.ai",
        "json": json!({ "kind": "openai", "baseUrl": base }).to_string(),
    })).unwrap();
    format!("{base}/chat/completions")
}

#[test]
fn net_and_secrets_work_the_way_the_frontend_calls_them() {
    let home = std::env::temp_dir().join(format!("mindroot-net-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&home);
    std::fs::create_dir_all(&home).unwrap();
    std::env::set_var("HOME", &home);
    std::env::set_var("XDG_DATA_HOME", home.join("data"));
    std::env::set_var("APPDATA", &home);
    let app = mindroot_lib::configure(mock_builder()).build(mock_context(noop_assets())).unwrap();
    let w = WebviewWindowBuilder::new(&app, "main", Default::default()).build().unwrap();

    // a normal request: method, headers and body reach the server; status and body come back
    let (port, h) = serve("201 Created", br#"{"ok":true}"#.to_vec());
    let url = set_local_endpoint(&w, port);
    let res = call(&w, "net_request", json!({ "req": {
        "url": url, "method": "POST",
        "headers": { "Content-Type": "application/json" }, "body": "{\"a\":1}"
    }})).unwrap();
    assert_eq!(res["status"], 201);
    assert_eq!(res["body"], r#"{"ok":true}"#);
    let raw = h.join().unwrap().to_lowercase();
    assert!(raw.starts_with("post /v1/chat/completions"), "{raw}");
    assert!(raw.contains("content-type: application/json"), "{raw}");
    assert!(raw.contains("{\"a\":1}"), "{raw}");

    // an error status is data, not an error
    let (port, h) = serve("429 Too Many Requests", b"slow down".to_vec());
    let url = set_local_endpoint(&w, port);
    let res = call(&w, "net_request", json!({ "req": { "url": url, "method": "POST" } })).unwrap();
    assert_eq!(res["status"], 429);
    h.join().unwrap();

    // Redirects are returned to the caller without another network request.
    let (port, h) = serve("307 Temporary Redirect\r\nLocation: /elsewhere", Vec::new());
    let url = set_local_endpoint(&w, port);
    let res = call(&w, "net_request", json!({ "req": { "url": url, "method": "POST" } })).unwrap();
    assert_eq!(res["status"], 307);
    h.join().unwrap();

    // plain http to a non-local host is refused before any connection
    let e = call(&w, "net_request", json!({ "req": { "url": "http://example.com/", "method": "POST" } })).unwrap_err();
    assert!(e.as_str().unwrap().contains("https"), "{e}");
    // other destinations/routes, methods, and caller-supplied host headers are refused
    assert!(call(&w, "net_request", json!({ "req": { "url": format!("http://127.0.0.1:{port}/v1/models"), "method": "POST" } })).is_err());
    assert!(call(&w, "net_request", json!({ "req": { "url": url, "method": "GET" } })).is_err());
    assert!(call(&w, "net_request", json!({ "req": { "url": url, "method": "POST", "headers": { "Host": "example.com" } } })).is_err());

    // the response size is capped at 2 MB
    let (port, h) = serve("200 OK", vec![b'x'; 3 * 1024 * 1024]);
    let url = set_local_endpoint(&w, port);
    let e = call(&w, "net_request", json!({ "req": { "url": url, "method": "POST" } })).unwrap_err();
    assert!(e.as_str().unwrap().contains("超过 2 MB 上限"), "{e}");
    let _ = h.join();

    // a slow server hits the timeout
    let l = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = l.local_addr().unwrap().port();
    let hold = std::thread::spawn(move || {
        let (_s, _) = l.accept().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(1500));
    });
    let url = set_local_endpoint(&w, port);
    let e = call(&w, "net_request", json!({ "req": { "url": url, "method": "POST", "timeoutMs": 300 } })).unwrap_err();
    assert!(e.as_str().unwrap().contains("超时"), "{e}");
    let _ = hold.join();

    // secrets: per plugin, set / get / remove
    assert!(call(&w, "secret_get", json!({ "pluginId": "mindroot.ai", "key": "k" })).unwrap().is_null());
    call(&w, "secret_set", json!({ "pluginId": "mindroot.ai", "key": "k", "value": "S3CRET" })).unwrap();
    assert_eq!(call(&w, "secret_get", json!({ "pluginId": "mindroot.ai", "key": "k" })).unwrap(), "S3CRET");
    assert!(call(&w, "secret_get", json!({ "pluginId": "other.plugin", "key": "k" })).unwrap().is_null());
    call(&w, "secret_remove", json!({ "pluginId": "mindroot.ai", "key": "k" })).unwrap();
    assert!(call(&w, "secret_get", json!({ "pluginId": "mindroot.ai", "key": "k" })).unwrap().is_null());

    // the local file is the only store, including when an older frontend asks to change it
    call(&w, "secret_set", json!({ "pluginId": "mindroot.ai", "key": "k", "value": "S3CRET" })).unwrap();
    call(&w, "secret_store_set", json!({ "mode": "file" })).unwrap();
    assert_eq!(call(&w, "secret_store_get", json!({})).unwrap(), "file");
    assert!(call(&w, "secret_store_set", json!({ "mode": "keychain" })).is_err());
    assert!(call(&w, "secret_store_set", json!({ "mode": "cloud" })).is_err());
    assert_eq!(call(&w, "secret_get", json!({ "pluginId": "mindroot.ai", "key": "k" })).unwrap(), "S3CRET");
    // bad plugin ids and empty keys are refused
    assert!(call(&w, "secret_set", json!({ "pluginId": "", "key": "k", "value": "v" })).is_err());
    assert!(call(&w, "secret_set", json!({ "pluginId": "../x", "key": "k", "value": "v" })).is_err());
    assert!(call(&w, "secret_set", json!({ "pluginId": "a.b", "key": "", "value": "v" })).is_err());

    // secrets never touch the vault or the plugin settings folder
    // (the only file that may hold it is the private secrets file of the app, beside the vault)
    let found = std::process::Command::new("grep").args(["-rl", "S3CRET"]).arg(&home).output().unwrap();
    let found = String::from_utf8_lossy(&found.stdout).to_string();
    let leaked: Vec<&str> = found.lines().filter(|l| !l.ends_with("/secrets.json") || l.contains("/vault/") || l.contains("/plugin-settings/")).collect();
    assert!(leaked.is_empty(), "secret leaked to disk: {leaked:?}");
    assert_eq!(found.lines().count(), 1, "the secret is in the secrets file, and only there: {found}");
    let _ = std::fs::remove_dir_all(&home);
}
