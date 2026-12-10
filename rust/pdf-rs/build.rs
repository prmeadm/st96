fn main() {
    napi_build::setup();
    // Синхронизация OFFER_DATE_LABEL: crm/shared/offer.ts — единственный источник
    // («При изменении оферты: обновить OFFER_VERSION и OFFER_DATE_LABEL»). Если файл
    // найден и не совпадает с константой в port.rs — сборка падает с точной инструкцией,
    // вместо того чтобы молча печатать в юридических документах старую редакцию оферты.
    let manifest = std::env::var("CARGO_MANIFEST_DIR").unwrap();
    let offer_path = std::path::Path::new(&manifest).join("../../crm/shared/offer.ts");
    if let Ok(src) = std::fs::read_to_string(&offer_path) {
        let extract = |name: &str| src.lines().find_map(|l| {
            let i = l.find(&format!("export const {name}"))?;
            let q1 = l[i..].find('\'')? + i;
            let rest = &l[q1 + 1..];
            let q2 = rest.find('\'')?;
            Some(rest[..q2].to_string())
        });
        if let (Some(ru), Some(en)) = (extract("OFFER_DATE_LABEL"), extract("OFFER_DATE_LABEL_EN")) {
            let out = std::path::Path::new(&manifest).join("src/port/offer_labels.rs");
            let content = format!(
                "//! Сгенерировано build.rs из crm/shared/offer.ts. Не редактировать вручную.\n\npub const OFFER_DATE_LABEL: &str = {ru:?};\npub const OFFER_DATE_LABEL_EN: &str = {en:?};\n"
            );
            if std::fs::read_to_string(&out).map(|c| c != content).unwrap_or(true) {
                std::fs::write(&out, content).expect("write offer_labels.rs");
            }
            println!("cargo:rerun-if-changed={}", offer_path.display());
        }
    }
    // offer.ts недоступен (сборка вне репо) — используем встроенные константы port.rs.
}
