# Граф знаний: как обновлять (CRM-ST96)

Граф: `graphify-out/graph.json`. Без него любой вопрос про архитектуру начинается с чтения файлов — это дороже.

## Обычный случай
```bash
cd /home/dsh/work/CRM-ST96
graphify-ds . --update --no-viz      # AST, без LLM, бесплатно
```

## Если nightly/update падает
Симптом:
```
[graphify extract] error: extraction was incomplete (an AST/semantic pass failed)
and the resulting graph is smaller than the existing graph.json. Refusing to overwrite…
```

Причина в этом проекте: полная экстракция пытается индексировать **документацию** (`docs/**/*.md`, pdf, картинки)
через семантический проход, а он требует LLM-ключа, которого в окружении нет.
Падает семантический проход → код-граф получается меньше старого (в старом есть document/concept-узлы) → отказ записывать.

**Никогда не лечить это через `--allow-partial`** (перезапишет граф куском).

Правильная процедура (сохраняет старые doc-узлы и приносит свежий код):

```bash
cd /home/dsh/work/CRM-ST96
# 1. свежий код-граф во временную папку (без LLM)
graphify-ds extract . --code-only --no-viz --out /tmp/gtest
# 2. слить: свежий код + старые non-code узлы (document/concept/image/rationale/external)
python3 - <<'PY'
import json, os, shutil
old = json.load(open('graphify-out/graph.json'))
new = json.load(open('/tmp/gtest/graphify-out/graph.json'))
keep = {'document', 'concept', 'image', 'rationale', 'external'}
merged = list(new['nodes'])
seen = {n['id'] for n in merged}
for n in old['nodes']:
    if n.get('file_type') in keep and n['id'] not in seen:
        merged.append(n); seen.add(n['id'])
links = list(new.get('links') or [])
for l in (old.get('links') or []):
    s, t = l.get('source', l.get('from')), l.get('target', l.get('to'))
    if s in seen and t in seen:
        links.append(l)
out = dict(new); out['nodes'] = merged; out['links'] = links
os.makedirs('/tmp/merged/graphify-out', exist_ok=True)
json.dump(out, open('/tmp/merged/graphify-out/graph.json', 'w'), ensure_ascii=False)
print('merged', len(merged), 'nodes', len(links), 'links')
PY
# 3. пере-кластеризовать и положить на место (со бэкапом)
cd /tmp/merged && graphify-ds cluster-only . --no-viz --no-label
cp /home/dsh/work/CRM-ST96/graphify-out/graph.json /home/dsh/work/CRM-ST96/graphify-out/graph.prev-$(date +%F).json
cp /tmp/merged/graphify-out/graph.json /home/dsh/work/CRM-ST96/graphify-out/graph.json
cp /tmp/merged/graphify-out/.graphify_labels.json /tmp/merged/graphify-out/.graphify_analysis.json /tmp/merged/graphify-out/GRAPH_REPORT.md /home/dsh/work/CRM-ST96/graphify-out/ 2>/dev/null
```

## Проверка, что граф живой и свежий
```bash
graphify-ds query "payments acquiring" --budget 800
graphify-ds explain "registerPayment()"
python3 -c "import json;g=json.load(open('graphify-out/graph.json'));print(len(g['nodes']),'nodes')"
```
На 2026-12-01: 2650 узлов, 11868 связей, 175 сообществ; в графе есть `acquiring.ts`, `handlers/pay.ts`,
`handlers/pay-callback.ts`, `registerPayment()`, `paymentStatus()`, `sealConfig()`, `PaymentPage()`.

## Память графа (что нового узнали)
```bash
graphify-ds save-result --question "…" --answer "…" --type query --nodes 'acquiring.ts' --outcome useful
graphify-ds reflect --out graphify-out/reflections/LESSONS.md
```
Файлы: `graphify-out/memory/query_*.md`, сводка — `graphify-out/reflections/LESSONS.md`.

## Что в графе не появится без LLM-ключа
Новые `.md` (в том числе `docs/payments.md`) как document-узлы: семантический проход требует провайдера
(`graphify-ds provider list` пуст, ключей в окружении нет). До его появления знание живёт в файлах:
`docs/payments.md`, `.dsh/HANDOFF.md`, `graphify-out/memory/`.
