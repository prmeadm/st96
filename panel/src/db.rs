//! Прямой Postgres (схема `crm`): чтение агентов, периодов, расхода и запись
//! глобальных настроек продукта. Все запросы параметризованы.

use std::collections::HashMap;
use std::str::FromStr;
use std::time::Duration;

use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::postgres::{PgConnectOptions, PgPool, PgPoolOptions, PgRow};
use sqlx::Row;

use crate::model::{Agent, ModelAgg, UsageAgg};
use crate::product::{default_product_settings, normalize_product_settings, ProductSettings};

/// Литерал строки для SQL. Панель ходит через Supabase pooler в transaction mode,
/// где prepared statements запрещены: используем simple-протокол (`raw_sql`) и
/// подставляем только проверенные значения (UUID/числа/экранированные строки).
pub(crate) fn lit(s: &str) -> String {
    format!("'{}'", s.replace('\'', "''"))
}

pub(crate) fn uuid_lit(s: &str) -> String {
    let ok = s.len() == 36 && s.chars().all(|c| c.is_ascii_hexdigit() || c == '-');
    if ok { lit(s) } else { "NULL::uuid".to_string() }
}

pub async fn connect(database_url: &str) -> Result<PgPool, sqlx::Error> {
    // Supabase pooler (pgbouncer/supavisor) не дружит с кешем prepared statements:
    // отключаем кеш, чтобы панель работала и через порт 6543 (transaction mode).
    let options = PgConnectOptions::from_str(database_url)?.statement_cache_capacity(0);
    PgPoolOptions::new()
        .max_connections(5)
        .min_connections(1)
        .acquire_timeout(Duration::from_secs(10))
        .connect_with(options)
        .await
}

fn json_col(row: &PgRow, col: &str) -> Value {
    row.try_get::<Option<String>, _>(col)
        .ok()
        .flatten()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .unwrap_or(Value::Null)
}

const AGENTS_SQL: &str = r#"
SELECT
  a.id::text AS id,
  a.name AS name,
  a.status AS status,
  a.site_url AS site_url,
  a.public_key AS public_key,
  a.config::text AS config,
  a.delivery::text AS delivery,
  a.created_at AS created_at,
  a.last_seen_at AS last_seen_at,
  c.id::text AS client_id,
  c.name AS client_name,
  c.email AS email,
  c.tg_username AS tg_username,
  p.id::text AS project_id,
  p.title AS project_title,
  p.domain AS domain,
  pp.period_start AS period_start,
  pp.period_end AS period_end,
  COALESCE(pp.credits_limit, 0)::bigint AS credits_limit,
  COALESCE(pp.credits_used, 0)::bigint AS credits_used,
  lp.period_end AS latest_period_end
FROM crm.sale_agents a
JOIN crm.clients c ON c.id = a.client_id
LEFT JOIN crm.client_projects p ON p.id = a.project_id
LEFT JOIN LATERAL (
  SELECT pp.period_start, pp.period_end, pp.credits_limit, pp.credits_used
  FROM crm.package_periods pp
  JOIN crm.packages pk ON pk.id = pp.package_id AND pk.kind = 'agent'
  WHERE pp.project_id = a.project_id
    AND pp.status = 'active'
    AND pp.period_end > now()
  ORDER BY pp.period_end DESC
  LIMIT 1
) pp ON true
LEFT JOIN LATERAL (
  SELECT pp.period_end
  FROM crm.package_periods pp
  JOIN crm.packages pk ON pk.id = pp.package_id AND pk.kind = 'agent'
  WHERE pp.project_id = a.project_id
  ORDER BY pp.period_end DESC
  LIMIT 1
) lp ON true
ORDER BY a.created_at ASC
"#;

#[derive(Debug)]
struct TopupRow {
    client_id: String,
    project_id: Option<String>,
    left: i64,
}

pub async fn list_agents(pool: &PgPool) -> Result<Vec<Agent>, sqlx::Error> {
    let rows = sqlx::raw_sql(AGENTS_SQL).fetch_all(pool).await?;

    // Докупки клиента: остаток по проекту агента (project_id is null — на весь аккаунт).
    let topups: Vec<TopupRow> = sqlx::raw_sql(
        "SELECT client_id::text AS client_id, project_id::text AS project_id, \
                credits::bigint AS credits, COALESCE(credits_used, 0)::bigint AS credits_used \
         FROM crm.client_credit_topups",
    )
    .fetch_all(pool)
    .await?
    .iter()
    .map(|r| {
        let credits: i64 = r.try_get("credits").unwrap_or(0);
        let used: i64 = r.try_get("credits_used").unwrap_or(0);
        TopupRow {
            client_id: r.try_get("client_id").unwrap_or_default(),
            project_id: r.try_get("project_id").unwrap_or(None),
            left: (credits - used).max(0),
        }
    })
    .collect();

    // Расход за 30 дней (для сводки и таблицы).
    let mut usage: HashMap<String, UsageAgg> = HashMap::new();
    for r in sqlx::raw_sql(
        "SELECT agent_id::text AS agent_id, \
                COALESCE(SUM(messages), 0)::bigint AS messages, \
                COALESCE(SUM(credits), 0)::bigint AS credits, \
                COALESCE(SUM(tokens), 0)::bigint AS tokens, \
                COALESCE(SUM(leads), 0)::bigint AS leads, \
                COALESCE(SUM(cost), 0)::float8 AS cost \
         FROM crm.sale_agent_usage \
         WHERE period_start >= (CURRENT_DATE - INTERVAL '30 days') \
         GROUP BY 1",
    )
    .fetch_all(pool)
    .await?
    {
        usage.insert(
            r.try_get("agent_id")?,
            UsageAgg {
                messages: r.try_get("messages").unwrap_or(0),
                credits: r.try_get("credits").unwrap_or(0),
                tokens: r.try_get("tokens").unwrap_or(0),
                leads: r.try_get("leads").unwrap_or(0),
                cost: r.try_get("cost").unwrap_or(0.0),
            },
        );
    }

    // Модели: sale_agent_messages.meta->>'model' + tokens, сгруппировано по агенту.
    let mut models: HashMap<String, Vec<ModelAgg>> = HashMap::new();
    for r in sqlx::raw_sql(
        "SELECT cv.agent_id::text AS agent_id, \
                COALESCE(m.meta->>'model', '—') AS model, \
                COUNT(*)::bigint AS messages, \
                COALESCE(SUM(m.tokens), 0)::bigint AS tokens \
         FROM crm.sale_agent_messages m \
         JOIN crm.sale_agent_conversations cv ON cv.id = m.conversation_id \
         WHERE m.meta->>'model' IS NOT NULL \
           AND m.created_at >= now() - INTERVAL '365 days' \
         GROUP BY 1, 2 \
         ORDER BY 3 DESC",
    )
    .fetch_all(pool)
    .await?
    {
        let agent_id: String = r.try_get("agent_id")?;
        models.entry(agent_id).or_default().push(ModelAgg {
            model: r.try_get("model").unwrap_or_else(|_| "—".to_string()),
            messages: r.try_get("messages").unwrap_or(0),
            tokens: r.try_get("tokens").unwrap_or(0),
        });
    }

    let mut last_activity: HashMap<String, DateTime<Utc>> = HashMap::new();
    for r in sqlx::raw_sql(
        "SELECT agent_id::text AS agent_id, MAX(last_message_at) AS last_message_at \
         FROM crm.sale_agent_conversations \
         WHERE last_message_at IS NOT NULL \
         GROUP BY 1",
    )
    .fetch_all(pool)
    .await?
    {
        if let Some(ts) = r
            .try_get::<Option<DateTime<Utc>>, _>("last_message_at")
            .unwrap_or(None)
        {
            last_activity.insert(r.try_get("agent_id")?, ts);
        }
    }

    let mut leads_total: HashMap<String, i64> = HashMap::new();
    for r in sqlx::raw_sql("SELECT agent_id::text AS agent_id, COUNT(*)::bigint AS n FROM crm.sale_agent_leads GROUP BY 1")
        .fetch_all(pool)
        .await?
    {
        leads_total.insert(r.try_get("agent_id")?, r.try_get("n").unwrap_or(0));
    }

    let mut agents = Vec::with_capacity(rows.len());
    for row in &rows {
        let id: String = row.try_get("id")?;
        let client_id: String = row.try_get("client_id")?;
        let project_id: Option<String> = row.try_get("project_id").unwrap_or(None);
        let topup_left = topups
            .iter()
            .filter(|t| {
                t.client_id == client_id && (t.project_id.is_none() || t.project_id == project_id)
            })
            .map(|t| t.left)
            .sum();

        let created_at: DateTime<Utc> = row.try_get("created_at")?;
        agents.push(Agent {
            id: id.clone(),
            name: row
                .try_get("name")
                .unwrap_or_else(|_| "AI-агент".to_string()),
            status: row
                .try_get("status")
                .unwrap_or_else(|_| "draft".to_string()),
            site_url: row.try_get("site_url").unwrap_or(None),
            public_key: row.try_get("public_key").unwrap_or_default(),
            config: json_col(row, "config"),
            delivery: json_col(row, "delivery"),
            created_at,
            last_seen_at: row.try_get("last_seen_at").unwrap_or(None),
            client_name: row.try_get("client_name").unwrap_or(None),
            email: row.try_get("email").unwrap_or(None),
            tg_username: row.try_get("tg_username").unwrap_or(None),
            project_title: row.try_get("project_title").unwrap_or(None),
            domain: row.try_get("domain").unwrap_or(None),
            period_start: row.try_get("period_start").unwrap_or(None),
            period_end: row.try_get("period_end").unwrap_or(None),
            credits_limit: row.try_get("credits_limit").unwrap_or(0),
            credits_used: row.try_get("credits_used").unwrap_or(0),
            latest_period_end: row.try_get("latest_period_end").unwrap_or(None),
            topup_left,
            usage: usage.remove(&id).unwrap_or_default(),
            models: models.remove(&id).unwrap_or_default(),
            last_activity: last_activity.remove(&id),
            leads_total: leads_total.remove(&id).unwrap_or(0),
        });
    }

    Ok(agents)
}

pub async fn find_agent(pool: &PgPool, id: &str) -> Result<Option<Agent>, sqlx::Error> {
    Ok(list_agents(pool).await?.into_iter().find(|a| a.id == id))
}

#[derive(Clone, Debug)]
pub struct DailyUsage {
    pub day: String,
    pub messages: i64,
    pub credits: i64,
    pub tokens: i64,
    pub leads: i64,
    pub cost: f64,
}

#[derive(Clone, Debug)]
pub struct AgentErrorRow {
    pub level: String,
    pub scope: String,
    pub code: Option<String>,
    pub message: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Clone, Debug, Default)]
pub struct AgentDetail {
    pub daily: Vec<DailyUsage>,
    pub errors: Vec<AgentErrorRow>,
    pub cost_total: f64,
}

/// Расход по дням (14 дней), последние ошибки и суммарный cost по агенту.
pub async fn load_agent_detail(pool: &PgPool, agent_id: &str) -> Result<AgentDetail, sqlx::Error> {
    let daily_sql = format!(
        "SELECT period_start::text AS day, \
                messages::bigint AS messages, credits::bigint AS credits, \
                tokens::bigint AS tokens, leads::bigint AS leads, cost::float8 AS cost \
         FROM crm.sale_agent_usage \
         WHERE agent_id = {}::uuid AND period_start >= (CURRENT_DATE - INTERVAL '13 days') \
         ORDER BY period_start ASC",
        uuid_lit(agent_id)
    );
    let daily = sqlx::raw_sql(&daily_sql)
    .fetch_all(pool)
    .await?
    .iter()
    .map(|r| DailyUsage {
        day: r.try_get("day").unwrap_or_default(),
        messages: r.try_get("messages").unwrap_or(0),
        credits: r.try_get("credits").unwrap_or(0),
        tokens: r.try_get("tokens").unwrap_or(0),
        leads: r.try_get("leads").unwrap_or(0),
        cost: r.try_get("cost").unwrap_or(0.0),
    })
    .collect();

    let errors_sql = format!(
        "SELECT level, scope, code, message, created_at \
         FROM crm.sale_agent_errors \
         WHERE agent_id = {}::uuid \
         ORDER BY created_at DESC \
         LIMIT 5",
        uuid_lit(agent_id)
    );
    let errors = sqlx::raw_sql(&errors_sql)
    .fetch_all(pool)
    .await?
    .iter()
    .map(|r| AgentErrorRow {
        level: r.try_get("level").unwrap_or_else(|_| "info".to_string()),
        scope: r.try_get("scope").unwrap_or_else(|_| "—".to_string()),
        code: r.try_get("code").unwrap_or(None),
        message: r.try_get("message").unwrap_or(None),
        created_at: r.try_get("created_at").unwrap_or_else(|_| Utc::now()),
    })
    .collect();

    let cost_sql = format!(
        "SELECT COALESCE(SUM(cost), 0)::float8 AS c FROM crm.sale_agent_usage WHERE agent_id = {}::uuid",
        uuid_lit(agent_id)
    );
    let cost_total: f64 = sqlx::raw_sql(&cost_sql)
        .fetch_one(pool)
        .await?
        .try_get("c")
        .unwrap_or(0.0);

    Ok(AgentDetail {
        daily,
        errors,
        cost_total,
    })
}

/// Глобальные настройки продукта; нет строки/ошибка разбора → дефолты из settings.ts.
pub async fn load_product_settings(pool: &PgPool) -> Result<ProductSettings, sqlx::Error> {
    let rows = sqlx::raw_sql(
        "SELECT value::text AS value FROM crm.app_settings WHERE key = 'sale_agent_product' LIMIT 1",
    )
    .fetch_all(pool)
    .await?;
    let raw: Option<String> = rows.first().and_then(|r| r.try_get("value").ok());
    let value = raw.and_then(|s| serde_json::from_str::<Value>(&s).ok());
    Ok(match value {
        Some(v) => normalize_product_settings(Some(&v)),
        None => default_product_settings(),
    })
}

pub async fn save_product_settings(pool: &PgPool, value: &Value) -> Result<(), sqlx::Error> {
    let sql = format!(
        "INSERT INTO crm.app_settings (key, value, updated_at) VALUES ('sale_agent_product', {}::jsonb, now()) \
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()",
        lit(&value.to_string())
    );
    sqlx::raw_sql(&sql)
    .execute(pool)
    .await?;
    Ok(())
}

#[derive(Clone, Debug)]
pub struct AdminCheck {
    pub user_id: String,
    pub role: String,
}

pub async fn find_admin(pool: &PgPool, email: &str) -> Result<Option<AdminCheck>, sqlx::Error> {
    let sql = format!(
        "SELECT user_id::text AS user_id, role FROM crm.admins WHERE lower(email) = lower({}) LIMIT 1",
        lit(email)
    );
    let row = sqlx::raw_sql(&sql).fetch_all(pool).await?.into_iter().next();
    Ok(row.map(|r| AdminCheck {
        user_id: r.try_get("user_id").unwrap_or_default(),
        role: r.try_get("role").unwrap_or_else(|_| "admin".to_string()),
    }))
}

/// Переключает статус агента active ↔ paused. Возвращает новый статус, если агент найден.
pub async fn toggle_agent(pool: &PgPool, id: &str) -> Result<Option<String>, sqlx::Error> {
    let sql = format!(
        "UPDATE crm.sale_agents \
         SET status = CASE WHEN status = 'active' THEN 'paused' ELSE 'active' END, updated_at = now() \
         WHERE id = {}::uuid \
         RETURNING status",
        uuid_lit(id)
    );
    let row = sqlx::raw_sql(&sql).fetch_all(pool).await?.into_iter().next();
    Ok(row.and_then(|r| r.try_get("status").ok()))
}

pub async fn ping(pool: &PgPool) -> Result<(), sqlx::Error> {
    sqlx::raw_sql("SELECT 1").execute(pool).await.map(|_| ())
}

/// Клиенты, запросившие подключение каталога к своей БД (database mode).
pub async fn pending_db_requests(pool: &PgPool) -> Result<Vec<(String, String)>, sqlx::Error> {
    let rows = sqlx::raw_sql(
        "SELECT a.id::text AS id, a.name AS name \
         FROM crm.sale_agent_connectors c \
         JOIN crm.sale_agents a ON a.id = c.agent_id \
         WHERE c.type = 'db' AND c.config->>'tech_pending' = 'true' \
         ORDER BY c.created_at DESC LIMIT 20",
    )
    .fetch_all(pool)
    .await?;
    Ok(rows
        .iter()
        .map(|r| {
            (
                r.try_get::<String, _>("id").unwrap_or_default(),
                r.try_get::<String, _>("name").unwrap_or_default(),
            )
        })
        .collect())
}
