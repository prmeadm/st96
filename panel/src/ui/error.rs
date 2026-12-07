//! Простые страницы ошибок в общем каркасе.

use maud::Markup;

use crate::auth::CurrentUser;
use crate::config::Config;

pub fn page(cfg: &Config, user: &CurrentUser, title: &str, message: &str) -> Markup {
    crate::ui::layout::error_page(cfg, user, title, message)
}

pub fn not_found(cfg: &Config, user: &CurrentUser) -> Markup {
    page(
        cfg,
        user,
        "Агент не найден",
        "Возможно, ссылка устарела или агент был удалён. Вернитесь к списку агентов.",
    )
}
