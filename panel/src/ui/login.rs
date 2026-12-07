//! Страница входа (Supabase email + пароль).

use maud::{html, Markup, DOCTYPE};

use crate::config::Config;

pub fn render(cfg: &Config, email: &str, error: Option<&str>, next: Option<&str>) -> Markup {
    html! {
        (DOCTYPE)
        html lang="ru" {
            head {
                meta charset="utf-8";
                meta name="viewport" content="width=device-width, initial-scale=1";
                meta name="robots" content="noindex, nofollow";
                title { "Вход · ST96" }
                link rel="icon" href="data:,";
                link rel="stylesheet" href=(cfg.url("/style.css"));
            }
            body class="login-body" {
                main class="login-wrap" {
                    div class="login-card card" {
                        div class="login-brand" {
                            span class="logo" { "ST" b { "96" } }
                            span class="login-brand-t" { "Панель продукта" }
                        }
                        h1 { "Вход" }
                        p class="hint" { "Внутренняя панель Sale AI-агента. Доступ только для администраторов ST96." }
                        @if let Some(err) = error {
                            div class="alert red" role="alert" { (err) }
                        }
                        form method="post" action=(cfg.url("/login")) class="login-form" {
                            @if let Some(n) = next {
                                input type="hidden" name="next" value=(n);
                            }
                            div class="fld" {
                                label for="email" { "Email" }
                                input id="email" name="email" type="email" value=(email)
                                    autocomplete="username" required autofocus
                                    spellcheck="false" autocapitalize="off";
                            }
                            div class="fld" {
                                label for="password" { "Пароль" }
                                input id="password" name="password" type="password"
                                    autocomplete="current-password" required;
                            }
                            button class="btn primary wide" type="submit" { "Войти" }
                        }
                        @if cfg.dev_open {
                            div class="devnote" {
                                "Режим " code { "PANEL_DEV_OPEN=1" } ": вход отключён. "
                                a href=(cfg.url("/")) { "Открыть панель" }
                            }
                        }
                        div class="login-foot" {
                            span { "ST96" }
                            span { "Sale AI-агент · внутренняя панель" }
                        }
                    }
                }
            }
        }
    }
}
