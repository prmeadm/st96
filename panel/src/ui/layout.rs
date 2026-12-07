//! Общий каркас страниц (светлая админка ST96) и страница ошибки.

use maud::{html, Markup, DOCTYPE};

use crate::auth::CurrentUser;
use crate::config::Config;

pub fn page(cfg: &Config, user: &CurrentUser, title: &str, active: &str, body: Markup) -> Markup {
    let nav_class = |key: &str| if active == key { "on" } else { "" };
    html! {
        (DOCTYPE)
        html lang="ru" {
            head {
                meta charset="utf-8";
                meta name="viewport" content="width=device-width, initial-scale=1";
                meta name="robots" content="noindex, nofollow";
                title { (title) " · ST96" }
                link rel="icon" href="data:,";
                link rel="stylesheet" href=(cfg.url("/style.css"));
            }
            body {
                a class="skip" href="#main" { "К содержимому" }
                header class="topbar" {
                    div class="topbar-in" {
                        a class="brand" href=(cfg.url("/")) {
                            span class="logo" { "ST" b { "96" } }
                            span class="brand-t" { "Панель продукта" }
                        }
                        nav class="nav" aria-label="Разделы" {
                            a class=(nav_class("dash")) href=(cfg.url("/")) { "Агенты" }
                            a class=(nav_class("settings")) href=(cfg.url("/settings")) { "Настройки" }
                        }
                        div class="sp" {}
                        span class="who" title=(format!("{} · {}", user.email, user.role)) { (user.email) }
                        form method="post" action=(cfg.url("/logout")) {
                            input type="hidden" name="csrf" value=(user.csrf);
                            button class="btn ghost sm" type="submit" { "Выйти" }
                        }
                    }
                }
                @if cfg.dev_open {
                    div class="devbar" role="status" {
                        strong { "PANEL_DEV_OPEN=1" }
                        " — вход отключён, сервис слушает loopback. Только для локальной проверки."
                    }
                }
                main id="main" class="wrap" { (body) }
                footer class="foot" {
                    span { "ST96 · внутренняя панель Sale AI-агента" }
                    span { "v" (env!("CARGO_PKG_VERSION")) }
                }
            }
        }
    }
}

pub fn error_page(cfg: &Config, user: &CurrentUser, title: &str, message: &str) -> Markup {
    let body = html! {
        div class="empty-state" {
            h1 { (title) }
            p { (message) }
            div class="row" {
                a class="btn primary" href=(cfg.url("/")) { "На главную" }
            }
        }
    };
    page(cfg, user, title, "", body)
}
