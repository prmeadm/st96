//! Карточка агента: клиент, период, кредиты, внешний вид, расход, модели, ошибки.

use maud::{html, Markup};

use crate::auth::CurrentUser;
use crate::config::Config;
use crate::db::AgentDetail;
use crate::model::Agent;
use crate::product::ProductSettings;
use crate::product::{
    accessory_label, accessory_palette, agent_config_view, chat_accent, delivery_view, depth_label,
    gradient_css, mascot_palette, mask_key, methodology_label, persona_label, platform_label,
    position_label, summary_interval_label, theme_label, tone_label, FEATURE_KEYS,
};
use crate::ui::{
    card, credits_phrase, days_phrase, error_level_class, feature_label, fmt_date, fmt_dt,
    fmt_money, fmt_num, human_age, last_days, on_off, renewal_badge, short_day, status_chip,
};

pub struct PageData<'a> {
    pub cfg: &'a Config,
    pub user: &'a CurrentUser,
    pub agent: &'a Agent,
    pub detail: &'a AgentDetail,
    pub settings: &'a ProductSettings,
}

pub fn render(d: &PageData<'_>) -> Markup {
    let a = d.agent;
    let cfg = d.cfg;
    let config = agent_config_view(&a.config, &d.settings.appearance);
    let delivery = delivery_view(&a.delivery);
    let detail_url = cfg.url(&format!("/agents/{}", a.id));
    let is_active = a.status == "active";
    let client = a.client_name.as_deref().unwrap_or("—");
    let project = a.project_title.as_deref().unwrap_or("—");

    let body = html! {
        a class="back" href=(cfg.url("/")) { "← Все агенты" }

        div class="page-h" {
            div class="page-h-main" {
                h1 class="h1" { (a.name) }
                p class="sub" {
                    (client) " · " (project)
                    @if let Some(host) = a.site_display() {
                        " · " a class="site" href=(a.site_href().unwrap_or_default()) target="_blank" rel="noopener noreferrer" { (host) }
                    }
                }
            }
            div class="page-actions" {
                (status_chip(&a.status))
                form method="post" action=(cfg.url(&format!("/agents/{}/toggle", a.id))) {
                    input type="hidden" name="csrf" value=(d.user.csrf);
                    input type="hidden" name="back" value=(detail_url);
                    button class=(if is_active { "btn" } else { "btn primary" }) type="submit" {
                        @if is_active { "Выключить агента" } @else { "Включить агента" }
                    }
                }
                a class="btn ghost" href=(cfg.url(&format!("/agents/{}/db", a.id))) { "Каталог из БД" }
                @if let Some(href) = a.site_href() {
                    a class="btn ghost" href=(href) target="_blank" rel="noopener noreferrer" { "Открыть сайт" }
                }
            }
        }

        div class="detail" {
            (card("Клиент и сайт", None, client_card(a)))
            (period_card(a))
            (html! { section class="card span2" {
                div class="card-h" { h2 { "Внешний вид" } span class="card-sub" { "только просмотр" } }
                (appearance_card(&config.appearance))
            }})
            (settings_card(&config))
            (features_card(d.settings, cfg))
            (delivery_card(&delivery))
            (models_card(a))
            (usage_card(a, d.detail))
            (errors_card(d.detail))
        }
    };

    crate::ui::layout::page(
        cfg,
        d.user,
        &format!("{} — {}", a.name, client),
        "dash",
        body,
    )
}

fn client_card(a: &Agent) -> Markup {
    html! {
        dl class="kv" {
            dt { "Клиент" }
            dd { (a.client_name.as_deref().unwrap_or("—")) }
            dt { "Email" }
            dd {
                @if let Some(email) = a.email.as_deref() {
                    a href=(format!("mailto:{email}")) { (email) }
                } @else { span class="muted" { "—" } }
            }
            dt { "Telegram" }
            dd {
                @if let Some(tg) = a.tg_username.as_deref() {
                    a href=(format!("https://t.me/{tg}")) target="_blank" rel="noopener noreferrer" { "@" (tg) }
                } @else { span class="muted" { "—" } }
            }
            dt { "Проект" }
            dd { (a.project_title.as_deref().unwrap_or("—")) }
            dt { "Сайт" }
            dd {
                @if let Some(href) = a.site_href() {
                    a href=(href) target="_blank" rel="noopener noreferrer" { (a.site_display().unwrap_or_default()) }
                } @else { span class="muted" { "не указан" } }
            }
            dt { "Публичный ключ" }
            dd {
                code class="mono" { (mask_key(&a.public_key)) }
                div class="tiny muted" { "полный ключ не отображается" }
            }
            dt { "Заявок всего" }
            dd { (fmt_num(a.leads_total)) }
            dt { "Создан" }
            dd { (fmt_dt(a.created_at)) }
            dt { "Установка скрипта" }
            dd {
                @if a.install_ok() {
                    span class="chip green" { "скрипт на сайте" }
                    div class="tiny muted" { "последняя активность: " (human_age(a.last_seen_at.unwrap_or(a.created_at))) }
                } @else {
                    span class="chip grey" { "скрипт не установлен" }
                    div class="tiny muted" { "last_seen_at пуст — виджет ещё не открывался" }
                }
            }
        }
    }
}

fn period_card(a: &Agent) -> Markup {
    let used_pct = if a.credits_limit > 0 {
        ((a.credits_used * 100) / a.credits_limit).clamp(0, 100)
    } else {
        0
    };
    html! {
        section class="card" {
            div class="card-h" { h2 { "Период и кредиты" } span class="card-sub" { "пакет агента" } }
            @if a.period_end.is_some() {
                dl class="kv" {
                    dt { "Период" }
                    dd {
                        @if let Some(start) = a.period_start { (fmt_date(start)) " → " }
                        (fmt_date(a.period_end.unwrap_or_default()))
                    }
                    dt { "Осталось" }
                    dd { (renewal_badge(a)) }
                    dt { "Лимит периода" }
                    dd { (credits_phrase(a.credits_limit)) }
                    dt { "Израсходовано" }
                    dd { (credits_phrase(a.credits_used)) }
                    dt { "Остаток периода" }
                    dd { (credits_phrase(a.period_left())) }
                    dt { "Докупки" }
                    dd { (credits_phrase(a.topup_left)) }
                    dt { "Всего остаток" }
                    dd { strong { (credits_phrase(a.total_left())) } }
                }
                @if a.credits_limit > 0 {
                    div class="bar big" { div class="bar-fill" style=(format!("width:{used_pct}%")) {} }
                    div class="tiny muted" { "израсходовано " (used_pct) "% лимита периода" }
                }
            } @else {
                div class="alert amber" { "Активного периода пакета агента нет." }
                @if let Some(end) = a.latest_period_end {
                    p class="hint" { "Последний период закончился " (fmt_date(end)) " (" (human_age(end)) ")." }
                }
                dl class="kv" {
                    dt { "Остаток докупок" }
                    dd { (credits_phrase(a.topup_left)) }
                    dt { "Всего остаток" }
                    dd { strong { (credits_phrase(a.total_left())) } }
                }
            }
        }
    }
}

fn swatch_item(label: &str, value: &str, style: &str, round: bool) -> Markup {
    html! {
        div class="appear-item" {
            span class=(if round { "sw-dot" } else { "sw-theme" }) style=(style) {}
            span class="appear-k" { (label) }
            span class="appear-v" { (value) }
        }
    }
}

fn appearance_card(appearance: &crate::product::WidgetAppearance) -> Markup {
    let mascot_style = format!(
        "background:{}",
        gradient_css(mascot_palette(&appearance.mascot))
    );
    let accessory_style = format!(
        "background:{}",
        gradient_css(accessory_palette(&appearance.accessory_color))
    );
    let chat_style = format!("background:{}", chat_accent(&appearance.chat));
    html! {
        div class="appear-grid" {
            (swatch_item("Маскот", theme_label(&appearance.mascot), &mascot_style, true))
            (swatch_item("Тема чата", theme_label(&appearance.chat), &chat_style, false))
            (swatch_item("Цвет аксессуаров", theme_label(&appearance.accessory_color), &accessory_style, true))
            div class="appear-item" {
                span class="appear-pos" { @if appearance.position == "left" { "← Слева" } @else { "Справа →" } }
                span class="appear-k" { "Место виджета" }
                span class="appear-v" { (position_label(&appearance.position)) }
            }
            div class="appear-item" {
                span class="appear-k" { "Аксессуары" }
                @if appearance.accessories.is_empty() {
                    span class="muted" { "без аксессуаров" }
                } @else {
                    div class="chips" {
                        @for item in &appearance.accessories {
                            span class="chip" { (accessory_label(item)) }
                        }
                    }
                }
            }
        }
        p class="hint" {
            "Наборы задаёт продукт; панель показывает сохранённый выбор клиента. Клиент меняет его в кабинете."
        }
    }
}

fn settings_card(config: &crate::product::AgentConfigView) -> Markup {
    html! {
        section class="card" {
            div class="card-h" { h2 { "Настройки агента" } span class="card-sub" { "read-only" } }
            dl class="kv" {
            dt { "Имя" }
            dd { (config.name) }
            dt { "Приветствие" }
            dd class="pre" { (config.greeting) }
            dt { "Тон" }
            dd { (tone_label(&config.tone)) }
            dt { "Методика" }
            dd { (methodology_label(&config.methodology)) }
            dt { "Персона" }
            dd { (persona_label(&config.persona)) }
            dt { "Настойчивость" }
            dd {
                (config.persistence) " / 10"
                div class="bar small" { div class="bar-fill" style=(format!("width:{}%", config.persistence * 10)) {} }
            }
            dt { "Глубина диалога" }
            dd { (depth_label(&config.depth)) }
            dt { "Язык" }
            dd { @if config.lang == "en" { "English" } @else { "Русский" } }
            dt { "Платформа установки" }
            dd { (platform_label(&config.platform)) }
            }
            p class="hint" {
                "Настройки агента — только чтение: имя, тон и знания правит клиент в кабинете."
            }
        }
    }
}

fn features_card(settings: &ProductSettings, cfg: &Config) -> Markup {
    html! {
        section class="card" {
            div class="card-h" { h2 { "Функции продукта" } span class="card-sub" { "глобально" } }
            div class="feat-list" {
            @for (key, _label) in FEATURE_KEYS {
                div class="feat" {
                    span { (feature_label(key)) }
                    (on_off(feature_on(&settings.features, key)))
                }
            }
            }
            p class="hint" {
                "Функции общие для всех агентов, меняются в " a href=(cfg.url("/settings")) { "настройках продукта" } "."
            }
        }
    }
}

fn feature_on(f: &crate::product::ProductFeatures, key: &str) -> bool {
    match key {
        "voice" => f.voice,
        "lead_form" => f.lead_form,
        "site_actions" => f.site_actions,
        "proactive" => f.proactive,
        "summary" => f.summary,
        _ => false,
    }
}

fn delivery_card(d: &crate::product::DeliveryView) -> Markup {
    html! {
        section class="card" {
            div class="card-h" { h2 { "Доставка заявок" } span class="card-sub" { "без секретов" } }
            dl class="kv" {
            dt { "Email" }
            dd {
                (on_off(d.email_enabled))
                @if d.email_enabled { span class="muted" { " · " (d.email_addresses) " адр." } }
            }
            dt { "Telegram" }
            dd {
                (on_off(d.telegram_enabled))
                @if d.telegram_enabled {
                    span class="muted" {
                        @if d.telegram_chat { " · чат настроен" } @else { " · чат не задан" }
                        @if d.telegram_thread { " · топик" }
                    }
                }
            }
            dt { "Webhook" }
            dd {
                (on_off(d.webhook_enabled))
                @if d.webhook_enabled {
                    span class="muted" { @if d.webhook_url { " · URL настроен" } @else { " · URL не задан" } }
                }
            }
            dt { "Сводка" }
            dd {
                (on_off(d.summary_enabled))
                @if d.summary_enabled { span class="muted" { " · " (summary_interval_label(&d.summary_interval)) } }
            }
            }
            p class="hint" { "Токен бота и подпись webhook в панели не показываются и не редактируются." }
        }
    }
}

fn models_card(a: &Agent) -> Markup {
    html! {
        section class="card" {
            div class="card-h" { h2 { "Модели" } span class="card-sub" { "sale_agent_messages" } }
            @if a.models.is_empty() {
                div class="empty-inline" { "Сообщений с моделью ещё не было." }
            } @else {
                div class="table-wrap" {
                    table class="grid compact" {
                        thead { tr { th { "Модель" } th class="num" { "Сообщения" } th class="num" { "Токены" } } }
                        tbody {
                            @for m in &a.models {
                                tr {
                                    td { code class="mono" { (m.model) } }
                                    td class="num" { (fmt_num(m.messages)) }
                                    td class="num" { (fmt_num(m.tokens)) }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

fn usage_card(a: &Agent, detail: &AgentDetail) -> Markup {
    let days = last_days(14);
    let max_messages = detail
        .daily
        .iter()
        .map(|d| d.messages)
        .max()
        .unwrap_or(0)
        .max(1);
    let has_any = detail
        .daily
        .iter()
        .any(|d| d.messages > 0 || d.tokens > 0 || d.credits > 0);
    html! {
        section class="card span2" {
            div class="card-h" {
                h2 { "Расход по дням" }
                span class="card-sub" { "14 дней · sale_agent_usage" }
            }
            div class="mini-stats" {
                div class="mini" { span class="mini-k" { "Сообщений за 30 дней" } span class="mini-v" { (fmt_num(a.usage.messages)) } }
                div class="mini" { span class="mini-k" { "Кредитов за 30 дней" } span class="mini-v" { (fmt_num(a.usage.credits)) } }
                div class="mini" { span class="mini-k" { "Токенов за 30 дней" } span class="mini-v" { (fmt_num(a.usage.tokens)) } }
                div class="mini" { span class="mini-k" { "Заявок за 30 дней" } span class="mini-v" { (fmt_num(a.usage.leads)) } }
                div class="mini" title=(format!("usage.cost за 30 дней: {}", fmt_money(a.usage.cost))) {
                    span class="mini-k" { "usage.cost всего" }
                    span class="mini-v" { (fmt_money(detail.cost_total)) }
                }
            }
            @if !has_any {
                div class="empty-inline" { "За последние 14 дней расхода нет — агент ещё не отвечал или виджет не установлен." }
            } @else {
                div class="table-wrap" {
                    table class="grid compact" {
                        thead {
                            tr {
                                th { "День" }
                                th class="num" { "Сообщения" }
                                th class="num" { "Кредиты" }
                                th class="num" { "Токены" }
                                th class="num" { "Заявки" }
                                th class="num" { "cost" }
                            }
                        }
                        tbody {
                            @for day in &days {
                                @let row = detail.daily.iter().find(|d| &d.day == day);
                                tr {
                                    td { (short_day(day)) }
                                    td class="num" {
                                        @if let Some(r) = row {
                                            (fmt_num(r.messages))
                                            @if r.messages > 0 {
                                                div class="bar tiny" { div class="bar-fill" style=(format!("width:{}%", (r.messages * 100 / max_messages).clamp(0, 100))) {} }
                                            }
                                        } @else { "0" }
                                    }
                                    td class="num" { @if let Some(r) = row { (fmt_num(r.credits)) } @else { "0" } }
                                    td class="num" { @if let Some(r) = row { (fmt_num(r.tokens)) } @else { "0" } }
                                    td class="num" { @if let Some(r) = row { (fmt_num(r.leads)) } @else { "0" } }
                                    td class="num" { @if let Some(r) = row { (fmt_money(r.cost)) } @else { "0" } }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

fn errors_card(detail: &AgentDetail) -> Markup {
    html! {
        section class="card span2" {
            div class="card-h" {
                h2 { "Последние ошибки" }
                span class="card-sub" { "sale_agent_errors · 5" }
            }
            @if detail.errors.is_empty() {
                div class="empty-inline" { "Ошибок нет." }
            } @else {
                ul class="errors" {
                    @for e in &detail.errors {
                        li {
                            div class="error-h" {
                                span class=(error_level_class(&e.level)) { (e.level) }
                                code class="mono" { (e.code.as_deref().unwrap_or("—")) }
                                span class="muted" { (e.scope) }
                                span class="sp" {}
                                span class="time muted" { (fmt_dt(e.created_at)) }
                            }
                            @if let Some(msg) = e.message.as_deref() {
                                div class="error-m" { (msg) }
                            }
                        }
                    }
                }
            }
        }
    }
}

// Заголовок про кредиты в карточке — держим рядом, чтобы не дублировать формат.
#[allow(dead_code)]
fn credits_line(agent: &Agent) -> String {
    format!(
        "{} · осталось {}",
        credits_phrase(agent.credits_used),
        credits_phrase(agent.total_left())
    )
}

#[allow(dead_code)]
fn days_line(agent: &Agent) -> String {
    match agent.renewal().days() {
        Some(d) => days_phrase(d),
        None => "—".to_string(),
    }
}
