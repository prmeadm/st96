//! Глобальные настройки продукта «Sale AI-агент» и нормализация конфига агента.
//!
//! Порт `crm/server/saleAgent/settings.ts`: те же наборы, дефолты и правила
//! отбрасывания неизвестных значений. Панель — только читатель конфига агента,
//! писать она может лишь `crm.app_settings.sale_agent_product`.

use serde_json::{json, Value};

pub const MASCOT_THEMES: [&str; 5] = ["acid", "pink", "violet", "paper", "ink"];
pub const ACCESSORIES: [&str; 3] = ["scarf", "glasses", "earrings"];
pub const ACCESSORY_COLORS: [&str; 5] = ["pink", "acid", "violet", "paper", "ink"];
pub const CHAT_THEMES: [&str; 4] = ["acid", "pink", "violet", "paper"];
pub const POSITIONS: [&str; 2] = ["right", "left"];
pub const FEATURE_KEYS: [(&str, &str); 12] = [
    ("voice", "Голос"),
    ("lead_form", "Форма заявки"),
    ("site_actions", "Действия на сайте"),
    ("proactive", "Проактивные подсказки"),
    ("summary", "Сводка клиенту"),
    ("catalog_site", "Каталог: парсинг сайта"),
    ("catalog_feed", "Каталог: XML/YML-фид"),
    ("catalog_database", "Каталог: база данных"),
    ("action_navigate", "Действие: открыть страницу"),
    ("action_scroll", "Действие: прокрутка"),
    ("action_highlight", "Действие: подсветка"),
    ("action_form", "Действие: форма заявки"),
];

#[derive(Clone, Debug, PartialEq)]
pub struct AppearanceOptions {
    pub mascot: Vec<String>,
    pub accessories: Vec<String>,
    pub accessory_colors: Vec<String>,
    pub chat: Vec<String>,
    pub positions: Vec<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct ProductFeatures {
    pub voice: bool,
    pub lead_form: bool,
    pub site_actions: bool,
    pub proactive: bool,
    pub summary: bool,
    pub catalog_site: bool,
    pub catalog_feed: bool,
    pub catalog_database: bool,
    pub action_navigate: bool,
    pub action_scroll: bool,
    pub action_highlight: bool,
    pub action_form: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct WidgetAppearance {
    pub mascot: String,
    pub accessories: Vec<String>,
    pub accessory_color: String,
    pub chat: String,
    pub position: String,
}

#[derive(Clone, Debug, PartialEq)]
pub struct ProductSettings {
    pub appearance: AppearanceOptions,
    pub features: ProductFeatures,
    pub defaults: WidgetAppearance,
}

fn strs(list: &[&str]) -> Vec<String> {
    list.iter().map(|s| s.to_string()).collect()
}

pub fn default_appearance() -> WidgetAppearance {
    WidgetAppearance {
        mascot: "acid".into(),
        accessories: Vec::new(),
        accessory_color: "pink".into(),
        chat: "acid".into(),
        position: "right".into(),
    }
}

pub fn default_product_settings() -> ProductSettings {
    ProductSettings {
        appearance: AppearanceOptions {
            mascot: strs(&MASCOT_THEMES),
            accessories: strs(&ACCESSORIES),
            accessory_colors: strs(&ACCESSORY_COLORS),
            chat: strs(&CHAT_THEMES),
            positions: strs(&POSITIONS),
        },
        features: ProductFeatures {
            voice: true,
            lead_form: true,
            site_actions: true,
            proactive: false,
            summary: true,
            catalog_site: true,
            catalog_feed: true,
            catalog_database: true,
            action_navigate: true,
            action_scroll: true,
            action_highlight: true,
            action_form: true,
        },
        defaults: default_appearance(),
    }
}

/// Как TS `list()`: только известные значения, дедупликация, пусто → все известные.
fn allowed_list(value: Option<&Value>, known: &[&str]) -> Vec<String> {
    if let Some(Value::Array(items)) = value {
        let mut out: Vec<String> = Vec::new();
        for item in items {
            if let Some(s) = item.as_str() {
                if known.contains(&s) && !out.iter().any(|x| x == s) {
                    out.push(s.to_string());
                }
            }
        }
        if !out.is_empty() {
            return out;
        }
    }
    strs(known)
}

fn one_of(value: Option<&str>, allowed: &[String], fallback: &str) -> String {
    match value {
        Some(v) if allowed.iter().any(|a| a == v) => v.to_string(),
        _ => fallback.to_string(),
    }
}

fn flag(obj: Option<&Value>, key: &str, fallback: bool) -> bool {
    obj.and_then(|o| o.get(key))
        .and_then(Value::as_bool)
        .unwrap_or(fallback)
}

/// Порт `normalizeProductSettings`: безопасный вид сохранённых глобальных настроек.
pub fn normalize_product_settings(raw: Option<&Value>) -> ProductSettings {
    let r = raw.unwrap_or(&Value::Null);
    let app = r.get("appearance");
    let appearance = AppearanceOptions {
        mascot: allowed_list(app.and_then(|a| a.get("mascot")), &MASCOT_THEMES),
        accessories: allowed_list(app.and_then(|a| a.get("accessories")), &ACCESSORIES),
        accessory_colors: allowed_list(
            app.and_then(|a| a.get("accessory_colors")),
            &ACCESSORY_COLORS,
        ),
        chat: allowed_list(app.and_then(|a| a.get("chat")), &CHAT_THEMES),
        positions: allowed_list(app.and_then(|a| a.get("positions")), &POSITIONS),
    };

    let f = r.get("features");
    let features = ProductFeatures {
        voice: flag(f, "voice", true),
        lead_form: flag(f, "lead_form", true),
        site_actions: flag(f, "site_actions", true),
        proactive: flag(f, "proactive", false),
        summary: flag(f, "summary", true),
        catalog_site: flag(f, "catalog_site", true),
        catalog_feed: flag(f, "catalog_feed", true),
        catalog_database: flag(f, "catalog_database", true),
        action_navigate: flag(f, "action_navigate", true),
        action_scroll: flag(f, "action_scroll", true),
        action_highlight: flag(f, "action_highlight", true),
        action_form: flag(f, "action_form", true),
    };

    let d = r.get("defaults");
    let default_accessories: Vec<String> = match d.and_then(|d| d.get("accessories")) {
        Some(Value::Array(items)) => {
            let mut out: Vec<String> = Vec::new();
            for item in items {
                if let Some(s) = item.as_str() {
                    if appearance.accessories.iter().any(|a| a == s) && !out.iter().any(|x| x == s)
                    {
                        out.push(s.to_string());
                    }
                }
            }
            out.truncate(3);
            out
        }
        _ => Vec::new(),
    };
    let default_mascot = one_of(
        d.and_then(|d| d.get("mascot")).and_then(Value::as_str),
        &appearance.mascot,
        &appearance.mascot[0],
    );
    let default_accessory_color = one_of(
        d.and_then(|d| d.get("accessory_color"))
            .and_then(Value::as_str),
        &appearance.accessory_colors,
        &appearance.accessory_colors[0],
    );
    let default_chat = one_of(
        d.and_then(|d| d.get("chat")).and_then(Value::as_str),
        &appearance.chat,
        &appearance.chat[0],
    );
    let default_position = one_of(
        d.and_then(|d| d.get("position")).and_then(Value::as_str),
        &appearance.positions,
        &appearance.positions[0],
    );

    ProductSettings {
        appearance,
        features,
        defaults: WidgetAppearance {
            mascot: default_mascot,
            accessories: default_accessories,
            accessory_color: default_accessory_color,
            chat: default_chat,
            position: default_position,
        },
    }
}

/// JSON для `crm.app_settings.value` — ровно формат контракта §2.
pub fn product_settings_json(s: &ProductSettings) -> Value {
    json!({
        "appearance": {
            "mascot": s.appearance.mascot,
            "accessories": s.appearance.accessories,
            "accessory_colors": s.appearance.accessory_colors,
            "chat": s.appearance.chat,
            "positions": s.appearance.positions,
        },
        "features": {
            "voice": s.features.voice,
            "lead_form": s.features.lead_form,
            "site_actions": s.features.site_actions,
            "proactive": s.features.proactive,
            "summary": s.features.summary,
            "catalog_site": s.features.catalog_site,
            "catalog_feed": s.features.catalog_feed,
            "catalog_database": s.features.catalog_database,
            "action_navigate": s.features.action_navigate,
            "action_scroll": s.features.action_scroll,
            "action_highlight": s.features.action_highlight,
            "action_form": s.features.action_form,
        },
        "defaults": {
            "mascot": s.defaults.mascot,
            "accessories": s.defaults.accessories,
            "accessory_color": s.defaults.accessory_color,
            "chat": s.defaults.chat,
            "position": s.defaults.position,
        }
    })
}

// ── Палитры (docs/SALE-AGENT-PANEL.md §2) ────────────────────────────────────

pub fn mascot_palette(theme: &str) -> &'static [&'static str] {
    match theme {
        "pink" => &["#FFD6EA", "#FF9AD5", "#FF5FA8", "#FF2D95", "#C4126E"],
        "violet" => &["#EFE9FF", "#B79BFF", "#8B6BFF", "#6547D6"],
        "paper" => &["#FFFFFF", "#F8F7F1", "#EDEBE2", "#D8D5C8"],
        "ink" => &["#4A4A52", "#333338", "#24242A", "#17171B", "#0C0C0E"],
        _ => &["#FDFFB4", "#EEFF74", "#DDFF4A", "#C3E92F", "#9DBE1C"],
    }
}

pub fn accessory_palette(color: &str) -> &'static [&'static str] {
    match color {
        "acid" => &["#E9FFA0", "#D8FF3F", "#8FA60F"],
        "violet" => &["#C9B8FF", "#8B6BFF", "#4B32A8"],
        "paper" => &["#FFFFFF", "#E7E5DA", "#9A978A"],
        "ink" => &["#565660", "#14150E", "#000000"],
        _ => &["#FFBBD9", "#FF5FA8", "#B01E5E"],
    }
}

pub fn chat_accent(theme: &str) -> &'static str {
    match theme {
        "pink" => "#ff5fa8",
        "violet" => "#8b6bff",
        "paper" => "#f5f4ef",
        _ => "#d8ff3f",
    }
}

/// Инлайн-градиент для свотча маскота.
pub fn gradient_css(stops: &[&str]) -> String {
    let list = stops.join(", ");
    format!("linear-gradient(135deg, {list})")
}

// ── Подписи ──────────────────────────────────────────────────────────────────

pub fn theme_label(theme: &str) -> &'static str {
    match theme {
        "pink" => "Розовый",
        "violet" => "Фиолетовый",
        "paper" => "Бумага",
        "ink" => "Чернила",
        _ => "Кислотный",
    }
}

pub fn accessory_label(a: &str) -> &'static str {
    match a {
        "glasses" => "Очки",
        "earrings" => "Серьги",
        _ => "Шарф",
    }
}

pub fn position_label(p: &str) -> &'static str {
    if p == "left" {
        "Слева"
    } else {
        "Справа"
    }
}

pub fn tone_label(t: &str) -> &'static str {
    match t {
        "expert" => "Экспертный",
        "concise" => "Краткий",
        "sales" => "Продающий",
        _ => "Дружелюбный",
    }
}

pub fn methodology_label(m: &str) -> &'static str {
    match m {
        "spin" => "SPIN",
        "aida" => "AIDA",
        "challenger" => "Challenger",
        "pas" => "PAS",
        "fab" => "FAB",
        "strict_script" => "Строгий скрипт",
        "custom" => "Свой промпт",
        _ => "Консультативная",
    }
}

pub fn persona_label(p: &str) -> &'static str {
    match p {
        "expert" => "Эксперт",
        "business" => "Деловой",
        "youth" => "Молодёжный",
        "premium" => "Премиальный",
        "humorous" => "С юмором",
        _ => "Дружелюбный",
    }
}

pub fn depth_label(d: &str) -> &'static str {
    match d {
        "quick_lead" => "Быстрый лид",
        "deep" => "Глубокая",
        _ => "Сбалансированная",
    }
}

pub fn platform_label(p: &str) -> &'static str {
    match p {
        "tilda" => "Tilda",
        "wordpress" => "WordPress",
        "bitrix24" => "Битрикс24",
        _ => "Свой сайт",
    }
}

pub fn summary_interval_label(v: &str) -> &'static str {
    if v == "weekly" {
        "еженедельно"
    } else {
        "ежедневно"
    }
}

// ── Чтение конфига агента (read-only) ────────────────────────────────────────

#[derive(Clone, Debug)]
pub struct AgentConfigView {
    pub name: String,
    pub greeting: String,
    pub tone: String,
    pub methodology: String,
    pub persona: String,
    pub persistence: i64,
    pub depth: String,
    pub lang: String,
    pub platform: String,
    pub appearance: WidgetAppearance,
}

fn limited_str(raw: &Value, key: &str, max: usize, fallback: &str) -> String {
    let s = raw.get(key).and_then(Value::as_str).unwrap_or("").trim();
    if s.is_empty() {
        return fallback.to_string();
    }
    s.chars().filter(|c| !c.is_control()).take(max).collect()
}

fn one_of_value(value: Option<&str>, allowed: &[String], fallback: &str) -> String {
    match value {
        Some(v) if allowed.iter().any(|a| a == v) => v.to_string(),
        _ => fallback.to_string(),
    }
}

fn chat_from_accent(accent: Option<&str>) -> String {
    match accent {
        Some("#ff5fa8") => "pink".into(),
        Some("#8b6bff") => "violet".into(),
        Some("#f5f4ef") => "paper".into(),
        _ => "acid".into(),
    }
}

/// Порт `normalizeConfig` в части, которую показывает панель.
pub fn agent_config_view(raw: &Value, opts: &AppearanceOptions) -> AgentConfigView {
    let all = default_product_settings().appearance;
    let allowed = AppearanceOptions {
        mascot: if opts.mascot.is_empty() {
            all.mascot
        } else {
            opts.mascot.clone()
        },
        accessories: if opts.accessories.is_empty() {
            all.accessories
        } else {
            opts.accessories.clone()
        },
        accessory_colors: if opts.accessory_colors.is_empty() {
            all.accessory_colors
        } else {
            opts.accessory_colors.clone()
        },
        chat: if opts.chat.is_empty() {
            all.chat
        } else {
            opts.chat.clone()
        },
        positions: if opts.positions.is_empty() {
            all.positions
        } else {
            opts.positions.clone()
        },
    };

    let fallback = WidgetAppearance {
        mascot: one_of(Some("acid"), &allowed.mascot, &allowed.mascot[0]),
        accessories: Vec::new(),
        accessory_color: one_of(
            Some("pink"),
            &allowed.accessory_colors,
            &allowed.accessory_colors[0],
        ),
        chat: one_of(Some("acid"), &allowed.chat, &allowed.chat[0]),
        position: one_of(Some("right"), &allowed.positions, &allowed.positions[0]),
    };

    let appearance = match raw.get("appearance") {
        Some(Value::Object(a)) => {
            let accessories: Vec<String> = match a.get("accessories") {
                Some(Value::Array(items)) => {
                    let mut out: Vec<String> = Vec::new();
                    for item in items {
                        if let Some(s) = item.as_str() {
                            if allowed.accessories.iter().any(|x| x == s)
                                && !out.iter().any(|x| x == s)
                            {
                                out.push(s.to_string());
                            }
                        }
                    }
                    out.truncate(3);
                    out
                }
                _ => fallback.accessories.clone(),
            };
            WidgetAppearance {
                mascot: one_of(
                    a.get("mascot").and_then(Value::as_str),
                    &allowed.mascot,
                    &fallback.mascot,
                ),
                accessories,
                accessory_color: one_of(
                    a.get("accessory_color").and_then(Value::as_str),
                    &allowed.accessory_colors,
                    &fallback.accessory_color,
                ),
                chat: one_of(
                    a.get("chat").and_then(Value::as_str),
                    &allowed.chat,
                    &fallback.chat,
                ),
                position: one_of(
                    a.get("position").and_then(Value::as_str),
                    &allowed.positions,
                    &fallback.position,
                ),
            }
        }
        _ => {
            // Старый формат: accent/position в корне конфига.
            let chat = chat_from_accent(raw.get("accent").and_then(Value::as_str));
            WidgetAppearance {
                mascot: fallback.mascot.clone(),
                accessories: fallback.accessories.clone(),
                accessory_color: fallback.accessory_color.clone(),
                chat: one_of(Some(&chat), &allowed.chat, &fallback.chat),
                position: one_of(
                    raw.get("position").and_then(Value::as_str),
                    &allowed.positions,
                    &fallback.position,
                ),
            }
        }
    };

    let persistence = match raw.get("persistence") {
        Some(v) => match v.as_f64().or_else(|| v.as_i64().map(|i| i as f64)) {
            Some(n) if n.is_finite() => (n.round() as i64).clamp(0, 10),
            _ => 5,
        },
        None => 5,
    };

    AgentConfigView {
        name: limited_str(raw, "name", 80, "AI-агент"),
        greeting: limited_str(raw, "greeting", 500, "Здравствуйте! Чем могу помочь?"),
        tone: one_of_value(
            raw.get("tone").and_then(Value::as_str),
            &strs(&["friendly", "expert", "concise", "sales"]),
            "friendly",
        ),
        methodology: one_of_value(
            raw.get("methodology").and_then(Value::as_str),
            &strs(&[
                "consultative",
                "spin",
                "aida",
                "challenger",
                "pas",
                "fab",
                "strict_script",
                "custom",
            ]),
            "consultative",
        ),
        persona: one_of_value(
            raw.get("persona").and_then(Value::as_str),
            &strs(&[
                "friendly", "expert", "business", "youth", "premium", "humorous",
            ]),
            "friendly",
        ),
        persistence,
        depth: one_of_value(
            raw.get("depth").and_then(Value::as_str),
            &strs(&["quick_lead", "balanced", "deep"]),
            "balanced",
        ),
        lang: if raw.get("lang").and_then(Value::as_str) == Some("en") {
            "en".into()
        } else {
            "ru".into()
        },
        platform: one_of_value(
            raw.get("platform").and_then(Value::as_str),
            &strs(&["custom", "tilda", "wordpress", "bitrix24"]),
            "custom",
        ),
        appearance,
    }
}

#[derive(Clone, Debug, Default)]
pub struct DeliveryView {
    pub email_enabled: bool,
    pub email_addresses: usize,
    pub telegram_enabled: bool,
    pub telegram_chat: bool,
    pub telegram_thread: bool,
    pub webhook_enabled: bool,
    pub webhook_url: bool,
    pub summary_enabled: bool,
    pub summary_interval: String,
}

/// Доставка заявок: только факт включения и настройки, без секретов.
pub fn delivery_view(raw: &Value) -> DeliveryView {
    let email = raw.get("email");
    let telegram = raw.get("telegram");
    let webhook = raw.get("webhook");
    let summary = raw.get("summary");
    DeliveryView {
        email_enabled: flag(email, "enabled", false),
        email_addresses: email
            .and_then(|e| e.get("addresses"))
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter(|v| v.as_str().is_some_and(|s| !s.trim().is_empty()))
                    .count()
            })
            .unwrap_or(0),
        telegram_enabled: flag(telegram, "enabled", false),
        telegram_chat: telegram
            .and_then(|t| t.get("chat_id"))
            .and_then(Value::as_str)
            .is_some_and(|s| !s.trim().is_empty()),
        telegram_thread: telegram
            .and_then(|t| t.get("thread_id"))
            .and_then(Value::as_str)
            .is_some_and(|s| !s.trim().is_empty()),
        webhook_enabled: flag(webhook, "enabled", false),
        webhook_url: webhook
            .and_then(|w| w.get("url"))
            .and_then(Value::as_str)
            .is_some_and(|s| !s.trim().is_empty()),
        summary_enabled: flag(summary, "enabled", false),
        summary_interval: summary
            .and_then(|s| s.get("interval"))
            .and_then(Value::as_str)
            .filter(|s| *s == "weekly")
            .unwrap_or("daily")
            .to_string(),
    }
}

/// Как `maskKey` в settings.ts: `sa_abc…9f01`.
pub fn mask_key(key: &str) -> String {
    let chars: Vec<char> = key.chars().collect();
    if chars.len() <= 8 {
        return key.to_string();
    }
    let head: String = chars.iter().take(6).collect();
    let tail: String = chars.iter().skip(chars.len() - 4).collect();
    format!("{head}…{tail}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_match_contract() {
        let s = default_product_settings();
        assert_eq!(
            s.appearance.mascot,
            vec!["acid", "pink", "violet", "paper", "ink"]
        );
        assert!(s.features.voice && !s.features.proactive);
        assert_eq!(s.defaults.mascot, "acid");
        assert_eq!(s.defaults.accessory_color, "pink");
    }

    #[test]
    fn empty_lists_fall_back_to_all() {
        let s = normalize_product_settings(Some(&json!({"appearance": {"mascot": []}})));
        assert_eq!(s.appearance.mascot.len(), 5);
    }

    #[test]
    fn unknown_values_are_dropped() {
        let s = normalize_product_settings(Some(&json!({
            "appearance": {"mascot": ["pink", "gold"], "positions": ["left"]},
            "features": {"voice": false, "unknown": true},
            "defaults": {"mascot": "gold", "position": "left"}
        })));
        assert_eq!(s.appearance.mascot, vec!["pink"]);
        assert!(s.appearance.positions == vec!["left"]);
        assert!(!s.features.voice);
        assert!(s.features.lead_form);
        assert_eq!(s.defaults.mascot, "pink");
        assert_eq!(s.defaults.position, "left");
    }

    #[test]
    fn old_accent_maps_to_chat_theme() {
        let opts = default_product_settings().appearance;
        let v = agent_config_view(&json!({"accent": "#ff5fa8", "position": "left"}), &opts);
        assert_eq!(v.appearance.chat, "pink");
        assert_eq!(v.appearance.position, "left");
        assert_eq!(v.appearance.mascot, "acid");
    }

    #[test]
    fn appearance_outside_allowed_falls_back() {
        let opts = normalize_product_settings(Some(&json!({
            "appearance": {"mascot": ["ink"], "chat": ["violet"]},
            "defaults": {"mascot": "ink"}
        })));
        let v = agent_config_view(
            &json!({"appearance": {"mascot": "pink", "chat": "acid"}}),
            &opts.appearance,
        );
        assert_eq!(v.appearance.mascot, "ink");
        assert_eq!(v.appearance.chat, "violet");
    }

    #[test]
    fn mask_keeps_short_keys() {
        assert_eq!(mask_key("sa_short"), "sa_short");
        assert_eq!(mask_key("sa_abcdefghijkl"), "sa_abc…ijkl");
    }
}
