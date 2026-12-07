//! ST96 · внутренняя панель продукта «Sale AI-агент».
//!
//! Отдельный Rust-сервис (axum + maud + sqlx/Postgres), первый кусок будущей
//! админки на Rust. Контракт — `docs/SALE-AGENT-PANEL.md`.

mod auth;
mod config;
mod db;
mod db_source;
mod model;
mod product;
mod state;
mod ui;

use std::fmt::Display;
use std::sync::Arc;
use std::time::Duration;

use axum::body::Bytes;
use axum::extract::{Path, Query, State};
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::response::{Html, IntoResponse, Redirect, Response};
use axum::routing::{get, post};
use axum::{Form, Router};
use serde::Deserialize;

use crate::auth::CurrentUser;
use crate::config::Config;
use crate::product::product_settings_json;
use crate::state::AppState;
use crate::ui::agent::PageData;

const STYLE_CSS: &str = include_str!("style.css");

#[tokio::main]
async fn main() {
    if let Err(err) = run().await {
        eprintln!("panel: {err}");
        std::process::exit(1);
    }
}

async fn run() -> Result<(), String> {
    let cfg = Config::from_env()?;

    let pool = db::connect(&cfg.database_url)
        .await
        .map_err(|e| format!("не удалось подключиться к Postgres: {e}"))?;
    db::ping(&pool)
        .await
        .map_err(|e| format!("проверка соединения с Postgres не прошла: {e}"))?;

    let http = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|e| format!("не удалось создать HTTP-клиент: {e}"))?;

    let base_display = if cfg.panel_base.is_empty() {
        "—".to_string()
    } else {
        cfg.panel_base.clone()
    };
    let auth_mode = if cfg.dev_open {
        "PANEL_DEV_OPEN (вход отключён)"
    } else {
        "Supabase + crm.admins"
    };
    println!("panel: Postgres OK");
    println!(
        "panel: base «{base_display}», auth: {auth_mode}, bind {}",
        cfg.bind
    );

    let state = AppState {
        cfg: Arc::new(cfg.clone()),
        pool,
        http,
    };
    let app = router(&cfg).with_state(state);

    let listener = tokio::net::TcpListener::bind(&cfg.bind)
        .await
        .map_err(|e| format!("не удалось занять {}: {e}", cfg.bind))?;
    println!("panel: слушает http://{}", cfg.bind);
    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
        .map_err(|e| format!("сервер остановлен с ошибкой: {e}"))
}

fn router(cfg: &Config) -> Router<AppState> {
    let base = cfg.panel_base.as_str();
    let p = |path: &str| format!("{base}{path}");

    let mut router = Router::new()
        .route(&p("/"), get(dashboard))
        .route(&p("/healthz"), get(healthz))
        .route(&p("/style.css"), get(style_css))
        .route(&p("/login"), get(login_page).post(login_submit))
        .route(&p("/logout"), post(logout))
        .route(&p("/agents/{id}"), get(agent_page))
        .route(&p("/agents/{id}/toggle"), post(toggle_agent))
        .route(&p("/agents/{id}/db"), get(db_source_page).post(db_source_submit))
        .route(&p("/settings"), get(settings_page).post(settings_save));

    // Healthcheck без префикса — удобно для systemd/nginx, когда base не пуст.
    if !base.is_empty() {
        router = router.route("/healthz", get(healthz));
    }
    router
}

// ── Ошибки ───────────────────────────────────────────────────────────────────

struct AppError;

fn internal(err: impl Display) -> AppError {
    eprintln!("panel: {err}");
    AppError
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let body = "<!doctype html><html lang=\"ru\"><meta charset=\"utf-8\">\
                    <title>Ошибка панели</title>\
                    <body style=\"font:15px/1.5 system-ui,sans-serif;padding:40px;color:#232a3b\">\
                    <h1 style=\"font-size:20px\">Внутренняя ошибка панели</h1>\
                    <p>Запрос не выполнен. Данные не изменены. Попробуйте обновить страницу.</p>\
                    </body></html>";
        (StatusCode::INTERNAL_SERVER_ERROR, Html(body.to_string())).into_response()
    }
}

// ── Дашборд ──────────────────────────────────────────────────────────────────

#[derive(Deserialize, Default)]
struct DashQuery {
    filter: Option<String>,
}

async fn dashboard(
    State(st): State<AppState>,
    user: CurrentUser,
    Query(q): Query<DashQuery>,
) -> Result<Html<String>, AppError> {
    let filter = match q.filter.as_deref() {
        Some("active") => "active",
        Some("paused") => "paused",
        Some("soon") => "soon",
        _ => "all",
    };
    let agents = db::list_agents(&st.pool).await.map_err(internal)?;
    let pending = db::pending_db_requests(&st.pool).await.unwrap_or_default();
    let markup = ui::dashboard::render(&st.cfg, &user, &agents, filter, &pending);
    Ok(Html(markup.into_string()))
}

// ── Карточка агента ──────────────────────────────────────────────────────────

async fn agent_page(
    State(st): State<AppState>,
    user: CurrentUser,
    Path(id): Path<String>,
) -> Result<Response, AppError> {
    let Some(agent) = db::find_agent(&st.pool, &id).await.map_err(internal)? else {
        let markup = ui::error::not_found(&st.cfg, &user);
        return Ok((StatusCode::NOT_FOUND, Html(markup.into_string())).into_response());
    };
    let settings = db::load_product_settings(&st.pool)
        .await
        .map_err(internal)?;
    let detail = db::load_agent_detail(&st.pool, &id)
        .await
        .map_err(internal)?;
    let markup = ui::agent::render(&PageData {
        cfg: &st.cfg,
        user: &user,
        agent: &agent,
        detail: &detail,
        settings: &settings,
    });
    Ok(Html(markup.into_string()).into_response())
}

// ── Каталог из БД клиента (техрежим) ────────────────────────────────────────

#[derive(Deserialize, Default)]
struct DbSourceQuery {
    saved: Option<String>,
    cleared: Option<String>,
    sync: Option<String>,
    items: Option<String>,
    error: Option<String>,
}

async fn db_source_page(
    State(st): State<AppState>,
    user: CurrentUser,
    Path(id): Path<String>,
    Query(q): Query<DbSourceQuery>,
) -> Result<Response, AppError> {
    let Some(agent) = db::find_agent(&st.pool, &id).await.map_err(internal)? else {
        let markup = ui::error::not_found(&st.cfg, &user);
        return Ok((StatusCode::NOT_FOUND, Html(markup.into_string())).into_response());
    };
    let source = db_source::load(&st.pool, &id).await.map_err(internal)?;
    let sync_ok = q
        .sync
        .as_deref()
        .filter(|s| *s == "ok")
        .and_then(|_| q.items.as_deref())
        .and_then(|s| s.parse::<usize>().ok());
    let markup = ui::db_source::render(&ui::db_source::View {
        cfg: &st.cfg,
        user: &user,
        agent: &agent,
        source: source.as_ref(),
        saved: q.saved.is_some(),
        cleared: q.cleared.is_some(),
        sync_ok,
        error: q.error.as_deref(),
    });
    Ok(Html(markup.into_string()).into_response())
}

async fn db_source_submit(
    State(st): State<AppState>,
    user: CurrentUser,
    Path(id): Path<String>,
    body: Bytes,
) -> Result<Response, AppError> {
    let pairs = parse_form(&body);
    if !auth::csrf_ok(&user, form_value(&pairs, "csrf")) {
        return Ok(forbidden_page(
            "Сессия устарела",
            "Не удалось проверить CSRF-токен. Обновите страницу и попробуйте снова.",
        ));
    }
    if db::find_agent(&st.pool, &id).await.map_err(internal)?.is_none() {
        return Ok(not_found_page("Агент не найден"));
    }
    let op = form_value(&pairs, "op").unwrap_or("save");
    let get = |k: &str| form_value(&pairs, k).unwrap_or("").to_string();
    let form = db_source::DbSourceForm {
        engine: get("engine"),
        host: get("host"),
        port: get("port"),
        database_name: get("database_name"),
        username: get("username"),
        password: get("password"),
        sslmode: get("sslmode"),
        query: get("query"),
        map_title: get("map_title"),
        map_price: get("map_price"),
        map_description: get("map_description"),
        map_url: get("map_url"),
        map_category: get("map_category"),
        map_availability: get("map_availability"),
        map_image: get("map_image"),
        map_external_id: get("map_external_id"),
        map_kind: get("map_kind"),
    };

    let base = st.cfg.url(&format!("/agents/{id}/db"));
    let redirect = |pairs: &[(&str, &str)]| {
        let mut qs = form_urlencoded::Serializer::new(String::new());
        for (k, v) in pairs {
            qs.append_pair(k, v);
        }
        Redirect::to(&(base.clone() + "?" + &qs.finish())).into_response()
    };

    match op {
        "clear" => {
            if let Err(e) = db_source::clear(&st.pool, &id).await {
                return Ok(redirect(&[("error", &e)]));
            }
            Ok(redirect(&[("cleared", "1")]))
        }
        "sync" => {
            if let Err(e) = db_source::save(&st.pool, &id, &form).await {
                return Ok(redirect(&[("error", &e)]));
            }
            match db_source::sync(&st.pool, &id).await {
                Ok(n) => Ok(redirect(&[("sync", "ok"), ("items", &n.to_string())])),
                Err(e) => Ok(redirect(&[("error", &e)])),
            }
        }
        _ => {
            if let Err(e) = db_source::save(&st.pool, &id, &form).await {
                return Ok(redirect(&[("error", &e)]));
            }
            Ok(redirect(&[("saved", "1")]))
        }
    }
}

fn not_found_page(msg: &str) -> Response {
    let body = format!(
        "<!doctype html><html lang=\"ru\"><meta charset=\"utf-8\"><title>Не найдено</title>\
         <body style=\"font:15px/1.5 system-ui,sans-serif;padding:40px;color:#232a3b\">\
         <h1 style=\"font-size:20px\">Не найдено</h1><p>{msg}</p></body></html>"
    );
    (StatusCode::NOT_FOUND, Html(body)).into_response()
}

fn parse_form(body: &[u8]) -> Vec<(String, String)> {
    form_urlencoded::parse(body).into_owned().collect()
}

fn form_value<'a>(pairs: &'a [(String, String)], key: &str) -> Option<&'a str> {
    pairs
        .iter()
        .find(|(k, _)| k == key)
        .map(|(_, v)| v.as_str())
}

fn forbidden_page(title: &str, message: &str) -> Response {
    let body = format!(
        "<!doctype html><html lang=\"ru\"><meta charset=\"utf-8\"><title>{title}</title>\
         <body style=\"font:15px/1.5 system-ui,sans-serif;padding:40px;color:#232a3b\">\
         <h1 style=\"font-size:20px\">{title}</h1><p>{message}</p>\
         <p><a href=\"javascript:history.back()\">Назад</a></p></body></html>"
    );
    (StatusCode::FORBIDDEN, Html(body)).into_response()
}

/// Куда вернуться после действия: только внутренний путь, иначе главная.
fn back_target(cfg: &Config, pairs: &[(String, String)]) -> String {
    form_value(pairs, "back")
        .and_then(|raw| cfg.safe_next(Some(raw)))
        .unwrap_or_else(|| cfg.url("/"))
}

async fn toggle_agent(
    State(st): State<AppState>,
    user: CurrentUser,
    Path(id): Path<String>,
    body: Bytes,
) -> Result<Response, AppError> {
    let pairs = parse_form(&body);
    if !auth::csrf_ok(&user, form_value(&pairs, "csrf")) {
        return Ok(forbidden_page(
            "Сессия устарела",
            "Не удалось проверить CSRF-токен. Обновите страницу и попробуйте снова.",
        ));
    }
    match db::toggle_agent(&st.pool, &id).await.map_err(internal)? {
        Some(new_status) => {
            println!(
                "panel: агент {id} → {new_status} ({})",
                if user.dev { "dev-open" } else { &user.email }
            );
            Ok(Redirect::to(&back_target(&st.cfg, &pairs)).into_response())
        }
        None => {
            let markup = ui::error::not_found(&st.cfg, &user);
            Ok((StatusCode::NOT_FOUND, Html(markup.into_string())).into_response())
        }
    }
}

// ── Глобальные настройки продукта ────────────────────────────────────────────

#[derive(Deserialize, Default)]
struct SavedQuery {
    saved: Option<String>,
}

async fn settings_page(
    State(st): State<AppState>,
    user: CurrentUser,
    Query(q): Query<SavedQuery>,
) -> Result<Html<String>, AppError> {
    let settings = db::load_product_settings(&st.pool)
        .await
        .map_err(internal)?;
    let markup = ui::settings::render(
        &st.cfg,
        &user,
        &settings,
        q.saved.as_deref() == Some("1"),
        None,
    );
    Ok(Html(markup.into_string()))
}

async fn settings_save(
    State(st): State<AppState>,
    user: CurrentUser,
    body: Bytes,
) -> Result<Response, AppError> {
    let pairs = parse_form(&body);
    if !auth::csrf_ok(&user, form_value(&pairs, "csrf")) {
        return Ok(forbidden_page(
            "Сессия устарела",
            "Не удалось проверить CSRF-токен. Обновите страницу и попробуйте снова.",
        ));
    }
    let previous = db::load_product_settings(&st.pool)
        .await
        .map_err(internal)?;
    let next = ui::settings::from_form(&pairs, &previous);
    let value = product_settings_json(&next);
    db::save_product_settings(&st.pool, &value)
        .await
        .map_err(internal)?;
    println!(
        "panel: настройки продукта сохранены ({})",
        if user.dev { "dev-open" } else { &user.email }
    );
    Ok(Redirect::to(&st.cfg.url("/settings?saved=1")).into_response())
}

// ── Вход / выход ─────────────────────────────────────────────────────────────

#[derive(Deserialize, Default)]
struct NextQuery {
    next: Option<String>,
}

#[derive(Deserialize)]
struct LoginForm {
    email: String,
    password: String,
    next: Option<String>,
}

async fn login_page(
    State(st): State<AppState>,
    headers: HeaderMap,
    Query(q): Query<NextQuery>,
) -> Response {
    let next = st.cfg.safe_next(q.next.as_deref());
    if st.cfg.dev_open {
        return Redirect::to(&next.unwrap_or_else(|| st.cfg.url("/"))).into_response();
    }
    if auth::session_from_headers(&st.cfg, &headers).is_some() {
        return Redirect::to(&next.unwrap_or_else(|| st.cfg.url("/"))).into_response();
    }
    Html(ui::login::render(&st.cfg, "", None, next.as_deref()).into_string()).into_response()
}

async fn login_submit(
    State(st): State<AppState>,
    headers: HeaderMap,
    Form(form): Form<LoginForm>,
) -> Response {
    let next = st.cfg.safe_next(form.next.as_deref());
    if st.cfg.dev_open {
        return Redirect::to(&next.unwrap_or_else(|| st.cfg.url("/"))).into_response();
    }

    let email = form.email.trim().to_lowercase();
    let password = form.password;
    if email.is_empty() || password.is_empty() {
        return Html(
            ui::login::render(
                &st.cfg,
                &email,
                Some("Введите email и пароль."),
                next.as_deref(),
            )
            .into_string(),
        )
        .into_response();
    }

    let auth_email = match auth::supabase_login(&st.cfg, &st.http, &email, &password).await {
        Ok(e) => e,
        Err(err) => {
            eprintln!(
                "panel: login {email}: {}{}",
                err.message(),
                err.detail().map(|d| format!(" ({d})")).unwrap_or_default()
            );
            return Html(
                ui::login::render(&st.cfg, &email, Some(err.message()), next.as_deref())
                    .into_string(),
            )
            .into_response();
        }
    };

    let admin = match db::find_admin(&st.pool, &auth_email).await {
        Ok(admin) => admin,
        Err(e) => {
            eprintln!("panel: login {auth_email}: db error: {e}");
            return Html(
                ui::login::render(
                    &st.cfg,
                    &email,
                    Some("Ошибка проверки администратора. Попробуйте позже."),
                    next.as_deref(),
                )
                .into_string(),
            )
            .into_response();
        }
    };

    let Some(admin) = admin else {
        eprintln!("panel: login {auth_email}: not in crm.admins");
        return Html(
            ui::login::render(
                &st.cfg,
                &email,
                Some("У этого email нет доступа к панели."),
                next.as_deref(),
            )
            .into_string(),
        )
        .into_response();
    };

    let session = auth::new_session(&auth_email, &admin.user_id, &admin.role, false);
    let token = auth::sign(&st.cfg, &session);
    let target = next.unwrap_or_else(|| st.cfg.url("/"));
    let mut response = Redirect::to(&target).into_response();
    let cookie = auth::session_set_cookie(&st.cfg, &token, auth::request_is_https(&headers));
    if let Ok(value) = HeaderValue::from_str(&cookie) {
        response.headers_mut().insert(header::SET_COOKIE, value);
    }
    println!("panel: вход {auth_email} ({})", admin.role);
    response
}

async fn logout(
    State(st): State<AppState>,
    user: CurrentUser,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    let pairs = parse_form(&body);
    if !auth::csrf_ok(&user, form_value(&pairs, "csrf")) {
        return forbidden_page(
            "Сессия устарела",
            "Не удалось проверить CSRF-токен. Обновите страницу и попробуйте снова.",
        );
    }
    let target = if st.cfg.dev_open {
        st.cfg.url("/")
    } else {
        st.cfg.url("/login")
    };
    let mut response = Redirect::to(&target).into_response();
    let cookie = auth::clear_cookie(&st.cfg, auth::request_is_https(&headers));
    if let Ok(value) = HeaderValue::from_str(&cookie) {
        response.headers_mut().insert(header::SET_COOKIE, value);
    }
    response
}

// ── Служебные ────────────────────────────────────────────────────────────────

async fn healthz(State(st): State<AppState>) -> Response {
    match db::ping(&st.pool).await {
        Ok(()) => (StatusCode::OK, "ok").into_response(),
        Err(e) => {
            eprintln!("panel: healthz: {e}");
            (StatusCode::SERVICE_UNAVAILABLE, "db unavailable").into_response()
        }
    }
}

async fn style_css() -> Response {
    (
        [
            (header::CONTENT_TYPE, "text/css; charset=utf-8"),
            (header::CACHE_CONTROL, "public, max-age=300"),
        ],
        STYLE_CSS,
    )
        .into_response()
}

async fn shutdown_signal() {
    let _ = tokio::signal::ctrl_c().await;
}
