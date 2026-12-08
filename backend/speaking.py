"""口语题卡：把用户自己的题卡文本 / JSON 解析成 Part 1 / 2 / 3。

为什么要这一步：内置话题库只有常见话题的提纲，当季新题得自己往上加。
用户手里的题卡来源很杂（txt、md、群里粘来的），所以这里做的是"宽容解析"：
能认 Part 1/2/3 标题、`#` 分类、`Describe ...` 提示卡、`-` 要点；认不出就当 Part 1 的问题。

零依赖，不联网，不碰任何内置题库。
"""

from __future__ import annotations

import json
import re
from typing import Any, Dict, List

_PART_RE = re.compile(
    r"^[\s\[\(【#]*\s*(?:part|第)?\s*([123一二三])\s*(?:部分|part)?\s*[\]\)】:：]?\s*(?:cuel?card|提示卡)?\s*$",
    re.IGNORECASE,
)
_CAT_RE = re.compile(r"^#{1,4}\s*(.+)$")
_BULLET_RE = re.compile(r"^[-•*·—]\s*(.+)$")
_SKIP_RE = re.compile(r"^(?:you should say|here is a cue card|part\s*[123]\s*[:：]?$)", re.IGNORECASE)

_CJK_NUM = {"一": 1, "二": 2, "三": 3, "1": 1, "2": 2, "3": 3}


def _slug(text: str, fallback: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", (text or "").lower()).strip("-")[:24]
    return f"imp_{s}" if s else f"imp_{fallback}"


def _clean_question(line: str) -> str:
    return re.sub(r"^\d+[.、)]\s*", "", line.strip()).strip()


def parse_text(text: str) -> Dict[str, Any]:
    part1: List[Dict[str, Any]] = []
    part2: List[Dict[str, Any]] = []
    part3: List[Dict[str, Any]] = []
    errors: List[str] = []

    cur_part = 1
    cur_cat1 = ""
    cur_cat3 = ""
    cur_card: Dict[str, Any] = {}

    def push_cat(part: int, name: str) -> Dict[str, Any]:
        rows = part1 if part == 1 else part3
        name = name.strip() or (f"导入题卡" if part == 1 else "导入追问")
        for g in rows:
            if g["cat"] == name:
                return g
        g = {"cat": name, "qs": []}
        rows.append(g)
        return g

    for raw in (text or "").splitlines():
        line = raw.strip()
        if not line:
            continue
        m_part = _PART_RE.match(line)
        if m_part:
            cur_part = _CJK_NUM.get(m_part.group(1), 1)
            continue
        if _SKIP_RE.match(line):
            continue
        if cur_part == 2:
            if line.lower().startswith(("describe ", "describe a", "描述")):
                if cur_card.get("title") and cur_card.get("bullets"):
                    part2.append(cur_card)
                cur_card = {"id": _slug(line, len(part2) + 1), "title": _clean_question(line), "bullets": []}
                continue
            b = _BULLET_RE.match(line)
            item = _clean_question(b.group(1) if b else line)
            if not item:
                continue
            if not cur_card:
                # 只有要点、没有 Describe 行：退化成一张以第一句命名的话题卡
                cur_card = {"id": _slug(item, len(part2) + 1), "title": item, "bullets": []}
                continue
            cur_card["bullets"].append(item)
            continue

        m_cat = _CAT_RE.match(line)
        if m_cat:  # `# Food` 这种分类行
            name = m_cat.group(1).strip()
            if cur_part == 1:
                cur_cat1 = name
            else:
                cur_cat3 = name
            push_cat(cur_part, name)
            continue
        q = _clean_question(line)
        if not q:
            continue
        if cur_part == 1:
            push_cat(1, cur_cat1)["qs"].append(q)
        else:
            push_cat(3, cur_cat3)["qs"].append(q)

    if cur_card.get("title"):
        if not cur_card.get("bullets"):
            cur_card["bullets"] = ["what it is", "why it matters", "and explain how you feel about it"]
            errors.append(f"「{cur_card['title'][:40]}」没有要点，补了三条通用提示")
        part2.append(cur_card)

    total = sum(len(g["qs"]) for g in part1) + len(part2) + sum(len(g["qs"]) for g in part3)
    if total == 0:
        errors.append("没识别出任何题目：检查一下是不是粘空了，或改用 JSON")
    return {
        "part1": part1,
        "part2": part2,
        "part3": part3,
        "errors": errors,
        "counts": {
            "part1": sum(len(g["qs"]) for g in part1),
            "part2": len(part2),
            "part3": sum(len(g["qs"]) for g in part3),
        },
    }


def parse_json_text(text: str) -> Dict[str, Any]:
    data = json.loads(text)
    if not isinstance(data, dict):
        raise ValueError("JSON 顶层要是一个对象，键为 part1 / part2 / part3")
    part1 = []
    for g in (data.get("part1") or []):
        if isinstance(g, dict) and g.get("qs"):
            part1.append({"cat": str(g.get("cat") or "导入题卡")[:40], "qs": [str(q).strip() for q in g["qs"] if str(q).strip()]})
    part2 = []
    for i, c in enumerate(data.get("part2") or []):
        if isinstance(c, dict) and c.get("title"):
            bullets = [str(b).strip() for b in (c.get("bullets") or []) if str(b).strip()]
            part2.append({
                "id": str(c.get("id") or _slug(str(c["title"]), i + 1))[:32],
                "title": str(c["title"]).strip(),
                "bullets": bullets or ["what it is", "why it matters", "and explain how you feel about it"],
            })
    part3 = []
    for g in (data.get("part3") or []):
        if isinstance(g, dict) and g.get("qs"):
            part3.append({"cat": str(g.get("cat") or "导入追问")[:40], "qs": [str(q).strip() for q in g["qs"] if str(q).strip()]})
    return {
        "part1": part1,
        "part2": part2,
        "part3": part3,
        "errors": [] if (part1 or part2 or part3) else ["JSON 里没有 part1 / part2 / part3 的题目"],
        "counts": {
            "part1": sum(len(g["qs"]) for g in part1),
            "part2": len(part2),
            "part3": sum(len(g["qs"]) for g in part3),
        },
    }


def parse_any(text: str, fmt: str = "auto") -> Dict[str, Any]:
    text = text or ""
    if fmt not in ("auto", "json", "text"):
        fmt = "auto"
    if fmt == "json" or (fmt == "auto" and text.lstrip().startswith("{")):
        try:
            return parse_json_text(text)
        except ValueError as exc:
            if fmt == "json":
                raise ValueError(f"JSON 读不了：{exc}") from exc
            # auto 模式下 JSON 坏了就按纯文本再试一次，别让一整张题卡白粘
            out = parse_text(text)
            out["errors"].insert(0, f"JSON 读不了（{exc}），已按纯文本解析")
            return out
    return parse_text(text)
