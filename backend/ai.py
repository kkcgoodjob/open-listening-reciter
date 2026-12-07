"""可选的 AI 增强层（本地优先，云端留口）。

设计原则：
1. 不配置模型时，全部功能照常可用——写作只有规则体检，绝不让核心流程依赖网络。
2. 配置的是「OpenAI 兼容接口」（base_url + model + api_key），用户可以用自己的 key，
   也可以指向局域网里的 Ollama / vLLM / one-api。key 只存本地 data/ai_config.json。
3. 云端付费版是后门而非现状：`mode` 预留 `cloud`，`entitlement()` 统一描述当前能力，
   接云端时只需要换 chat() 的传输层和校验 license，不用改上层调用。
"""

from __future__ import annotations

import json
import os
import re
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional

CONFIG_NAME = "ai_config.json"
ALLOWED_KEYS = ("mode", "base_url", "model", "api_key", "cloud_url", "license")
DEFAULT_TIMEOUT = 45

_config_dir: Path = Path("data")


def configure(data_dir: Path | str) -> None:
    """由 main 在确定数据目录后调用，避免循环导入。"""
    global _config_dir
    _config_dir = Path(data_dir)


def config_path() -> Path:
    return _config_dir / CONFIG_NAME


def _read() -> Dict[str, Any]:
    env_base = os.environ.get("OLR_AI_BASE_URL", "").strip()
    env_key = os.environ.get("OLR_AI_API_KEY", "").strip()
    env_model = os.environ.get("OLR_AI_MODEL", "").strip()
    data: Dict[str, Any] = {}
    try:
        p = config_path()
        if p.exists():
            data = json.loads(p.read_text(encoding="utf-8")) or {}
    except (OSError, ValueError):
        data = {}
    if env_base or env_key or env_model:
        data.update({
            "mode": "byok",
            "base_url": env_base or data.get("base_url", ""),
            "api_key": env_key or data.get("api_key", ""),
            "model": env_model or data.get("model", ""),
        })
        data["_from_env"] = True
    return data


def _clean_base(url: str) -> str:
    u = (url or "").strip().rstrip("/")
    if u.endswith("/chat/completions"):
        u = u[: -len("/chat/completions")]
    return u


def status() -> Dict[str, Any]:
    cfg = _read()
    base = _clean_base(cfg.get("base_url", ""))
    key = cfg.get("api_key", "") or ""
    model = cfg.get("model", "") or ""
    mode = cfg.get("mode") or ("byok" if base and key else "local")
    configured = bool(base and key and model)
    return {
        "mode": mode if mode in ("local", "byok", "cloud") else "local",
        "provider": "openai-compatible" if configured else "none",
        "configured": configured,
        "base_url": base,
        "model": model,
        "key_set": bool(key),
        "key_tail": ("****" + key[-4:]) if len(key) >= 4 else ("****" if key else ""),
        "from_env": bool(cfg.get("_from_env")),
        "cloud_ready": False,
    }


def save_config(payload: Dict[str, Any]) -> Dict[str, Any]:
    """只接受白名单字段；api_key 传空字符串表示「不改」，传 null 表示清空。"""
    cur = _read()
    cur.pop("_from_env", None)
    for key in ALLOWED_KEYS:
        if key not in payload:
            continue
        val = payload.get(key)
        if key == "api_key":
            if val is None:
                cur[key] = ""
            elif str(val).strip():
                cur[key] = str(val).strip()
            continue
        cur[key] = str(val or "").strip()
    if not cur.get("mode"):
        cur["mode"] = "byok" if cur.get("base_url") and cur.get("api_key") else "local"
    _config_dir.mkdir(parents=True, exist_ok=True)
    config_path().write_text(json.dumps(cur, ensure_ascii=False, indent=2), encoding="utf-8")
    return status()


def clear_config() -> Dict[str, Any]:
    try:
        config_path().unlink(missing_ok=True)
    except OSError:
        pass
    return status()


def entitlement() -> Dict[str, Any]:
    """能力清单：本地版全部功能都在，AI 增强按 BYOK，云端版留位。"""
    st = status()
    return {
        "plan": "local",
        "features": {
            "recite": True,
            "exam_bank": True,
            "star_map": True,
            "writing_rule_check": True,
            "writing_ai_review": bool(st["configured"]),
        },
        "upgrade": {
            "cloud_available": False,
            "endpoint": "/api/ai/config",
            "note": "云端版未上线；当前支持自带 key 的 OpenAI 兼容接口，配置后即可用 AI 批改。",
        },
    }


def _post_json(url: str, payload: Dict[str, Any], key: str, timeout: int = DEFAULT_TIMEOUT) -> Dict[str, Any]:
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {key}",
            "User-Agent": "open-listening-reciter/ai",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def chat(messages: List[Dict[str, str]], temperature: float = 0.2, timeout: int = DEFAULT_TIMEOUT) -> str:
    cfg = _read()
    base = _clean_base(cfg.get("base_url", ""))
    key = cfg.get("api_key", "")
    model = cfg.get("model", "")
    if not (base and key and model):
        raise RuntimeError("未配置 AI 模型：到「设置 → AI 增强」填 base_url / model / api_key")
    url = base + "/chat/completions"
    payload = {"model": model, "messages": messages, "temperature": temperature, "stream": False}
    try:
        data = _post_json(url, payload, key, timeout=timeout)
    except urllib.error.HTTPError as exc:
        detail = ""
        try:
            detail = exc.read().decode("utf-8")[:300]
        except Exception:  # noqa: BLE001
            pass
        raise RuntimeError(f"模型接口返回 {exc.code}：{detail or exc.reason}") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(f"连不上模型接口：{exc.reason}") from exc
    try:
        return data["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise RuntimeError("模型返回格式不认识，检查 base_url 是否为 OpenAI 兼容接口") from exc


def _extract_json(text: str) -> Dict[str, Any]:
    raw = (text or "").strip()
    raw = re.sub(r"^```(?:json)?|```$", "", raw, flags=re.MULTILINE).strip()
    try:
        return json.loads(raw)
    except ValueError:
        pass
    start, end = raw.find("{"), raw.rfind("}")
    if start >= 0 and end > start:
        try:
            return json.loads(raw[start : end + 1])
        except ValueError:
            pass
    raise RuntimeError("模型没有按 JSON 返回，无法解析批改结果")


REVIEW_SYSTEM = (
    "你是雅思写作考官助理。只输出 JSON，不要 markdown。字段："
    '{"band": number|null, "summary": string, "strengths": [string], '
    '"fixes": [{"quote": string, "issue": string, "suggestion": string}], '
    '"next_steps": [string]}。'
    "band 是你的估计分（0-9，允许 .5）；quote 必须是原文片段；每条建议要能直接改。"
    "不要编造原文没有的句子。"
)


def review_essay(text: str, task: str = "task2") -> Dict[str, Any]:
    st = status()
    if not st["configured"]:
        raise RuntimeError("未配置 AI 模型：先去「设置 → AI 增强」填接口")
    task_name = {"task1": "Task 1（图表/书信，≥150 词）", "task2": "Task 2（议论文，≥250 词）"}.get(task, "写作")
    user = f"任务类型：{task_name}\n\n作文原文：\n{text}\n\n请按四项评分（任务回应、连贯衔接、词汇、语法）给反馈，并给 band 估计。"
    content = chat([
        {"role": "system", "content": REVIEW_SYSTEM},
        {"role": "user", "content": user},
    ])
    data = _extract_json(content)
    band = data.get("band")
    try:
        band = round(float(band), 1) if band is not None else None
    except (TypeError, ValueError):
        band = None
    fixes = []
    for item in (data.get("fixes") or [])[:8]:
        if not isinstance(item, dict):
            continue
        fixes.append({
            "quote": str(item.get("quote", ""))[:200],
            "issue": str(item.get("issue", ""))[:200],
            "suggestion": str(item.get("suggestion", ""))[:300],
        })
    return {
        "ok": True,
        "source": "ai",
        "model": st["model"],
        "band": band,
        "band_note": "AI 估计分，不是官方成绩，仅用于自查趋势",
        "summary": str(data.get("summary", ""))[:500],
        "strengths": [str(x)[:200] for x in (data.get("strengths") or [])][:6],
        "fixes": fixes,
        "next_steps": [str(x)[:200] for x in (data.get("next_steps") or [])][:6],
    }


def cloud_review(text: str, task: str) -> Dict[str, Any]:
    """云端付费版的预留入口：上线后在这里换传输层 + license 校验。"""
    raise NotImplementedError("云端批改尚未上线，当前请用自己的 API key（BYOK）")
