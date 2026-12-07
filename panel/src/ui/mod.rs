//! HTML-слой (maud): общие помощники форматирования и компоненты.

pub mod agent;
pub mod dashboard;
pub mod db_source;
pub mod error;
pub mod layout;
pub mod login;
pub mod settings;

use chrono::{DateTime, FixedOffset, Utc};
use maud::{html, Markup};

use crate::model::Renewal;

/// Время показываем в UTC+3 (Минск), в БД — timestamptz.
pub fn minsk() -> FixedOffset {
    FixedOffset::east_opt(3 * 3600).expect("valid offset")
}

pub fn fmt_date(dt: DateTime<Utc>) -> String {
    dt.with_timezone(&minsk()).format("%d.%m.%Y").to_string()
}

pub fn fmt_dt(dt: DateTime<Utc>) -> String {
    dt.with_timezone(&minsk())
        .format("%d.%m.%Y %H:%M")
        .to_string()
}

/// 1070 → «1 070».
pub fn fmt_num(n: i64) -> String {
    let digits = n.abs().to_string();
    let mut out = String::new();
    for (i, ch) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i) % 3 == 0 {
            out.push('\u{00A0}');
        }
        out.push(ch);
    }
    if n < 0 {
        format!("−{out}")
    } else {
        out
    }
}

pub fn fmt_money(v: f64) -> String {
    if !v.is_finite() || v == 0.0 {
        return "0".to_string();
    }
    let s = if v.abs() >= 0.01 {
        format!("{v:.2}")
    } else {
        format!("{v:.4}")
    };
    s.trim_end_matches('0').trim_end_matches('.').to_string()
}

pub fn plural_ru(n: i64, one: &'static str, few: &'static str, many: &'static str) -> &'static str {
    let n = n.abs();
    if (11..=14).contains(&(n % 100)) {
        return many;
    }
    match n % 10 {
        1 => one,
        2..=4 => few,
        _ => many,
    }
}

pub fn days_phrase(n: i64) -> String {
    format!("{} {}", n, plural_ru(n, "день", "дня", "дней"))
}

pub fn credits_phrase(n: i64) -> String {
    format!(
        "{} {}",
        fmt_num(n),
        plural_ru(n, "кредит", "кредита", "кредитов")
    )
}

pub fn human_age(dt: DateTime<Utc>) -> String {
    let secs = (Utc::now() - dt).num_seconds();
    if secs < 0 {
        return fmt_dt(dt);
    }
    if secs < 60 {
        "только что".to_string()
    } else if secs < 3600 {
        format!("{} мин назад", secs / 60)
    } else if secs < 86_400 {
        format!("{} ч назад", secs / 3600)
    } else if secs < 2 * 86_400 {
        "вчера".to_string()
    } else if secs < 30 * 86_400 {
        format!("{} дн. назад", secs / 86_400)
    } else {
        fmt_date(dt)
    }
}

pub fn status_chip(status: &str) -> Markup {
    let (class, label) = match status {
        "active" => ("status active", "Активен"),
        "paused" => ("status paused", "Пауза"),
        "draft" => ("status draft", "Черновик"),
        "expired" => ("status expired", "Истёк"),
        _ => ("status draft", "—"),
    };
    html! {
        span class=(class) { span class="dot" {} (label) }
    }
}

pub fn renewal_badge(agent: &crate::model::Agent) -> Markup {
    let renewal = agent.renewal();
    let class = format!("renew {}", renewal.class());
    match renewal {
        Renewal::NoPeriod => html! { span class=(class) { "нет периода" } },
        Renewal::Expired => html! { span class=(class) { "истёк" } },
        Renewal::Days(d) => html! {
            span class=(class) { (days_phrase(d)) }
        },
    }
}

pub fn on_off(on: bool) -> Markup {
    if on {
        html! { span class="chip green" { "включено" } }
    } else {
        html! { span class="chip grey" { "выключено" } }
    }
}

pub fn feature_label(key: &str) -> &str {
    match key {
        "voice" => "Голос",
        "lead_form" => "Форма заявки",
        "site_actions" => "Действия на сайте",
        "proactive" => "Проактивные подсказки",
        "summary" => "Сводка клиенту",
        _ => key,
    }
}

pub fn error_level_class(level: &str) -> &'static str {
    match level {
        "error" => "chip red",
        "warning" => "chip amber",
        _ => "chip grey",
    }
}

pub fn card(title: &str, subtitle: Option<&str>, body: Markup) -> Markup {
    html! {
        section class="card" {
            div class="card-h" {
                h2 { (title) }
                @if let Some(s) = subtitle { span class="card-sub" { (s) } }
            }
            (body)
        }
    }
}

/// Дни 14-дневного окна: заполняем пропуски нулями, свежие — в конце.
pub fn last_days(count: i64) -> Vec<String> {
    let today = Utc::now().with_timezone(&minsk()).date_naive();
    (0..count)
        .rev()
        .map(|i| {
            (today - chrono::Duration::days(i))
                .format("%Y-%m-%d")
                .to_string()
        })
        .collect()
}

pub fn short_day(day: &str) -> String {
    // YYYY-MM-DD → DD.MM
    let parts: Vec<&str> = day.split('-').collect();
    if parts.len() == 3 {
        format!("{}.{}", parts[2], parts[1])
    } else {
        day.to_string()
    }
}
