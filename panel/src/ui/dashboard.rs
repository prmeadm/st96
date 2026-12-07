//! Дашборд «Продукт»: сводка, фильтры, таблица агентов, тумблер статуса.

use maud::{html, Markup};

use crate::auth::CurrentUser;
use crate::config::Config;
use crate::model::{Agent, Renewal};
use crate::ui::{card, fmt_date, fmt_dt, fmt_num, human_age, renewal_badge, status_chip};

#[derive(Clone, Copy, Debug, Default)]
pub struct Totals {
    pub total: i64,
    pub active: i64,
    pub paused: i64,
    pub expiring7: i64,
    pub expiring3: i64,
    pub credits_used_30d: i64,
    pub credits_left: i64,
}

pub fn totals(agents: &[Agent]) -> Totals {
    let mut t = Totals {
        total: agents.len() as i64,
        ..Default::default()
    };
    for a in agents {
        if a.status == "active" {
            t.active += 1;
        }
        if a.status == "paused" {
            t.paused += 1;
        }
        if let Renewal::Days(d) = a.renewal() {
            if d <= 7 {
                t.expiring7 += 1;
            }
            if d <= 3 {
                t.expiring3 += 1;
            }
        }
        t.credits_used_30d += a.usage.credits;
        t.credits_left += a.total_left();
    }
    t
}

pub fn matches_filter(a: &Agent, filter: &str) -> bool {
    match filter {
        "active" => a.status == "active",
        "paused" => a.status == "paused",
        "soon" => matches!(a.renewal(), Renewal::Days(d) if d <= 7),
        _ => true,
    }
}

fn stat(label: &str, value: String, sub: String, class: &str) -> Markup {
    let class = format!("stat {class}");
    html! {
        div class=(class) {
            div class="stat-k" { (label) }
            div class="stat-v" { (value) }
            div class="stat-s" { (sub) }
        }
    }
}

pub fn render(cfg: &Config, user: &CurrentUser, agents: &[Agent], filter: &str, pending_db: &[(String, String)]) -> Markup {
    let t = totals(agents);
    let all_t = totals(agents);
    let visible: Vec<&Agent> = agents
        .iter()
        .filter(|a| matches_filter(a, filter))
        .collect();
    let soon = all_t.expiring7;
    let last_sync = fmt_dt(chrono::Utc::now());

    let body = html! {
        @if !pending_db.is_empty() {
            div class="alert" role="status" {
                b { "Заявки на подключение базы данных: " (pending_db.len()) ". " }
                @for (id, name) in pending_db {
                    a href=(cfg.url(&format!("/agents/{id}/db"))) { (name) " " }
                }
            }
        }
        div class="page-h" {
            div {
                h1 class="h1" { "Продукт" }
                p class="sub" {
                    "Sale AI-агент — агенты на сайтах клиентов, оплаченные периоды, кредиты и продления."
                }
            }
            div class="page-actions" {
                span class="sync" { "Данные на " (last_sync) }
                a class="btn ghost sm" href=(cfg.url(&format!("/?filter={filter}"))) { "Обновить" }
            }
        }

        section class="stats" aria-label="Сводка" {
            (stat("Всего агентов", fmt_num(t.total), format!("активных {} · на паузе {}", fmt_num(t.active), fmt_num(t.paused)), ""))
            (stat("Активных", fmt_num(t.active), "статус active".to_string(), ""))
            (stat("На паузе", fmt_num(t.paused), "статус paused".to_string(), ""))
            (stat("Продление ≤ 7 дней", fmt_num(t.expiring7), "оранжевая зона".to_string(), "warn"))
            (stat("Продление ≤ 3 дней", fmt_num(t.expiring3), "красная зона".to_string(), "crit"))
            (stat("Кредиты за 30 дней", fmt_num(t.credits_used_30d), "израсходовано".to_string(), ""))
            (stat("Остаток кредитов", fmt_num(t.credits_left), "периоды + докупки".to_string(), ""))
        }

        div class="filters" role="group" aria-label="Фильтр агентов" {
            (filter_link(cfg, filter, "all", "Все", t.total))
            (filter_link(cfg, filter, "active", "Активные", t.active))
            (filter_link(cfg, filter, "paused", "На паузе", t.paused))
            (filter_link(cfg, filter, "soon", "Скоро продление", soon))
        }

        (card(
            "Агенты",
            Some(&format!("{} из {}", fmt_num(visible.len() as i64), fmt_num(t.total))),
            html! {
                div class="table-wrap" {
                    table class="grid agents" {
                        thead {
                            tr {
                                th scope="col" { "Клиент" }
                                th scope="col" { "Проект / сайт" }
                                th scope="col" { "Статус" }
                                th scope="col" { "Оплачен до" }
                                th scope="col" { "Кредиты" }
                                th scope="col" { "Модели" }
                                th scope="col" { "Активность" }
                                th scope="col" class="actions-col" { "Действия" }
                            }
                        }
                        tbody {
                            @if visible.is_empty() {
                                tr {
                                    td colspan="8" class="empty" {
                                        "Агентов по этому фильтру нет."
                                    }
                                }
                            }
                            @for a in &visible {
                                (row(cfg, user, a, filter))
                            }
                        }
                    }
                }
            },
        ))
    };

    crate::ui::layout::page(cfg, user, "Продукт", "dash", body)
}

fn filter_link(cfg: &Config, current: &str, key: &str, label: &str, count: i64) -> Markup {
    let class = if current == key { "chip on" } else { "chip" };
    html! {
        a href=(cfg.url(&format!("/?filter={key}"))) class=(class) {
            (label)
            span class="n" { (fmt_num(count)) }
        }
    }
}

fn row(cfg: &Config, user: &CurrentUser, a: &Agent, filter: &str) -> Markup {
    let detail_url = cfg.url(&format!("/agents/{}", a.id));
    let is_active = a.status == "active";
    let used_pct = if a.credits_limit > 0 {
        ((a.credits_used * 100) / a.credits_limit).clamp(0, 100)
    } else {
        0
    };
    let client = a.client_name.as_deref().unwrap_or("—");
    let email = a.email.as_deref().unwrap_or("—");
    let project = a.project_title.as_deref().unwrap_or("—");

    html! {
        tr class=(if a.renewal() == Renewal::Expired { "expired-row" } else { "" }) {
            td data-label="Клиент" {
                div class="cell-strong" { (client) }
                div class="cell-sub" { (email) }
            }
            td data-label="Проект / сайт" {
                div class="cell-strong" { (project) }
                @if let Some(href) = a.site_href() {
                    a class="cell-sub site" href=(href) target="_blank" rel="noopener noreferrer" {
                        (a.site_display().unwrap_or_default())
                    }
                } @else {
                    div class="cell-sub" { "сайт не указан" }
                }
            }
            td data-label="Статус" {
                (status_chip(&a.status))
                @if !a.install_ok() {
                    div class="cell-sub" { "скрипт не установлен" }
                }
            }
            td data-label="Оплачен до" {
                @if let Some(end) = a.paid_until() {
                    div class="renew-line" {
                        span class="date" title=(fmt_dt(end)) { (fmt_date(end)) }
                        (renewal_badge(a))
                    }
                } @else {
                    div class="renew-line" { (renewal_badge(a)) }
                }
            }
            td data-label="Кредиты" {
                div class="credits-top" {
                    span { "исп " strong { (fmt_num(a.credits_used)) } }
                    span class="sep" { "/" }
                    span { "ост " strong { (fmt_num(a.total_left())) } }
                }
                @if a.credits_limit > 0 {
                    div class="bar" title=(format!("Израсходовано {} из {}", fmt_num(a.credits_used), fmt_num(a.credits_limit))) {
                        div class="bar-fill" style=(format!("width:{used_pct}%")) {}
                    }
                }
                div class="cell-sub" {
                    "лимит " (fmt_num(a.credits_limit))
                    @if a.topup_left > 0 { " · докупки " (fmt_num(a.topup_left)) }
                }
            }
            td data-label="Модели" {
                @if a.models.is_empty() {
                    span class="muted" { "—" }
                } @else {
                    div class="models" {
                        @for m in a.models.iter().take(2) {
                            span class="model" title=(format!("{} · {} сообщений · {} токенов", m.model, fmt_num(m.messages), fmt_num(m.tokens))) {
                                (m.model)
                                span class="model-n" { (fmt_num(m.messages)) }
                            }
                        }
                    }
                }
            }
            td data-label="Активность" {
                @if let Some(dt) = a.last_activity.or(a.last_seen_at) {
                    div class="cell-strong" { (human_age(dt)) }
                    div class="cell-sub" { (fmt_dt(dt)) }
                } @else {
                    span class="muted" { "—" }
                }
            }
            td data-label="Действия" class="actions" {
                div class="row" {
                    a class="btn sm" href=(detail_url) { "Открыть" }
                    form method="post" action=(cfg.url(&format!("/agents/{}/toggle", a.id))) {
                        input type="hidden" name="csrf" value=(user.csrf);
                        input type="hidden" name="back" value=(format!("/?filter={filter}"));
                        button class=(if is_active { "btn sm ghost" } else { "btn sm primary" })
                            type="submit"
                            title=(if is_active { "Поставить на паузу" } else { "Включить агента" }) {
                            @if is_active { "Выключить" } @else { "Включить" }
                        }
                    }
                }
            }
        }
    }
}
