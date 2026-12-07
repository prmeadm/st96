//! Вход: Supabase GoTrue password grant → проверка email в `crm.admins` →
//! подписанная HMAC-SHA256 cookie-сессия на 12 часов (HttpOnly, SameSite=Lax).

use axum::extract::FromRequestParts;
use axum::http::header::COOKIE;
use axum::http::request::Parts;
use axum::http::HeaderMap;
use axum::response::{IntoResponse, Redirect, Response};
use base64::engine::general_purpose::URL_SAFE_NO_PAD as B64;
use base64::Engine;
use chrono::Utc;
use hmac::{Hmac, Mac};
use serde::{Deserialize, Serialize};
use sha2::Sha256;

use crate::config::{Config, DEV_CSRF, DEV_USER_EMAIL, SESSION_TTL_SECS};
use crate::state::AppState;

type HmacSha256 = Hmac<Sha256>;

pub const COOKIE_NAME: &str = "st96_panel";
const SECRET_FALLBACK: &str = "dev-open-no-secret";

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Session {
    /// email администратора
    pub sub: String,
    pub uid: String,
    pub role: String,
    pub exp: i64,
    pub csrf: String,
    #[serde(default)]
    pub dev: bool,
}

fn secret(cfg: &Config) -> &[u8] {
    cfg.panel_secret
        .as_deref()
        .unwrap_or(SECRET_FALLBACK)
        .as_bytes()
}

fn random_hex(bytes: usize) -> String {
    let mut buf = vec![0u8; bytes];
    if getrandom::fill(&mut buf).is_err() {
        // Крайний случай: время + pid. Кука всё равно подписана HMAC.
        let seed = format!(
            "{}-{}",
            Utc::now().timestamp_nanos_opt().unwrap_or_default(),
            std::process::id()
        );
        buf = seed.bytes().cycle().take(bytes).collect();
    }
    let mut out = String::with_capacity(bytes * 2);
    for b in buf {
        out.push_str(&format!("{b:02x}"));
    }
    out
}

pub fn new_session(email: &str, uid: &str, role: &str, dev: bool) -> Session {
    Session {
        sub: email.to_string(),
        uid: uid.to_string(),
        role: role.to_string(),
        exp: Utc::now().timestamp() + SESSION_TTL_SECS,
        csrf: random_hex(16),
        dev,
    }
}

pub fn sign(cfg: &Config, session: &Session) -> String {
    let payload = serde_json::to_vec(session).unwrap_or_default();
    let body = B64.encode(payload);
    let mut mac = HmacSha256::new_from_slice(secret(cfg)).expect("HMAC accepts any key length");
    mac.update(body.as_bytes());
    let sig = B64.encode(mac.finalize().into_bytes());
    format!("{body}.{sig}")
}

pub fn verify(cfg: &Config, token: &str) -> Option<Session> {
    let (body, sig) = token.split_once('.')?;
    let sig = B64.decode(sig).ok()?;
    let mut mac = HmacSha256::new_from_slice(secret(cfg)).ok()?;
    mac.update(body.as_bytes());
    mac.verify_slice(&sig).ok()?;
    let bytes = B64.decode(body).ok()?;
    let session: Session = serde_json::from_slice(&bytes).ok()?;
    if session.exp <= Utc::now().timestamp() {
        return None;
    }
    Some(session)
}

fn raw_cookie(headers: &HeaderMap) -> Option<String> {
    headers
        .get_all(COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|s| s.split(';'))
        .find_map(|part| {
            let (name, value) = part.trim().split_once('=')?;
            if name.trim() == COOKIE_NAME {
                Some(value.trim().to_string())
            } else {
                None
            }
        })
}

pub fn session_from_headers(cfg: &Config, headers: &HeaderMap) -> Option<Session> {
    verify(cfg, &raw_cookie(headers)?)
}

fn cookie_attrs(cfg: &Config, secure: bool) -> String {
    let secure = secure || cfg.secure_cookie();
    format!(
        "Path={}; HttpOnly; SameSite=Lax{}",
        cfg.cookie_path(),
        if secure { "; Secure" } else { "" }
    )
}

pub fn session_set_cookie(cfg: &Config, token: &str, secure: bool) -> String {
    format!(
        "{COOKIE_NAME}={token}; Max-Age={SESSION_TTL_SECS}; {}",
        cookie_attrs(cfg, secure)
    )
}

pub fn clear_cookie(cfg: &Config, secure: bool) -> String {
    format!("{COOKIE_NAME}=; Max-Age=0; {}", cookie_attrs(cfg, secure))
}

/// `Secure` ставим и за прокси с https (X-Forwarded-Proto).
pub fn request_is_https(headers: &HeaderMap) -> bool {
    headers
        .get("x-forwarded-proto")
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.eq_ignore_ascii_case("https"))
}

/// Аутентифицированный администратор в текущем запросе.
#[derive(Clone, Debug)]
pub struct CurrentUser {
    pub email: String,
    pub role: String,
    pub csrf: String,
    pub dev: bool,
}

pub fn csrf_ok(user: &CurrentUser, form_csrf: Option<&str>) -> bool {
    match form_csrf {
        Some(v) if user.dev && v == DEV_CSRF => true,
        Some(v) => !user.csrf.is_empty() && v == user.csrf,
        None => false,
    }
}

/// Отказ доступа: редирект на страницу входа (с сохранением куда шли).
pub struct NeedLogin(pub String);

impl IntoResponse for NeedLogin {
    fn into_response(self) -> Response {
        Redirect::to(&self.0).into_response()
    }
}

impl FromRequestParts<AppState> for CurrentUser {
    type Rejection = NeedLogin;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        if let Some(session) = session_from_headers(&state.cfg, &parts.headers) {
            return Ok(CurrentUser {
                email: session.sub,
                role: session.role,
                csrf: session.csrf,
                dev: session.dev,
            });
        }
        if state.cfg.dev_open {
            // Только loopback (проверено в Config::from_env) и только без cookie.
            return Ok(CurrentUser {
                email: DEV_USER_EMAIL.to_string(),
                role: "dev".to_string(),
                csrf: DEV_CSRF.to_string(),
                dev: true,
            });
        }
        let mut login = state.cfg.url("/login");
        if let Some(next) = parts.uri.path_and_query().map(|p| p.as_str()) {
            let mut ser = form_urlencoded::Serializer::new(String::new());
            ser.append_pair("next", next);
            login.push('?');
            login.push_str(&ser.finish());
        }
        Err(NeedLogin(login))
    }
}

// ── Supabase GoTrue ──────────────────────────────────────────────────────────

#[derive(Debug)]
pub enum LoginError {
    InvalidCredentials,
    Upstream(String),
    Config(String),
}

impl LoginError {
    pub fn message(&self) -> &'static str {
        match self {
            LoginError::InvalidCredentials => "Неверный email или пароль.",
            LoginError::Upstream(_) => "Сервис входа Supabase недоступен. Попробуйте позже.",
            LoginError::Config(_) => {
                "Вход не настроен: проверьте SUPABASE_URL и SUPABASE_ANON_KEY."
            }
        }
    }

    /// Техническая деталь для лога сервиса (не для пользователя).
    pub fn detail(&self) -> Option<&str> {
        match self {
            LoginError::InvalidCredentials => None,
            LoginError::Upstream(d) | LoginError::Config(d) => Some(d.as_str()),
        }
    }
}

#[derive(Serialize)]
struct Grant<'a> {
    email: &'a str,
    password: &'a str,
}

#[derive(Deserialize)]
struct TokenResponse {
    access_token: Option<String>,
    user: Option<AuthUser>,
}

#[derive(Deserialize)]
#[allow(dead_code)]
struct AuthUser {
    id: Option<String>,
    email: Option<String>,
}

/// Password grant в Supabase Auth; возвращает email из ответа (или введённый).
pub async fn supabase_login(
    cfg: &Config,
    http: &reqwest::Client,
    email: &str,
    password: &str,
) -> Result<String, LoginError> {
    let base = cfg
        .supabase_url
        .as_deref()
        .ok_or_else(|| LoginError::Config("SUPABASE_URL".into()))?;
    let anon = cfg
        .supabase_anon_key
        .as_deref()
        .ok_or_else(|| LoginError::Config("SUPABASE_ANON_KEY".into()))?;

    let url = format!("{base}/auth/v1/token?grant_type=password");
    let resp = http
        .post(&url)
        .header("apikey", anon)
        .header("Authorization", format!("Bearer {anon}"))
        .json(&Grant { email, password })
        .send()
        .await
        .map_err(|e| LoginError::Upstream(e.to_string()))?;

    let status = resp.status();
    if status.as_u16() == 400 || status.as_u16() == 401 {
        return Err(LoginError::InvalidCredentials);
    }
    if !status.is_success() {
        return Err(LoginError::Upstream(format!("HTTP {status}")));
    }
    let data: TokenResponse = resp
        .json()
        .await
        .map_err(|e| LoginError::Upstream(format!("bad json: {e}")))?;
    if data.access_token.as_deref().unwrap_or("").is_empty() {
        return Err(LoginError::Upstream("empty access_token".into()));
    }
    Ok(data
        .user
        .and_then(|u| u.email)
        .unwrap_or_else(|| email.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cfg() -> Config {
        Config {
            database_url: String::new(),
            supabase_url: Some("https://example.supabase.co".into()),
            supabase_anon_key: Some("anon".into()),
            panel_secret: Some("0123456789abcdef0123456789abcdef".into()),
            panel_base: "/admin/product".into(),
            bind: "127.0.0.1:8091".into(),
            dev_open: false,
        }
    }

    fn user(csrf: &str, dev: bool) -> CurrentUser {
        CurrentUser {
            email: "admin@example.com".into(),
            role: "owner".into(),
            csrf: csrf.into(),
            dev,
        }
    }

    #[test]
    fn session_roundtrip() {
        let cfg = cfg();
        let session = new_session("admin@example.com", "uid-1", "owner", false);
        let token = sign(&cfg, &session);
        let parsed = verify(&cfg, &token).expect("session must verify");
        assert_eq!(parsed.sub, "admin@example.com");
        assert_eq!(parsed.uid, "uid-1");
        assert_eq!(parsed.role, "owner");
        assert!(!parsed.dev);
    }

    #[test]
    fn tampered_session_is_rejected() {
        let cfg = cfg();
        let session = new_session("admin@example.com", "uid-1", "owner", false);
        let token = sign(&cfg, &session);
        let mut tampered = token.clone();
        let first = tampered.chars().next().unwrap();
        let replacement = if first == 'a' { 'b' } else { 'a' };
        tampered.replace_range(0..1, &replacement.to_string());
        assert!(verify(&cfg, &tampered).is_none());
    }

    #[test]
    fn expired_session_is_rejected() {
        let cfg = cfg();
        let mut session = new_session("admin@example.com", "uid-1", "owner", false);
        session.exp = Utc::now().timestamp() - 1;
        let token = sign(&cfg, &session);
        assert!(verify(&cfg, &token).is_none());
    }

    #[test]
    fn cookie_is_http_only_and_scoped_to_base() {
        let cfg = cfg();
        let cookie = session_set_cookie(&cfg, "token", false);
        assert!(cookie.contains("HttpOnly"));
        assert!(cookie.contains("SameSite=Lax"));
        assert!(cookie.contains("Max-Age=43200"));
        assert!(cookie.contains("Path=/admin/product"));
        assert!(cookie.contains("; Secure"));
        let cleared = clear_cookie(&cfg, false);
        assert!(cleared.contains("Max-Age=0"));
    }

    #[test]
    fn csrf_check() {
        let dev = user(DEV_CSRF, true);
        assert!(csrf_ok(&dev, Some(DEV_CSRF)));
        assert!(!csrf_ok(&dev, Some("nope")));

        let normal = user("abc123", false);
        assert!(csrf_ok(&normal, Some("abc123")));
        assert!(!csrf_ok(&normal, None));
        assert!(!csrf_ok(&normal, Some(DEV_CSRF)));
    }
}
