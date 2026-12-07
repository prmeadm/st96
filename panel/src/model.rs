//! Модель чтения панели: агент + клиент + проект + период + расход.

use chrono::{DateTime, Utc};
use serde_json::Value;

#[derive(Clone, Debug, Default)]
pub struct UsageAgg {
    pub messages: i64,
    pub credits: i64,
    pub tokens: i64,
    pub leads: i64,
    pub cost: f64,
}

#[derive(Clone, Debug, Default)]
pub struct ModelAgg {
    pub model: String,
    pub messages: i64,
    pub tokens: i64,
}

#[derive(Clone, Debug)]
pub struct Agent {
    pub id: String,
    pub name: String,
    pub status: String,
    pub site_url: Option<String>,
    pub public_key: String,
    pub config: Value,
    pub delivery: Value,
    pub created_at: DateTime<Utc>,
    pub last_seen_at: Option<DateTime<Utc>>,

    pub client_name: Option<String>,
    pub email: Option<String>,
    pub tg_username: Option<String>,

    pub project_title: Option<String>,
    pub domain: Option<String>,

    /// Активный период пакета агента (`packages.kind = 'agent'`).
    pub period_start: Option<DateTime<Utc>>,
    pub period_end: Option<DateTime<Utc>>,
    pub credits_limit: i64,
    pub credits_used: i64,
    /// Конец последнего периода (даже истёкшего) — для «оплачен до».
    pub latest_period_end: Option<DateTime<Utc>>,
    pub topup_left: i64,

    pub usage: UsageAgg,
    pub models: Vec<ModelAgg>,
    pub last_activity: Option<DateTime<Utc>>,
    pub leads_total: i64,
}

/// Состояние продления для подсветки.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Renewal {
    NoPeriod,
    Expired,
    Days(i64),
}

impl Renewal {
    pub fn days(self) -> Option<i64> {
        match self {
            Renewal::Days(d) => Some(d),
            _ => None,
        }
    }
    /// CSS-класс: ≤3 красный, ≤7 оранжевый, истёк/нет периода — серый.
    pub fn class(self) -> &'static str {
        match self {
            Renewal::Days(d) if d <= 3 => "crit",
            Renewal::Days(d) if d <= 7 => "warn",
            Renewal::Days(_) => "ok",
            Renewal::Expired => "grey",
            Renewal::NoPeriod => "grey",
        }
    }
}

impl Agent {
    pub fn period_left(&self) -> i64 {
        (self.credits_limit - self.credits_used).max(0)
    }

    pub fn total_left(&self) -> i64 {
        self.period_left() + self.topup_left.max(0)
    }

    /// «Оплачен до»: активный период, иначе конец последнего периода.
    pub fn paid_until(&self) -> Option<DateTime<Utc>> {
        self.period_end.or(self.latest_period_end)
    }

    pub fn renewal(&self) -> Renewal {
        match self.paid_until() {
            None => Renewal::NoPeriod,
            Some(end) => {
                let now = Utc::now();
                if end <= now {
                    Renewal::Expired
                } else {
                    let secs = (end - now).num_seconds().max(0);
                    Renewal::Days((secs + 86_399) / 86_400)
                }
            }
        }
    }

    pub fn site_href(&self) -> Option<String> {
        let raw = self
            .site_url
            .as_deref()
            .or(self.domain.as_deref())
            .map(str::trim)
            .filter(|s| !s.is_empty())?;
        if raw.starts_with("http://") || raw.starts_with("https://") {
            Some(raw.to_string())
        } else {
            Some(format!("https://{raw}"))
        }
    }

    pub fn site_display(&self) -> Option<String> {
        self.site_href().map(|u| {
            u.trim_start_matches("https://")
                .trim_start_matches("http://")
                .trim_end_matches('/')
                .to_string()
        })
    }

    pub fn install_ok(&self) -> bool {
        self.last_seen_at.is_some()
    }
}

#[cfg(test)]
mod tests {
    use super::Renewal;

    #[test]
    fn renewal_colours_follow_contract() {
        assert_eq!(Renewal::Days(7).class(), "warn");
        assert_eq!(Renewal::Days(4).class(), "warn");
        assert_eq!(Renewal::Days(3).class(), "crit");
        assert_eq!(Renewal::Days(0).class(), "crit");
        assert_eq!(Renewal::Days(8).class(), "ok");
        assert_eq!(Renewal::Expired.class(), "grey");
        assert_eq!(Renewal::NoPeriod.class(), "grey");
    }
}
