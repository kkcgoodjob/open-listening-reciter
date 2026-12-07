# AI 增强：本地优先，云端留口

## 三层能力

| 层 | 触发条件 | 现在的行为 |
| --- | --- | --- |
| L0 纯本地规则 | 默认，什么都不配 | 写作体检：字数/段落/句长/TTR/连接词/机械错误，全部离线 |
| L1 BYOK | 设置里填 base_url + model + api_key | 同一个按钮多一个「AI 批改」：band 估计、原文引用级建议、下一步 |
| L2 云端 | 预留，未上线 | `backend/ai.py::cloud_review` 抛 501；`/api/entitlement` 里 `cloud_available=false` |

核心原则：**L0 永远可用，L1 失败不影响 L0**。AI 调用失败只会在写作面板里显示一行错误，规则体检结果不动。

## 配置与隐私

- 配置写在 `<data_dir>/ai_config.json`，只存 `mode/base_url/model/api_key/cloud_url/license`。
- 环境变量优先：`OLR_AI_BASE_URL`、`OLR_AI_API_KEY`、`OLR_AI_MODEL`（适合 CI 或不想落盘的人）。
- `GET /api/ai/status` 只回 `key_tail`（`****abcd`），任何接口都不回传完整 key。
- 换数据目录后 `ai.configure(DATA_DIR)` 会跟着换，不会读旧目录的 key。

## 接口

- `GET  /api/ai/status` → `{mode, provider, configured, base_url, model, key_set, key_tail, from_env, cloud_ready}`
- `POST /api/ai/config` → 白名单字段；`api_key: ""` 表示不改，`null` 表示清空；返回同 status
- `POST /api/ai/config/clear` → 删配置文件
- `POST /api/ai/test` → 真发一次 `pong`，返回 `{reply, ms}`
- `POST /api/writing/review` `{text, task}` → `{band, band_note, summary, strengths[], fixes[{quote,issue,suggestion}], next_steps[]}`
- `GET  /api/entitlement` → `{plan, features{...}, upgrade{cloud_available, endpoint, note}}`

## 接云端时改哪里

1. `backend/ai.py::chat()`：把 `urllib` 直连换成云端网关，带上 license / 设备指纹。
2. `cloud_review()`：实现后让 `review_essay()` 在 `mode=cloud` 时走它，而不是 BYOK。
3. `entitlement()`：`plan` 从 `local` 改为 `pro/cloud`，`features` 按套餐返回；前端已按 `features` 决定按钮可用性，不用改 UI。
4. 计费与配额放在网关侧，本地只做「能不能用 + 剩余额度」的展示。

## 验收

```bash
# 无配置：AI 批改应返回 503，规则体检正常
curl -s localhost:8000/api/ai/status
curl -s -X POST localhost:8000/api/writing/review -H 'Content-Type: application/json' -d '{"text":"..."}'

# 有配置：先 test 再 review
curl -s -X POST localhost:8000/api/ai/test

python3 -m pytest tests/test_ai.py -q
node --test tests/ui.test.js
```
