//! Глобальные настройки продукта (`crm.app_settings.sale_agent_product`).

use maud::{html, Markup};

use crate::auth::CurrentUser;
use crate::config::Config;
use crate::product::{
    accessory_label, accessory_palette, chat_accent, gradient_css, mascot_palette,
    normalize_product_settings, position_label, product_settings_json, theme_label,
    ProductSettings, ACCESSORIES, ACCESSORY_COLORS, CHAT_THEMES, FEATURE_KEYS, MASCOT_THEMES,
    POSITIONS,
};
use crate::ui::feature_label;

pub fn render(
    cfg: &Config,
    user: &CurrentUser,
    settings: &ProductSettings,
    saved: bool,
    error: Option<&str>,
) -> Markup {
    let a = &settings.appearance;
    let body = html! {
        div class="page-h" {
            div {
                h1 class="h1" { "Настройки продукта" }
                p class="sub" {
                    "Наборы внешнего вида и функции Sale AI-агента. Применяются сразу, без пересборки."
                }
            }
            div class="page-actions" {
                button class="btn primary" type="submit" form="settings-form" { "Сохранить" }
            }
        }

        @if saved {
            div class="alert green" role="status" { "Настройки сохранены в " code { "crm.app_settings" } " (ключ " code { "sale_agent_product" } ")." }
        }
        @if let Some(err) = error {
            div class="alert red" role="alert" { (err) }
        }

        form id="settings-form" method="post" action=(cfg.url("/settings")) {
            input type="hidden" name="csrf" value=(user.csrf);

            section class="card" {
                div class="card-h" {
                    h2 { "Внешний вид" }
                    span class="card-sub" { "наборы, из которых выбирает клиент" }
                }
                p class="hint" {
                    "Если снять все галочки в группе, нормализация вернёт все известные варианты — это поведение "
                    code { "normalizeProductSettings" } "."
                }
                (opt_group("Маскоты", None, html! {
                    div class="checks" {
                        @for theme in MASCOT_THEMES {
                            (checkbox_style("mascot", theme, theme_label(theme), a.mascot.iter().any(|x| x == theme),
                                &format!("background:{}", gradient_css(mascot_palette(theme))), true))
                        }
                    }
                }))
                (opt_group("Аксессуары", None, html! {
                    div class="checks" {
                        @for item in ACCESSORIES {
                            (checkbox_plain("accessories", item, accessory_label(item), a.accessories.iter().any(|x| x == item)))
                        }
                    }
                }))
                (opt_group("Цвета аксессуаров", None, html! {
                    div class="checks" {
                        @for color in ACCESSORY_COLORS {
                            (checkbox_style("accessory_colors", color, theme_label(color), a.accessory_colors.iter().any(|x| x == color),
                                &format!("background:{}", gradient_css(accessory_palette(color))), true))
                        }
                    }
                }))
                (opt_group("Темы чата", None, html! {
                    div class="checks" {
                        @for theme in CHAT_THEMES {
                            (checkbox_style("chat", theme, theme_label(theme), a.chat.iter().any(|x| x == theme),
                                &format!("background:{}", chat_accent(theme)), false))
                        }
                    }
                }))
                (opt_group("Место виджета", None, html! {
                    div class="checks" {
                        @for pos in POSITIONS {
                            (checkbox_plain("positions", pos, position_label(pos), a.positions.iter().any(|x| x == pos)))
                        }
                    }
                }))
            }

            section class="card" {
                div class="card-h" {
                    h2 { "Дефолты для новых агентов" }
                    span class="card-sub" { "стартовый внешний вид" }
                }
                div class="form-grid" {
                    div class="fld" {
                        label for="defaults_mascot" { "Маскот" }
                        select id="defaults_mascot" name="defaults_mascot" {
                            @for theme in &a.mascot {
                                option value=(theme) selected[theme == &settings.defaults.mascot] { (theme_label(theme)) }
                            }
                        }
                    }
                    div class="fld" {
                        label for="defaults_chat" { "Тема чата" }
                        select id="defaults_chat" name="defaults_chat" {
                            @for theme in &a.chat {
                                option value=(theme) selected[theme == &settings.defaults.chat] { (theme_label(theme)) }
                            }
                        }
                    }
                    div class="fld" {
                        label for="defaults_accessory_color" { "Цвет аксессуаров" }
                        select id="defaults_accessory_color" name="defaults_accessory_color" {
                            @for color in &a.accessory_colors {
                                option value=(color) selected[color == &settings.defaults.accessory_color] { (theme_label(color)) }
                            }
                        }
                    }
                    div class="fld" {
                        label for="defaults_position" { "Место" }
                        select id="defaults_position" name="defaults_position" {
                            @for pos in &a.positions {
                                option value=(pos) selected[pos == &settings.defaults.position] { (position_label(pos)) }
                            }
                        }
                    }
                }
                div class="fld" {
                    label { "Аксессуары по умолчанию" }
                    div class="checks" {
                        @for item in &a.accessories {
                            (checkbox_plain("defaults_accessories", item, accessory_label(item),
                                settings.defaults.accessories.iter().any(|x| x == item)))
                        }
                    }
                }
            }

            section class="card" {
                div class="card-h" {
                    h2 { "Функции продукта" }
                    span class="card-sub" { "действуют на всех агентов" }
                }
                div class="switches" {
                    @for (key, _label) in FEATURE_KEYS {
                        label class="switch" {
                            input type="checkbox" name=(format!("feature_{key}")) checked[feature_on(settings, key)];
                            span class="switch-ui" {}
                            span class="switch-t" {
                                span class="switch-name" { (feature_label(key)) }
                                span class="switch-d" { (feature_desc(key)) }
                            }
                        }
                    }
                }
            }

            div class="savebar" {
                span class="hint" {
                    "Изменения сразу видны в кабинете клиента и публичном API. Хранится в "
                    code { "crm.app_settings" } " · ключ " code { "sale_agent_product" } "."
                }
                button class="btn primary" type="submit" { "Сохранить настройки" }
            }
        }
    };

    crate::ui::layout::page(cfg, user, "Настройки продукта", "settings", body)
}

fn feature_on(settings: &ProductSettings, key: &str) -> bool {
    match key {
        "voice" => settings.features.voice,
        "lead_form" => settings.features.lead_form,
        "site_actions" => settings.features.site_actions,
        "proactive" => settings.features.proactive,
        "summary" => settings.features.summary,
        "catalog_site" => settings.features.catalog_site,
        "catalog_feed" => settings.features.catalog_feed,
        "catalog_database" => settings.features.catalog_database,
        "action_navigate" => settings.features.action_navigate,
        "action_scroll" => settings.features.action_scroll,
        "action_highlight" => settings.features.action_highlight,
        "action_form" => settings.features.action_form,
        _ => false,
    }
}

fn feature_desc(key: &str) -> &'static str {
    match key {
        "voice" => "Озвучивание ответов: микрофон и чтение вслух (Web Speech).",
        "lead_form" => "Форма заявки внутри виджета.",
        "site_actions" => "Общий выключатель действий на сайте клиента.",
        "proactive" => "Подсказки-приглашения к диалогу. Пока не подключено.",
        "summary" => "Сводка работы агента клиенту (ежедневный cron).",
        "catalog_site" => "Разрешить клиенту наполнять каталог парсингом страниц сайта.",
        "catalog_feed" => "Разрешить загрузку XML/YML-фида из Tilda/WordPress/Битрикс24.",
        "catalog_database" => "Разрешить заявку на подключение базы данных (настраивает техспециалист ST96).",
        "action_navigate" => "Агент может открывать страницы сайта клиента.",
        "action_scroll" => "Агент может прокручивать страницу к блоку.",
        "action_highlight" => "Агент может подсвечивать блок на странице.",
        "action_form" => "Агент может открывать форму заявки с уже названными контактами.",
        _ => "",
    }
}

fn opt_group(title: &str, hint: Option<&str>, body: Markup) -> Markup {
    html! {
        div class="opt-group" {
            div class="opt-h" {
                h3 { (title) }
                @if let Some(h) = hint { span class="hint" { (h) } }
            }
            (body)
        }
    }
}

fn checkbox_plain(name: &str, value: &str, label: &str, checked: bool) -> Markup {
    html! {
        label class="check" {
            input type="checkbox" name=(name) value=(value) checked[checked];
            span class="check-box" {}
            span class="check-l" { (label) }
        }
    }
}

fn checkbox_style(
    name: &str,
    value: &str,
    label: &str,
    checked: bool,
    style: &str,
    round: bool,
) -> Markup {
    html! {
        label class="check" {
            input type="checkbox" name=(name) value=(value) checked[checked];
            span class=(if round { "sw-dot sm" } else { "sw-theme sm" }) style=(style) {}
            span class="check-l" { (label) }
        }
    }
}

/// Разбор формы: повторяющиеся значения (чекбоксы) + поля дефолтов и функций.
pub fn from_form(pairs: &[(String, String)], _prev: &ProductSettings) -> ProductSettings {
    let values = |key: &str| -> Vec<String> {
        pairs
            .iter()
            .filter(|(k, _)| k == key)
            .map(|(_, v)| v.clone())
            .filter(|v| !v.is_empty())
            .collect()
    };
    let single = |key: &str| -> Option<String> { values(key).into_iter().next() };
    let has = |key: &str| pairs.iter().any(|(k, _)| k == key);
    let collect_known = |key: &str, known: &[&str]| -> Vec<String> {
        let picked = values(key);
        known
            .iter()
            .filter(|k| picked.iter().any(|p| p == *k))
            .map(|k| k.to_string())
            .collect()
    };

    let mut raw = ProductSettings {
        appearance: crate::product::AppearanceOptions {
            mascot: collect_known("mascot", &MASCOT_THEMES),
            accessories: collect_known("accessories", &ACCESSORIES),
            accessory_colors: collect_known("accessory_colors", &ACCESSORY_COLORS),
            chat: collect_known("chat", &CHAT_THEMES),
            positions: collect_known("positions", &POSITIONS),
        },
        features: crate::product::ProductFeatures {
            voice: has("feature_voice"),
            lead_form: has("feature_lead_form"),
            site_actions: has("feature_site_actions"),
            proactive: has("feature_proactive"),
            summary: has("feature_summary"),
            catalog_site: has("feature_catalog_site"),
            catalog_feed: has("feature_catalog_feed"),
            catalog_database: has("feature_catalog_database"),
            action_navigate: has("feature_action_navigate"),
            action_scroll: has("feature_action_scroll"),
            action_highlight: has("feature_action_highlight"),
            action_form: has("feature_action_form"),
        },
        defaults: crate::product::WidgetAppearance {
            mascot: single("defaults_mascot").unwrap_or_else(|| "acid".into()),
            accessories: collect_known("defaults_accessories", &ACCESSORIES),
            accessory_color: single("defaults_accessory_color").unwrap_or_else(|| "pink".into()),
            chat: single("defaults_chat").unwrap_or_else(|| "acid".into()),
            position: single("defaults_position").unwrap_or_else(|| "right".into()),
        },
    };
    // Финальная нормализация — тот же контракт, что и в settings.ts.
    raw = normalize_product_settings(Some(&product_settings_json(&raw)));
    raw
}
