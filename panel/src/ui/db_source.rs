//! Экран техспециалиста: подключение каталога из базы данных сайта клиента.
//! Реквизиты БД (включая пароль) доступны только здесь и никогда не уходят в кабинет.

use maud::{html, Markup};

use crate::auth::CurrentUser;
use crate::config::Config;
use crate::db_source::{DbSource, DbSourceForm};
use crate::model::Agent;
use crate::ui::fmt_dt;

pub struct View<'a> {
    pub cfg: &'a Config,
    pub user: &'a CurrentUser,
    pub agent: &'a Agent,
    pub source: Option<&'a DbSource>,
    pub saved: bool,
    pub cleared: bool,
    pub sync_ok: Option<usize>,
    pub error: Option<&'a str>,
}

fn map_val(src: &DbSource, key: &str) -> String {
    src.mapping.get(key).and_then(|v| v.as_str()).unwrap_or("").to_string()
}

pub fn render(v: &View<'_>) -> Markup {
    let cfg = v.cfg;
    let src = v.source;
    let f = DbSourceForm {
        engine: src.map(|s| s.engine.clone()).unwrap_or_else(|| "postgres".into()),
        host: src.map(|s| s.host.clone()).unwrap_or_default(),
        port: src.map(|s| s.port.to_string()).unwrap_or_else(|| "5432".into()),
        database_name: src.map(|s| s.database_name.clone()).unwrap_or_default(),
        username: src.map(|s| s.username.clone()).unwrap_or_default(),
        sslmode: src.map(|s| s.sslmode.clone()).unwrap_or_else(|| "require".into()),
        query: src.map(|s| s.query.clone()).unwrap_or_default(),
        map_title: src.map(|s| map_val(s, "title")).unwrap_or_default(),
        map_price: src.map(|s| map_val(s, "price")).unwrap_or_default(),
        map_description: src.map(|s| map_val(s, "description")).unwrap_or_default(),
        map_url: src.map(|s| map_val(s, "url")).unwrap_or_default(),
        map_category: src.map(|s| map_val(s, "category")).unwrap_or_default(),
        map_availability: src.map(|s| map_val(s, "availability")).unwrap_or_default(),
        map_image: src.map(|s| map_val(s, "image")).unwrap_or_default(),
        map_external_id: src.map(|s| map_val(s, "external_id")).unwrap_or_default(),
        map_kind: src.map(|s| map_val(s, "kind")).unwrap_or_default(),
        ..Default::default()
    };

    let body = html! {
        div class="page-h" {
            div {
                h1 class="h1" { "Каталог из базы данных" }
                p class="sub" {
                    "Технический режим продукта «Sale AI-агент». Клиент видит только статус; "
                    "логин и пароль БД остаются в панели."
                }
            }
            div class="page-actions" {
                a class="btn" href=(cfg.url(&format!("/agents/{}", v.agent.id))) { "← К агенту" }
            }
        }

        @if v.saved { div class="alert green" role="status" { "Подключение сохранено." } }
        @if v.cleared { div class="alert green" role="status" { "Подключение удалено, записи каталога из БД очищены." } }
        @if let Some(n) = v.sync_ok { div class="alert green" role="status" { "Синхронизация выполнена: " b { (n) } " записей в каталоге." } }
        @if let Some(e) = v.error { div class="alert red" role="alert" { (e) } }

        section class="card" {
            div class="card-h" {
                h2 { "Агент «" (v.agent.name) "»" }
                span class="card-sub" { @if let Some(site) = &v.agent.site_url { (site) } @else { "сайт не указан" } }
            }
            @if let Some(s) = src {
                div class="kv" {
                    div { span class="k" { "Статус" } span class="v" { (status_label(&s.sync_status)) } }
                    div { span class="k" { "Последняя синхронизация" } span class="v" {
                        @if let Some(dt) = s.last_sync_at { (fmt_dt(dt)) } @else { "ещё не было" }
                    } }
                    @if let Some(err) = &s.sync_error { div { span class="k" { "Ошибка" } span class="v" style="color:#b42318" { (err) } } }
                }
            }
        }

        form method="post" action=(cfg.url(&format!("/agents/{}/db", v.agent.id))) {
            input type="hidden" name="csrf" value=(v.user.csrf);

            section class="card" {
                div class="card-h" {
                    h2 { "Подключение" }
                    span class="card-sub" { "read-only пользователь БД клиента" }
                }
                div class="form-grid" {
                    div class="fld" {
                        label for="engine" { "Движок БД" }
                        select id="engine" name="engine" {
                            option value="postgres" selected[f.engine == "postgres"] { "PostgreSQL" }
                            option value="mysql" selected[f.engine == "mysql"] { "MySQL / MariaDB" }
                        }
                    }
                    div class="fld" { label for="host" { "Хост" } input id="host" name="host" required value=(f.host) placeholder="db.client.by"; }
                    div class="fld" { label for="port" { "Порт" } input id="port" name="port" required value=(f.port) inputmode="numeric"; }
                    div class="fld" { label for="database_name" { "База данных" } input id="database_name" name="database_name" required value=(f.database_name); }
                    div class="fld" { label for="username" { "Пользователь" } input id="username" name="username" required value=(f.username); }
                    div class="fld" {
                        label for="password" { "Пароль" }
                        input id="password" name="password" type="password" placeholder=(if src.is_some() { "оставьте пустым, чтобы не менять" } else { "" });
                        @if src.map(|s| s.has_password).unwrap_or(false) { p class="hint" { "Пароль сохранён." } }
                    }
                    div class="fld" {
                        label for="sslmode" { "SSL" }
                        select id="sslmode" name="sslmode" {
                            option value="require" selected[f.sslmode == "require"] { "require" }
                            option value="prefer" selected[f.sslmode == "prefer"] { "prefer" }
                            option value="disable" selected[f.sslmode == "disable"] { "disable" }
                        }
                    }
                }
                div class="fld" style="margin-top:14px" {
                    label for="query" { "SQL-запрос (только SELECT/WITH, до 1000 строк)" }
                    textarea id="query" name="query" rows="8" required
                        placeholder="select p.id, p.name, p.price, p.description, p.url, c.name as category from products p left join categories c on c.id = p.category_id"
                        { (f.query) }
                    p class="hint" {
                        "PostgreSQL: обычный SELECT — панель сама обернёт его в row_to_json. "
                        "MySQL/MariaDB: SELECT JSON_OBJECT('id', p.id, 'name', p.name, …) AS row_json FROM … — "
                        "колонка row_json обязательна. Выдайте пользователю БД только чтение нужных таблиц."
                    }
                }
            }

            section class="card" {
                div class="card-h" {
                    h2 { "Сопоставление колонок" }
                    span class="card-sub" { "имена колонок из запроса; пусто — по умолчанию (name/title, price, …)" }
                }
                div class="form-grid" {
                    div class="fld" { label for="map_title" { "Название" } input id="map_title" name="map_title" value=(f.map_title) placeholder="name"; }
                    div class="fld" { label for="map_price" { "Цена" } input id="map_price" name="map_price" value=(f.map_price) placeholder="price"; }
                    div class="fld" { label for="map_description" { "Описание" } input id="map_description" name="map_description" value=(f.map_description) placeholder="description"; }
                    div class="fld" { label for="map_url" { "Ссылка" } input id="map_url" name="map_url" value=(f.map_url) placeholder="url"; }
                    div class="fld" { label for="map_category" { "Категория" } input id="map_category" name="map_category" value=(f.map_category) placeholder="category"; }
                    div class="fld" { label for="map_availability" { "Наличие" } input id="map_availability" name="map_availability" value=(f.map_availability) placeholder="availability"; }
                    div class="fld" { label for="map_image" { "Картинка" } input id="map_image" name="map_image" value=(f.map_image) placeholder="image"; }
                    div class="fld" { label for="map_external_id" { "ID товара" } input id="map_external_id" name="map_external_id" value=(f.map_external_id) placeholder="id"; }
                    div class="fld" { label for="map_kind" { "Тип (product/service)" } input id="map_kind" name="map_kind" value=(f.map_kind) placeholder="kind"; }
                }
            }

            div class="savebar" {
                button class="btn" type="submit" name="op" value="save" { "Сохранить" }
                button class="btn primary" type="submit" name="op" value="sync" { "Сохранить и синхронизировать" }
                @if src.is_some() {
                    button class="btn danger" type="submit" name="op" value="clear"
                        onclick="return confirm('Удалить подключение и записи каталога из БД?')" { "Удалить подключение" }
                }
                span class="hint" { "Клиент увидит в кабинете «подключено техспециалистом» и число записей." }
            }
        }
    };
    crate::ui::layout::page(cfg, v.user, "Каталог из БД", "dash", body)
}

fn status_label(s: &str) -> &'static str {
    match s {
        "ok" => "успешно",
        "error" => "ошибка",
        "running" => "выполняется",
        _ => "не синхронизировано",
    }
}
