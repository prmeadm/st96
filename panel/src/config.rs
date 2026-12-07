//! Конфигурация сервиса панели. Все секреты приходят только из env.
//!
//! Контракт (`docs/SALE-AGENT-PANEL.md` §3.3): `DATABASE_URL`, `SUPABASE_URL`,
//! `SUPABASE_ANON_KEY`, `PANEL_SECRET`, `PANEL_BASE`, `BIND`.
//! `PANEL_DEV_OPEN=1` разрешён только при bind на loopback (локальная проверка).

use std::net::SocketAddr;

#[derive(Clone, Debug)]
pub struct Config {
    /// Postgres URL (уже с sslmode=require для удалённых хостов).
    pub database_url: String,
    /// База Supabase Auth, без завершающего слэша.
    pub supabase_url: Option<String>,
    pub supabase_anon_key: Option<String>,
    /// Ключ подписи cookie-сессий.
    pub panel_secret: Option<String>,
    /// Префикс монтирования: "" локально или "/admin/product" в проде.
    pub panel_base: String,
    pub bind: String,
    pub dev_open: bool,
}

pub const SESSION_TTL_SECS: i64 = 12 * 60 * 60;
pub const DEV_USER_EMAIL: &str = "dev@localhost";
pub const DEV_CSRF: &str = "dev-open";

fn env_nonempty(key: &str) -> Option<String> {
    std::env::var(key)
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
}

/// Префикс монтирования без завершающего слэша, всегда начинается с `/` (или пуст).
pub fn normalize_base(raw: &str) -> String {
    let mut s = raw.trim().to_string();
    if s.is_empty() || s == "/" {
        return String::new();
    }
    if !s.starts_with('/') {
        s.insert(0, '/');
    }
    while s.ends_with('/') {
        s.pop();
    }
    s
}

/// Supabase требует TLS; в `.env` проекта `sslmode` не указан.
/// Локальный Postgres без TLS не трогаем.
fn with_sslmode(mut url: String) -> String {
    if url.contains("sslmode=") {
        return url;
    }
    let lower = url.to_lowercase();
    let local =
        lower.contains("@127.0.0.1:") || lower.contains("@localhost:") || lower.contains("@[::1]:");
    if local || !(lower.starts_with("postgres://") || lower.starts_with("postgresql://")) {
        return url;
    }
    url.push(if url.contains('?') { '&' } else { '?' });
    url.push_str("sslmode=require");
    url
}

fn is_loopback_host(bind: &str) -> bool {
    // Поддерживаем "127.0.0.1:8091", "localhost:8091", "[::1]:8091".
    bind.parse::<SocketAddr>()
        .map(|addr| addr.ip().is_loopback())
        .unwrap_or_else(|_| {
            let host = bind.rsplit_once(':').map(|(h, _)| h).unwrap_or(bind);
            matches!(
                host.trim_matches(['[', ']']),
                "localhost" | "127.0.0.1" | "::1"
            )
        })
}

impl Config {
    pub fn from_env() -> Result<Self, String> {
        let database_url = env_nonempty("DATABASE_URL")
            .or_else(|| env_nonempty("SUPABASE_DB_URL"))
            .ok_or_else(|| {
                "DATABASE_URL не задан (или SUPABASE_DB_URL для локального запуска)".to_string()
            })?;
        let database_url = with_sslmode(database_url);

        let panel_base = normalize_base(&env_nonempty("PANEL_BASE").unwrap_or_default());
        let bind = env_nonempty("BIND").unwrap_or_else(|| "127.0.0.1:8091".to_string());
        let dev_open = match env_nonempty("PANEL_DEV_OPEN") {
            Some(v) => matches!(v.as_str(), "1" | "true" | "yes" | "on"),
            None => false,
        };

        if bind.parse::<SocketAddr>().is_err() {
            return Err(format!("BIND должен быть host:port, получено «{bind}»"));
        }
        if dev_open && !is_loopback_host(&bind) {
            return Err(format!(
                "PANEL_DEV_OPEN=1 допустим только при bind на loopback, а BIND={bind}. \
                 Уберите PANEL_DEV_OPEN или слушайте 127.0.0.1."
            ));
        }

        let supabase_url =
            env_nonempty("SUPABASE_URL").map(|u| u.trim_end_matches('/').to_string());
        let supabase_anon_key = env_nonempty("SUPABASE_ANON_KEY");
        let panel_secret = env_nonempty("PANEL_SECRET");

        if !dev_open {
            if supabase_url.is_none() {
                return Err("SUPABASE_URL не задан".to_string());
            }
            if supabase_anon_key.is_none() {
                return Err("SUPABASE_ANON_KEY не задан".to_string());
            }
            match panel_secret.as_deref() {
                None => return Err("PANEL_SECRET не задан".to_string()),
                Some(s) if s.len() < 16 => {
                    return Err(
                        "PANEL_SECRET слишком короткий: нужно не менее 16 символов".to_string()
                    )
                }
                _ => {}
            }
        }

        Ok(Self {
            database_url,
            supabase_url,
            supabase_anon_key,
            panel_secret,
            panel_base,
            bind,
            dev_open,
        })
    }

    /// Внутренний URL с учётом префикса: `url("/agents/x")` → `/admin/product/agents/x`.
    pub fn url(&self, path: &str) -> String {
        if self.panel_base.is_empty() {
            if path.is_empty() {
                "/".to_string()
            } else {
                path.to_string()
            }
        } else if path.is_empty() {
            self.panel_base.clone()
        } else {
            format!("{}{}", self.panel_base, path)
        }
    }

    pub fn cookie_path(&self) -> &str {
        if self.panel_base.is_empty() {
            "/"
        } else {
            &self.panel_base
        }
    }

    /// Прод всегда за https; локально PANEL_BASE пустой.
    pub fn secure_cookie(&self) -> bool {
        !self.panel_base.is_empty()
    }

    /// Разрешаем только внутренние пути после логина (без open redirect).
    pub fn safe_next(&self, raw: Option<&str>) -> Option<String> {
        let raw = raw?.trim();
        if !raw.starts_with('/') || raw.starts_with("//") || raw.contains("://") {
            return None;
        }
        if !self.panel_base.is_empty() {
            if !(raw == self.panel_base
                || raw.starts_with(&format!("{}/", self.panel_base))
                || raw == format!("{}/", self.panel_base))
            {
                return None;
            }
        }
        Some(raw.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base_normalization() {
        assert_eq!(normalize_base(""), "");
        assert_eq!(normalize_base("/"), "");
        assert_eq!(normalize_base("admin/product/"), "/admin/product");
        assert_eq!(normalize_base("/admin/product/"), "/admin/product");
    }

    #[test]
    fn sslmode_is_added_for_remote_only() {
        assert_eq!(
            with_sslmode("postgres://u:p@db.example.com:5432/postgres".into()),
            "postgres://u:p@db.example.com:5432/postgres?sslmode=require"
        );
        assert_eq!(
            with_sslmode("postgres://u:p@db.example.com:5432/postgres?x=1".into()),
            "postgres://u:p@db.example.com:5432/postgres?x=1&sslmode=require"
        );
        assert_eq!(
            with_sslmode("postgres://u:p@localhost:5432/postgres".into()),
            "postgres://u:p@localhost:5432/postgres"
        );
    }

    #[test]
    fn loopback_detection() {
        assert!(is_loopback_host("127.0.0.1:8091"));
        assert!(is_loopback_host("localhost:8091"));
        assert!(is_loopback_host("[::1]:8091"));
        assert!(!is_loopback_host("0.0.0.0:8091"));
        assert!(!is_loopback_host("10.0.0.5:8091"));
    }

    #[test]
    fn safe_next_respects_base() {
        let cfg = Config {
            database_url: String::new(),
            supabase_url: None,
            supabase_anon_key: None,
            panel_secret: None,
            panel_base: "/admin/product".into(),
            bind: "127.0.0.1:8091".into(),
            dev_open: false,
        };
        assert_eq!(
            cfg.safe_next(Some("/admin/product/agents/x")),
            Some("/admin/product/agents/x".to_string())
        );
        assert_eq!(cfg.safe_next(Some("/other")), None);
        assert_eq!(cfg.safe_next(Some("//evil.example")), None);
        assert_eq!(cfg.safe_next(Some("https://evil.example")), None);
    }
}
