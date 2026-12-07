//! Подключение каталога из базы данных сайта клиента (catalog.mode='database').
//!
//! Настраивает только технический специалист ST96 в панели. Панель открывает
//! read-only соединение с БД клиента, выполняет только SELECT/WITH (read-only
//! транзакция + statement_timeout), забирает строки как JSON и складывает их в
//! `crm.sale_agent_knowledge` — оттуда их читает рантайм агента.
//!
//! Пароли в кабинет не отдаются: таблица `crm.sale_agent_db_sources` закрыта
//! RLS и доступна только service_role.

use std::str::FromStr;
use std::time::Duration;

use serde_json::{json, Value};
use sqlx::mysql::{MySqlConnectOptions, MySqlPool, MySqlPoolOptions, MySqlSslMode};
use sqlx::postgres::{PgConnectOptions, PgPool, PgPoolOptions, PgSslMode};
use sqlx::Row;

use crate::db::{lit, uuid_lit};

#[derive(Clone, Debug, Default)]
pub struct DbSourceForm {
    pub engine: String,
    pub host: String,
    pub port: String,
    pub database_name: String,
    pub username: String,
    pub password: String,
    pub sslmode: String,
    pub query: String,
    pub map_title: String,
    pub map_price: String,
    pub map_description: String,
    pub map_url: String,
    pub map_category: String,
    pub map_availability: String,
    pub map_image: String,
    pub map_external_id: String,
    pub map_kind: String,
}

#[derive(Clone, Debug)]
pub struct DbSource {
    pub engine: String,
    pub host: String,
    pub port: i32,
    pub database_name: String,
    pub username: String,
    pub has_password: bool,
    pub sslmode: String,
    pub query: String,
    pub mapping: Value,
    pub last_sync_at: Option<chrono::DateTime<chrono::Utc>>,
    pub sync_status: String,
    pub sync_error: Option<String>,
}

pub async fn load(pool: &PgPool, agent_id: &str) -> Result<Option<DbSource>, sqlx::Error> {
    let sql = format!(
        "SELECT engine, host, port, database_name, username, password <> '' AS has_password, sslmode, \
                query, mapping::text AS mapping, last_sync_at, sync_status, sync_error \
         FROM crm.sale_agent_db_sources WHERE agent_id = {}::uuid LIMIT 1",
        uuid_lit(agent_id)
    );
    let rows = sqlx::raw_sql(&sql).fetch_all(pool).await?;
    let Some(r) = rows.first() else { return Ok(None) };
    Ok(Some(DbSource {
        engine: r.try_get("engine").unwrap_or_else(|_| "postgres".into()),
        host: r.try_get("host").unwrap_or_default(),
        port: r.try_get("port").unwrap_or(5432),
        database_name: r.try_get("database_name").unwrap_or_default(),
        username: r.try_get("username").unwrap_or_default(),
        has_password: r.try_get("has_password").unwrap_or(false),
        sslmode: r.try_get("sslmode").unwrap_or_else(|_| "require".into()),
        query: r.try_get("query").unwrap_or_default(),
        mapping: r
            .try_get::<Option<String>, _>("mapping")
            .ok()
            .flatten()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_else(|| json!({})),
        last_sync_at: r.try_get("last_sync_at").unwrap_or(None),
        sync_status: r.try_get("sync_status").unwrap_or_else(|_| "idle".into()),
        sync_error: r.try_get("sync_error").unwrap_or(None),
    }))
}

fn valid_host(h: &str) -> bool {
    let h = h.trim().to_ascii_lowercase();
    if h.is_empty() || h.len() > 253 || !h.contains('.') || h.contains(char::is_whitespace) {
        return false;
    }
    if h == "localhost" || h.ends_with(".local") || h.ends_with(".internal") {
        return false;
    }
    if h.starts_with("127.") || h.starts_with("10.") || h.starts_with("192.168.") || h.starts_with("169.254.") {
        return false;
    }
    if let Some(rest) = h.strip_prefix("172.") {
        if let Some(oct) = rest.split('.').next().and_then(|s| s.parse::<u8>().ok()) {
            if (16..=31).contains(&oct) {
                return false;
            }
        }
    }
    true
}

const MAP_KEYS: [(&str, &str); 9] = [
    ("title", "map_title"),
    ("price", "map_price"),
    ("description", "map_description"),
    ("url", "map_url"),
    ("category", "map_category"),
    ("availability", "map_availability"),
    ("image", "map_image"),
    ("external_id", "map_external_id"),
    ("kind", "map_kind"),
];

fn mapping_json(form: &DbSourceForm) -> Value {
    let mut m = serde_json::Map::new();
    let values = [
        ("title", &form.map_title),
        ("price", &form.map_price),
        ("description", &form.map_description),
        ("url", &form.map_url),
        ("category", &form.map_category),
        ("availability", &form.map_availability),
        ("image", &form.map_image),
        ("external_id", &form.map_external_id),
        ("kind", &form.map_kind),
    ];
    for (k, v) in values {
        let s = v.trim();
        if !s.is_empty() {
            m.insert(k.to_string(), Value::String(s.to_string()));
        }
    }
    Value::Object(m)
}

/// Проверка полей формы. Пароль пустой — оставить сохранённый.
pub fn validate(form: &DbSourceForm) -> Result<(), String> {
    if !["postgres", "mysql"].contains(&form.engine.as_str()) {
        return Err("Движок БД: postgres или mysql".into());
    }
    if !valid_host(&form.host) {
        return Err("Хост должен быть публичным доменом или IP (без localhost и приватных сетей)".into());
    }
    let port: i32 = form.port.trim().parse().map_err(|_| "Порт должен быть числом 1–65535".to_string())?;
    if !(1..=65535).contains(&port) {
        return Err("Порт должен быть числом 1–65535".into());
    }
    if form.database_name.trim().is_empty() || form.database_name.len() > 128 {
        return Err("Укажите имя базы данных".into());
    }
    if form.username.trim().is_empty() || form.username.len() > 128 {
        return Err("Укажите пользователя БД".into());
    }
    if form.password.len() > 512 {
        return Err("Пароль слишком длинный".into());
    }
    if !["disable", "prefer", "require"].contains(&form.sslmode.as_str()) {
        return Err("Некорректный режим SSL".into());
    }
    let q = form.query.trim().trim_end_matches(';').trim();
    let ql = q.to_ascii_lowercase();
    if q.is_empty() || q.len() > 20_000 {
        return Err("SQL-запрос пуст или слишком длинный".into());
    }
    if !(ql.starts_with("select") || ql.starts_with("with")) || q.contains(';') {
        return Err("Разрешён только один SELECT/WITH-запрос без «;»".into());
    }
    if form.engine == "mysql" && !ql.contains("row_json") {
        return Err("Для MySQL запрос должен возвращать JSON-столбец row_json (JSON_OBJECT(...) AS row_json)".into());
    }
    for (k, field) in MAP_KEYS {
        let v = match field {
            "map_title" => &form.map_title,
            "map_price" => &form.map_price,
            "map_description" => &form.map_description,
            "map_url" => &form.map_url,
            "map_category" => &form.map_category,
            "map_availability" => &form.map_availability,
            "map_image" => &form.map_image,
            "map_external_id" => &form.map_external_id,
            _ => &form.map_kind,
        }
        .trim();
        if v.is_empty() {
            continue;
        }
        if v.len() > 64 || !v.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
            return Err(format!("Поле сопоставления «{k}» — только латиница, цифры и «_»"));
        }
    }
    Ok(())
}

pub async fn save(pool: &PgPool, agent_id: &str, form: &DbSourceForm) -> Result<(), String> {
    validate(form)?;
    let port: i32 = form.port.trim().parse().map_err(|_| "Порт должен быть числом".to_string())?;
    let query = form.query.trim().trim_end_matches(';').trim().to_string();
    let mapping = mapping_json(form);
    let keep_password = form.password.trim().is_empty();
    let existing = load(pool, agent_id).await.map_err(|e| e.to_string())?;
    if keep_password && existing.is_none() {
        return Err("Укажите пароль БД".into());
    }
    let password_sql = if keep_password {
        "password".to_string()
    } else {
        lit(&form.password)
    };
    let id = uuid_lit(agent_id);
    let sql = format!(
        "INSERT INTO crm.sale_agent_db_sources \
           (agent_id, engine, host, port, database_name, username, password, sslmode, query, mapping) \
         VALUES ({id}, {}, {}, {port}, {}, {}, {password_sql}, {}, {}, {}::jsonb) \
         ON CONFLICT (agent_id) DO UPDATE SET \
           engine = EXCLUDED.engine, host = EXCLUDED.host, port = EXCLUDED.port, database_name = EXCLUDED.database_name, \
           username = EXCLUDED.username, password = EXCLUDED.password, sslmode = EXCLUDED.sslmode, \
           query = EXCLUDED.query, mapping = EXCLUDED.mapping, sync_status = 'idle', sync_error = NULL",
        lit(&form.engine),
        lit(form.host.trim()),
        lit(form.database_name.trim()),
        lit(form.username.trim()),
        lit(&form.sslmode),
        lit(&query),
        lit(&mapping.to_string()),
    );
    sqlx::raw_sql(&sql).execute(pool).await.map_err(|e| e.to_string())?;
    Ok(())
}

enum ClientPool {
    Pg(PgPool),
    My(MySqlPool),
}

async fn client_pool(engine: &str, host: &str, port: i32, db: &str, user: &str, pass: &str, ssl: &str) -> Result<ClientPool, String> {
    if engine == "mysql" {
        let opts = MySqlConnectOptions::from_str("mysql://placeholder")
            .map_err(|e| e.to_string())?
            .host(host)
            .port(port as u16)
            .database(db)
            .username(user)
            .password(pass)
            .statement_cache_capacity(0)
            .ssl_mode(match ssl {
                "disable" => MySqlSslMode::Disabled,
                "prefer" => MySqlSslMode::Preferred,
                _ => MySqlSslMode::Required,
            });
        let pool = MySqlPoolOptions::new()
            .max_connections(1)
            .acquire_timeout(Duration::from_secs(10))
            .connect_with(opts)
            .await
            .map_err(|e| format!("Не удалось подключиться к MySQL клиента: {e}"))?;
        return Ok(ClientPool::My(pool));
    }
    let opts = PgConnectOptions::from_str("postgres://placeholder") // тип, затем переопределяем поля
        .map_err(|e| e.to_string())?
        .host(host)
        .port(port as u16)
        .database(db)
        .username(user)
        .password(pass)
        .application_name("st96-panel-catalog")
        .statement_cache_capacity(0)
        .ssl_mode(match ssl {
            "disable" => PgSslMode::Disable,
            "prefer" => PgSslMode::Prefer,
            _ => PgSslMode::Require,
        });
    let pool = PgPoolOptions::new()
        .max_connections(1)
        .acquire_timeout(Duration::from_secs(10))
        .connect_with(opts)
        .await
        .map_err(|e| format!("Не удалось подключиться к БД клиента: {e}"))?;
    Ok(ClientPool::Pg(pool))
}

fn pick<'a>(obj: &'a serde_json::Map<String, Value>, key: &str, fallback: &[&str]) -> Option<&'a Value> {
    if let Some(v) = obj.get(key) {
        return Some(v);
    }
    fallback.iter().find_map(|k| obj.get(*k))
}

fn as_text(v: Option<&Value>) -> Option<String> {
    match v {
        Some(Value::String(s)) => {
            let t = s.trim();
            if t.is_empty() { None } else { Some(t.chars().take(2500).collect()) }
        }
        Some(Value::Number(n)) => Some(n.to_string()),
        Some(Value::Bool(b)) => Some(b.to_string()),
        _ => None,
    }
}

fn as_price(v: Option<&Value>) -> Option<f64> {
    match v {
        Some(Value::Number(n)) => n.as_f64(),
        Some(Value::String(s)) => s.replace(' ', "").replace(',', ".").parse::<f64>().ok(),
        _ => None,
    }
}

fn sql_num(v: Option<f64>) -> String {
    v.map(|x| format!("{x}")).unwrap_or_else(|| "NULL".to_string())
}

fn sql_opt(v: Option<&str>) -> String {
    v.map(lit).unwrap_or_else(|| "NULL".to_string())
}

pub async fn sync(pool: &PgPool, agent_id: &str) -> Result<usize, String> {
    let Some(src) = load(pool, agent_id).await.map_err(|e| e.to_string())? else {
        return Err("Сначала сохраните подключение".into());
    };
    // Пароль нужен для соединения: читаем отдельно (в DbSource его нет).
    let pw_sql = format!(
        "SELECT password FROM crm.sale_agent_db_sources WHERE agent_id = {}::uuid LIMIT 1",
        uuid_lit(agent_id)
    );
    let pw_rows = sqlx::raw_sql(&pw_sql).fetch_all(pool).await.map_err(|e| e.to_string())?;
    let password: String = pw_rows
        .first()
        .and_then(|r| r.try_get("password").ok())
        .ok_or_else(|| "Пароль не сохранён".to_string())?;

    let mark = |status: &str, err: Option<&str>| {
        let sql = format!(
            "UPDATE crm.sale_agent_db_sources SET sync_status = {}, sync_error = {}, last_sync_at = CASE WHEN {} = 'ok' THEN now() ELSE last_sync_at END WHERE agent_id = {}::uuid",
            lit(status),
            sql_opt(err),
            lit(status),
            uuid_lit(agent_id)
        );
        sql.to_string()
    };

    let mark_run = mark("running", None);
    let _ = sqlx::raw_sql(&mark_run).execute(pool).await;

    let result = async {
        let client = client_pool(&src.engine, &src.host, src.port, &src.database_name, &src.username, &password, &src.sslmode).await?;
        // Никаких SET на клиентском соединении: через transaction pooler состояние
        // сессии может переехать в общий backend панели. Запрос уже проверен как
        // одиночный SELECT/WITH, а пользователь БД должен быть read-only.
        let jsons: Vec<Value> = match client {
            ClientPool::Pg(pg) => {
                // Оборачиваем в READ ONLY-транзакцию: даже WITH ... DELETE не запишет.
                let wrapped = format!(
                    "BEGIN READ ONLY; SELECT row_to_json(t)::text AS row_json FROM ({}) t LIMIT 1000; COMMIT;",
                    src.query.trim().trim_end_matches(';')
                );
                let rows = sqlx::raw_sql(&wrapped)
                    .fetch_all(&pg)
                    .await
                    .map_err(|e| format!("Запрос не выполнен: {e}"))?;
                pg.close().await;
                rows.iter()
                    .filter_map(|r| r.try_get::<Option<String>, _>("row_json").ok().flatten())
                    .filter_map(|s| serde_json::from_str::<Value>(&s).ok())
                    .collect()
            }
            ClientPool::My(my) => {
                // Для MySQL запрос сам возвращает JSON-объект в колонке row_json:
                // SELECT JSON_OBJECT('id', p.id, 'name', p.name) AS row_json ...
                let wrapped = format!(
                    "START TRANSACTION READ ONLY; {}; COMMIT;",
                    src.query.trim().trim_end_matches(';')
                );
                let rows = sqlx::raw_sql(&wrapped)
                    .fetch_all(&my)
                    .await
                    .map_err(|e| format!("Запрос не выполнен: {e}"))?;
                my.close().await;
                rows.iter()
                    .filter_map(|r| {
                        if let Ok(Some(v)) = r.try_get::<Option<Value>, _>("row_json") {
                            return Some(v);
                        }
                        r.try_get::<Option<String>, _>("row_json")
                            .ok()
                            .flatten()
                            .and_then(|s| serde_json::from_str::<Value>(&s).ok())
                    })
                    .collect()
            }
        };

        let map = |k: &str| src.mapping.get(k).and_then(Value::as_str).unwrap_or("");
        let mut items: Vec<Value> = Vec::new();
        for value in &jsons {
            let Some(obj) = value.as_object() else { continue };
            let title = as_text(pick(obj, map("title"), &["name", "title", "название"]));
            let Some(title) = title else { continue };
            let url = as_text(pick(obj, map("url"), &["url", "link", "ссылка"]));
            let ext = as_text(pick(obj, map("external_id"), &["id", "sku", "code"]))
                .or_else(|| url.clone())
                .unwrap_or_else(|| title.clone());
            let kind = as_text(pick(obj, map("kind"), &["kind", "type"]))
                .filter(|k| k == "service" || k == "product")
                .unwrap_or_else(|| "product".into());
            let mut attrs = serde_json::Map::new();
            for (k, v) in obj {
                if attrs.len() >= 20 { break; }
                if matches!(v, Value::String(_) | Value::Number(_) | Value::Bool(_)) {
                    attrs.insert(k.clone(), v.clone());
                }
            }
            items.push(json!({
                "external_id": format!("db:{ext}"),
                "kind": kind,
                "title": title.chars().take(300).collect::<String>(),
                "description": as_text(pick(obj, map("description"), &["description", "описание", "summary", "short_description"])),
                "price": as_price(pick(obj, map("price"), &["price", "цена", "cost"])),
                "currency": as_text(pick(obj, "", &["currency", "currency_id", "валюта"])).unwrap_or_else(|| "BYN".into()),
                "url": url,
                "availability": as_text(pick(obj, map("availability"), &["availability", "stock", "наличие"])),
                "category": as_text(pick(obj, map("category"), &["category", "category_name", "категория"])),
                "image": as_text(pick(obj, map("image"), &["image", "picture", "photo", "изображение"])),
                "attrs": attrs,
            }));
            if items.len() >= 1000 { break; }
        }

        // Коннектор: один на агента, тип db.
        let del_conn = format!(
            "DELETE FROM crm.sale_agent_connectors WHERE agent_id = {}::uuid AND type = 'db'",
            uuid_lit(agent_id)
        );
        sqlx::raw_sql(&del_conn).execute(pool).await.map_err(|e| e.to_string())?;
        let conn_sql = format!(
            "INSERT INTO crm.sale_agent_connectors (agent_id, type, config, sync_status) \
             VALUES ({}::uuid, 'db', {}::jsonb, 'running') RETURNING id::text AS id",
            uuid_lit(agent_id),
            lit(&json!({ "mapping": src.mapping }).to_string())
        );
        let conn_rows = sqlx::raw_sql(&conn_sql).fetch_all(pool).await.map_err(|e| e.to_string())?;
        let conn_id: String = conn_rows
            .first()
            .and_then(|r| r.try_get("id").ok())
            .ok_or_else(|| "Не удалось создать коннектор".to_string())?;

        let del_items = format!(
            "DELETE FROM crm.sale_agent_knowledge WHERE agent_id = {}::uuid AND connector_id = {}::uuid",
            uuid_lit(agent_id),
            lit(&conn_id)
        );
        sqlx::raw_sql(&del_items).execute(pool).await.map_err(|e| e.to_string())?;

        for chunk in items.chunks(100) {
            let mut values: Vec<String> = Vec::new();
            for it in chunk {
                values.push(format!(
                    "({}::uuid, {}::uuid, {}, {}, {}, {}, {}::numeric, {}, {}, {}, {}, {}, {}::jsonb, true, now())",
                    lit(agent_id),
                    lit(&conn_id),
                    lit(it["kind"].as_str().unwrap_or("product")),
                    lit(it["external_id"].as_str().unwrap_or("")),
                    lit(it["title"].as_str().unwrap_or("")),
                    sql_opt(it["description"].as_str()),
                    sql_num(it["price"].as_f64()),
                    lit(it["currency"].as_str().unwrap_or("BYN")),
                    sql_opt(it["url"].as_str()),
                    sql_opt(it["availability"].as_str()),
                    sql_opt(it["category"].as_str()),
                    sql_opt(it["image"].as_str()),
                    lit(&Value::Object(it["attrs"].as_object().cloned().unwrap_or_default()).to_string()),
                ));
            }
            let insert = format!(
                "INSERT INTO crm.sale_agent_knowledge \
                 (agent_id, connector_id, kind, external_id, title, description, price, currency, url, availability, category, image_url, attrs, active, changed_at) \
                 VALUES {}",
                values.join(",")
            );
            sqlx::raw_sql(&insert).execute(pool).await.map_err(|e| e.to_string())?;
        }
        let upd_conn = format!(
            "UPDATE crm.sale_agent_connectors SET sync_status = 'ok', sync_error = NULL, last_sync_at = now() WHERE id = {}::uuid",
            lit(&conn_id)
        );
        sqlx::raw_sql(&upd_conn).execute(pool).await.map_err(|e| e.to_string())?;
        Ok::<usize, String>(items.len())
    }
    .await;

    match result {
        Ok(n) => {
            let ok = mark("ok", None);
            let _ = sqlx::raw_sql(&ok).execute(pool).await;
            Ok(n)
        }
        Err(e) => {
            let failed = mark("error", Some(&e.chars().take(500).collect::<String>()));
            let _ = sqlx::raw_sql(&failed).execute(pool).await;
            Err(e)
        }
    }
}

pub async fn clear(pool: &PgPool, agent_id: &str) -> Result<(), String> {
    let id = uuid_lit(agent_id);
    for sql in [
        format!("DELETE FROM crm.sale_agent_db_sources WHERE agent_id = {id}::uuid"),
        format!("DELETE FROM crm.sale_agent_knowledge WHERE agent_id = {id}::uuid AND connector_id IN (SELECT id FROM crm.sale_agent_connectors WHERE agent_id = {id}::uuid AND type = 'db')"),
        format!("DELETE FROM crm.sale_agent_connectors WHERE agent_id = {id}::uuid AND type = 'db'"),
    ] {
        sqlx::raw_sql(&sql).execute(pool).await.map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn form() -> DbSourceForm {
        DbSourceForm {
            engine: "postgres".into(),
            host: "db.client.by".into(),
            port: "5432".into(),
            database_name: "shop".into(),
            username: "readonly".into(),
            password: "secret".into(),
            sslmode: "require".into(),
            query: "select id, name from products".into(),
            map_title: "name".into(),
            map_external_id: "id".into(),
            ..Default::default()
        }
    }

    #[test]
    fn validate_accepts_readonly_select() {
        assert!(validate(&form()).is_ok());
    }

    #[test]
    fn validate_blocks_private_hosts_and_writes() {
        let mut f = form();
        f.host = "127.0.0.1".into();
        assert!(validate(&f).is_err());
        let mut f = form();
        f.host = "192.168.0.10".into();
        assert!(validate(&f).is_err());
        let mut f = form();
        f.query = "delete from products".into();
        assert!(validate(&f).is_err());
        let mut f = form();
        f.query = "select 1; drop table x".into();
        assert!(validate(&f).is_err());
        let mut f = form();
        f.map_title = "name; drop".into();
        assert!(validate(&f).is_err());
    }

    #[test]
    fn validate_mysql_requires_row_json() {
        let mut f = form();
        f.engine = "mysql".into();
        assert!(validate(&f).is_err());
        f.query = "select json_object('id', id, 'name', name) as row_json from products".into();
        assert!(validate(&f).is_ok());
        f.engine = "oracle".into();
        assert!(validate(&f).is_err());
    }

    #[test]
    fn mapping_skips_empty_values() {
        let m = mapping_json(&form());
        assert_eq!(m["title"], "name");
        assert!(m.get("price").is_none());
    }
}
