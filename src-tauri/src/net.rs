//! The AI assistant's native HTTP client only sends requests to its saved endpoint.

use std::time::Duration;

use reqwest::header::{HeaderMap, HeaderName, HeaderValue};
use reqwest::{redirect::Policy, Url};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Runtime};

use crate::storage::{plugin_settings_get, CmdResult};

const MAX_BODY: usize = 2 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS: u64 = 60_000;
const MAX_TIMEOUT_MS: u64 = 300_000;

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum ApiKind {
    OpenAi,
    Anthropic,
}

impl ApiKind {
    fn accepts_header(&self, name: &str) -> bool {
        match self {
            Self::OpenAi => matches!(name, "authorization" | "content-type"),
            Self::Anthropic => matches!(name, "x-api-key" | "anthropic-version" | "content-type"),
        }
    }
}

#[derive(Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct AiEndpoint {
    kind: ApiKind,
    base_url: String,
}

impl Default for AiEndpoint {
    fn default() -> Self {
        Self { kind: ApiKind::OpenAi, base_url: "https://openrouter.ai/api/v1".into() }
    }
}

impl AiEndpoint {
    fn url(&self) -> CmdResult<Url> {
        let base = check_url(self.base_url.trim())?;
        let base = base.as_str().trim_end_matches('/');
        let suffix = match self.kind {
            ApiKind::OpenAi => "/chat/completions",
            ApiKind::Anthropic if base.ends_with("/v1") => "/messages",
            ApiKind::Anthropic => "/v1/messages",
        };
        check_url(&format!("{base}{suffix}"))
    }

    fn check_request(&self, req: &NetRequest) -> CmdResult<(Url, HeaderMap)> {
        if !req.method.as_ref().is_some_and(|method| method.eq_ignore_ascii_case("POST")) {
            return Err("AI 服务仅支持 POST 请求".into());
        }
        let url = check_url(&req.url)?;
        if url != self.url()? {
            return Err("请求地址须与 AI 助手设置中保存的 API 地址匹配".into());
        }
        let mut headers = HeaderMap::new();
        for (key, value) in &req.headers {
            let name = HeaderName::from_bytes(key.as_bytes()).map_err(|_| format!("无效的请求头名称：{key:?}"))?;
            if !self.kind.accepts_header(name.as_str()) {
                return Err(format!("AI 请求不允许使用此请求头：{key:?}"));
            }
            let value = HeaderValue::from_str(value).map_err(|_| format!("请求头的值无效：{key:?}"))?;
            headers.insert(name, value);
        }
        Ok((url, headers))
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetRequest {
    pub url: String,
    #[serde(default)]
    pub method: Option<String>,
    #[serde(default)]
    pub headers: std::collections::HashMap<String, String>,
    #[serde(default)]
    pub body: Option<String>,
    #[serde(default)]
    pub timeout_ms: Option<u64>,
}

#[derive(Serialize)]
pub struct NetResponse {
    pub status: u16,
    pub body: String,
}

/// API addresses use HTTPS, or HTTP for a loopback model configured by the user.
fn check_url(raw: &str) -> CmdResult<Url> {
    let url = Url::parse(raw).map_err(|_| "无效的 AI 服务网址".to_string())?;
    if !url.username().is_empty() || url.password().is_some() || url.query().is_some() || url.fragment().is_some() {
        return Err("AI 服务网址不能包含登录信息、查询参数或片段".into());
    }
    let local = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    match url.scheme() {
        "https" => Ok(url),
        "http" if local => Ok(url),
        _ => Err("请使用 https:// 地址，只有本机地址可以使用 http".into()),
    }
}

#[tauri::command]
pub async fn net_request<R: Runtime>(app: AppHandle<R>, req: NetRequest) -> CmdResult<NetResponse> {
    let endpoint: AiEndpoint = match plugin_settings_get(app, "mindroot.ai".into())? {
        Some(settings) => serde_json::from_str(&settings).map_err(|_| "无法读取 AI 助手的 API 设置，请重新保存设置。".to_string())?,
        None => AiEndpoint::default(),
    };
    let (url, headers) = endpoint.check_request(&req)?;
    let timeout = Duration::from_millis(req.timeout_ms.unwrap_or(DEFAULT_TIMEOUT_MS).clamp(100, MAX_TIMEOUT_MS));
    // No redirects: a redirect could send the request (and its key) to a host the checks never saw.
    let client = reqwest::Client::builder()
        .redirect(Policy::none())
        .timeout(timeout)
        .user_agent("Mindroot")
        .build()
        .map_err(|e| e.to_string())?;
    let mut builder = client.post(url).headers(headers);
    if let Some(body) = req.body {
        builder = builder.body(body);
    }
    let mut res = builder.send().await.map_err(describe)?;
    let status = res.status().as_u16();
    let mut buf: Vec<u8> = Vec::new();
    while let Some(chunk) = res.chunk().await.map_err(describe)? {
        if buf.len() + chunk.len() > MAX_BODY {
            return Err("响应超过 2 MB 上限".into());
        }
        buf.extend_from_slice(&chunk);
    }
    Ok(NetResponse { status, body: String::from_utf8_lossy(&buf).into_owned() })
}

fn describe(e: reqwest::Error) -> String {
    if e.is_timeout() {
        "请求超时".into()
    } else if e.is_connect() {
        "无法连接服务器".into()
    } else {
        // reqwest errors can contain the URL; strip it so a key in a query string is never shown
        e.without_url().to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn request(url: &str) -> NetRequest {
        NetRequest {
            url: url.into(),
            method: Some("POST".into()),
            headers: Default::default(),
            body: None,
            timeout_ms: None,
        }
    }

    #[test]
    fn ai_endpoints_use_the_selected_provider_and_its_exact_route() {
        let default: AiEndpoint = serde_json::from_str(r#"{"model":"local-model"}"#).unwrap();
        assert_eq!(default.url().unwrap().as_str(), "https://openrouter.ai/api/v1/chat/completions");

        let local: AiEndpoint = serde_json::from_str(r#"{"kind":"openai","baseUrl":" http://[::1]:8080/gateway/v1// "}"#).unwrap();
        let url = "http://[::1]:8080/gateway/v1/chat/completions";
        assert!(local.check_request(&request(url)).is_ok());
        assert!(local.check_request(&request("http://[::1]:8081/gateway/v1/chat/completions")).is_err());
        assert!(local.check_request(&request("http://[::1]:8080/gateway/v1/models")).is_err());

        for base in ["https://llm.example/api", "https://llm.example/api/v1/"] {
            let endpoint = AiEndpoint { kind: ApiKind::Anthropic, base_url: base.into() };
            assert_eq!(endpoint.url().unwrap().as_str(), "https://llm.example/api/v1/messages");
        }
    }

    #[test]
    fn credentials_in_urls_and_non_ai_methods_or_headers_are_refused() {
        for raw in ["http://llm.example/v1", "https://llm.example/v1?test=true", "https://llm.example/v1#part", "https://account@llm.example/v1"] {
            assert!(check_url(raw).is_err());
        }

        let endpoint = AiEndpoint::default();
        let mut req = request(endpoint.url().unwrap().as_str());
        req.headers.insert("Authorization".into(), "Bearer test-key".into());
        assert!(endpoint.check_request(&req).is_ok());
        req.headers.insert("Host".into(), "llm.example".into());
        assert!(endpoint.check_request(&req).is_err());
        req.headers.clear();
        req.method = Some("GET".into());
        assert!(endpoint.check_request(&req).is_err());
    }
}
