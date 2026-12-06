"""真题库：只做"题目框架 + 导入校验"，不内置任何版权题目。

支持的导入格式：
1. JSON（推荐）：单套 `{title, kind, questions:[...]}`，或多套 `{sets:[...]}`。
2. CSV / TSV：表头 `no,type,stem,options,answer,accept,pid,idx,explanation`，
   options 用 `|` 分隔，accept 用 `;` 分隔；没有表头时按这个列序解析。

设计原则：**能进多少进多少**。某一行坏了只报错不中断，剩下的照常入库，
这样用户粘一份真题进来就能开始做，不用先修完所有格式。
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import re
from typing import Any, Dict, List, Optional, Tuple

FILL_TYPES = {"fill", "blank", "填空", "gap"}
CHOICE_TYPES = {"choice", "mc", "select", "选择", "单选", "多选"}

_HEADER_ALIASES = {
    "no": {"no", "number", "num", "题号", "序号", "id"},
    "type": {"type", "kind", "题型", "类型"},
    "stem": {"stem", "question", "text", "题干", "题目"},
    "options": {"options", "choices", "选项"},
    "answer": {"answer", "key", "答案", "正确答案"},
    "accept": {"accept", "aliases", "可接受答案", "同义答案"},
    "pid": {"pid", "passage", "篇目", "篇目id"},
    "idx": {"idx", "sentence", "句子", "句号", "句序"},
    "explanation": {"explanation", "note", "解析", "备注"},
    "set": {"set", "paper", "suite", "套题", "试卷", "套题名"},
}


def _norm_type(raw: str) -> str:
    t = (raw or "").strip().lower()
    if t in FILL_TYPES:
        return "fill"
    if t in CHOICE_TYPES:
        return "choice"
    return "fill" if not t else ""


def _split_multi(raw: Any, sep: str) -> List[str]:
    if raw is None:
        return []
    if isinstance(raw, list):
        return [str(x).strip() for x in raw if str(x).strip()]
    text = str(raw).strip()
    if not text:
        return []
    return [p.strip() for p in text.split(sep) if p.strip()]


def _as_int(value: Any) -> Optional[int]:
    try:
        if value is None or str(value).strip() == "":
            return None
        return int(float(str(value).strip()))
    except Exception:
        return None


def normalize_question(raw: Dict[str, Any], fallback_no: int) -> Tuple[Optional[Dict[str, Any]], List[str]]:
    errors: List[str] = []
    qtype = _norm_type(str(raw.get("type") or ""))
    if not qtype:
        errors.append(f"第 {fallback_no} 题的题型「{raw.get('type')}」不认识（只支持 fill / choice）")
        return None, errors

    stem = str(raw.get("stem") or "").strip()
    if not stem:
        errors.append(f"第 {fallback_no} 题没有题干")
        return None, errors

    answer = _split_multi(raw.get("answer"), ";") or _split_multi(raw.get("answer"), "|")
    if not answer:
        errors.append(f"第 {fallback_no} 题没有答案")
        return None, errors

    options = _split_multi(raw.get("options"), "|")
    if qtype == "choice" and len(options) < 2:
        errors.append(f"第 {fallback_no} 题是选择题，但选项少于 2 个")
        return None, errors

    no = _as_int(raw.get("no")) or fallback_no
    q: Dict[str, Any] = {
        "no": no,
        "type": qtype,
        "stem": stem,
        "answer": answer,
        "accept": _split_multi(raw.get("accept"), ";"),
        "explanation": str(raw.get("explanation") or "").strip(),
        "pid": str(raw.get("pid") or "").strip(),
        "idx": _as_int(raw.get("idx")),
    }
    if options:
        q["options"] = options
    return q, errors


def normalize_set(raw: Dict[str, Any]) -> Tuple[Optional[Dict[str, Any]], List[str]]:
    errors: List[str] = []
    title = str(raw.get("title") or raw.get("name") or "").strip()
    if not title:
        errors.append("这一套没有标题（title）")
        return None, errors

    questions_raw = raw.get("questions")
    if not isinstance(questions_raw, list) or not questions_raw:
        errors.append(f"《{title}》没有任何题目")
        return None, errors

    questions: List[Dict[str, Any]] = []
    used_no = set()
    for i, item in enumerate(questions_raw, start=1):
        if not isinstance(item, dict):
            errors.append(f"《{title}》第 {i} 条不是对象，已跳过")
            continue
        q, errs = normalize_question(item, i)
        errors.extend(f"《{title}》{e}" for e in errs)
        if not q:
            continue
        if q["no"] in used_no:
            q["no"] = max(used_no | {i}) + 1
        used_no.add(q["no"])
        questions.append(q)

    if not questions:
        errors.append(f"《{title}》没有一条能用的题目")
        return None, errors

    questions.sort(key=lambda x: x["no"])
    digest = hashlib.sha1(f"{title}|{len(questions)}|{questions[0]['stem']}".encode("utf-8")).hexdigest()[:8]
    out = {
        "id": f"exam_{digest}",
        "title": title,
        "kind": str(raw.get("kind") or "listening").strip() or "listening",
        "note": str(raw.get("note") or "").strip(),
        "questions": questions,
    }
    return out, errors


def parse_json_text(text: str) -> Tuple[List[Dict[str, Any]], List[str]]:
    errors: List[str] = []
    try:
        data = json.loads(text)
    except Exception as exc:
        return [], [f"JSON 解析失败：{exc}"]
    sets: List[Dict[str, Any]] = []
    if isinstance(data, dict) and isinstance(data.get("sets"), list):
        for item in data["sets"]:
            if not isinstance(item, dict):
                errors.append("sets 里有一条不是对象，已跳过")
                continue
            s, errs = normalize_set(item)
            errors.extend(errs)
            if s:
                sets.append(s)
    elif isinstance(data, list):
        for item in data:
            if not isinstance(item, dict):
                continue
            s, errs = normalize_set(item)
            errors.extend(errs)
            if s:
                sets.append(s)
    elif isinstance(data, dict):
        s, errs = normalize_set(data)
        errors.extend(errs)
        if s:
            sets.append(s)
    else:
        errors.append("顶层既不是对象也不是数组")
    return sets, errors


def _detect_delimiter(text: str) -> str:
    first = text.splitlines()[0] if text.splitlines() else ""
    return "\t" if first.count("\t") > first.count(",") else ","


def _map_header(row: List[str]) -> Optional[Dict[str, int]]:
    lowered = [c.strip().lower() for c in row]
    mapping: Dict[str, int] = {}
    for key, aliases in _HEADER_ALIASES.items():
        for i, cell in enumerate(lowered):
            if cell in aliases:
                mapping[key] = i
                break
    if "stem" not in mapping or "answer" not in mapping:
        return None
    return mapping


def parse_csv_text(text: str) -> Tuple[List[Dict[str, Any]], List[str]]:
    errors: List[str] = []
    text = (text or "").strip()
    if not text:
        return [], ["内容是空的"]
    delim = _detect_delimiter(text)
    rows = list(csv.reader(io.StringIO(text), delimiter=delim))
    rows = [r for r in rows if any((c or "").strip() for c in r)]
    if not rows:
        return [], ["没有可读的行"]

    mapping = _map_header(rows[0])
    if mapping:
        body = rows[1:]
    else:
        # 没有表头：按 no,type,stem,options,answer,accept,pid,idx,explanation 的列序
        mapping = {k: i for i, k in enumerate(
            ["no", "type", "stem", "options", "answer", "accept", "pid", "idx", "explanation"]
        )}
        body = rows

    grouped: Dict[str, Dict[str, Any]] = {}
    for line_no, row in enumerate(body, start=2 if mapping and body is not rows else 1):
        def cell(key: str) -> str:
            i = mapping.get(key)
            if i is None or i >= len(row):
                return ""
            return (row[i] or "").strip()

        set_title = cell("set") or "导入的真题"
        raw = {
            "no": cell("no"),
            "type": cell("type") or "fill",
            "stem": cell("stem"),
            "options": cell("options"),
            "answer": cell("answer"),
            "accept": cell("accept"),
            "pid": cell("pid"),
            "idx": cell("idx"),
            "explanation": cell("explanation"),
        }
        q, errs = normalize_question(raw, line_no)
        errors.extend(f"第 {line_no} 行：{e}" for e in errs)
        if not q:
            continue
        grouped.setdefault(set_title, {"title": set_title, "kind": "listening", "questions": []})
        grouped[set_title]["questions"].append(q)

    sets: List[Dict[str, Any]] = []
    for item in grouped.values():
        s, errs = normalize_set(item)
        errors.extend(errs)
        if s:
            sets.append(s)
    return sets, errors


def parse_any(text: str, fmt: str = "auto") -> Dict[str, Any]:
    fmt = (fmt or "auto").lower()
    stripped = (text or "").lstrip()
    if fmt == "auto":
        fmt = "json" if stripped.startswith(("{", "[")) else "csv"
    if fmt == "json":
        sets, errors = parse_json_text(text)
    else:
        sets, errors = parse_csv_text(text)
    return {"format": fmt, "sets": sets, "errors": errors, "count": sum(len(s["questions"]) for s in sets)}


def template_payload() -> Dict[str, Any]:
    """给用户的空壳模板：照这个填就能导入。"""
    json_tpl = {
        "title": "剑桥雅思 18 Test 1 Section 1",
        "kind": "listening",
        "note": "只填题目和答案；pid/idx 可选，绑上就能一键听原句",
        "questions": [
            {
                "no": 1,
                "type": "fill",
                "stem": "The hotel is located near the ______.",
                "answer": "city centre",
                "accept": ["center"],
                "pid": "rss_xxxxxxxxxxxx",
                "idx": 3,
                "explanation": "原文：... near the city centre.",
            },
            {
                "no": 2,
                "type": "choice",
                "stem": "What time does the tour start?",
                "options": ["A. 9:00", "B. 9:30", "C. 10:00"],
                "answer": "B",
            },
        ],
    }
    csv_tpl = (
        "set,no,type,stem,options,answer,accept,pid,idx,explanation\n"
        "剑桥18 Test1 S1,1,fill,The hotel is located near the ______.,,city centre,center,rss_xxxxxxxxxxxx,3,原文在第三句\n"
        "剑桥18 Test1 S1,2,choice,What time does the tour start?,A. 9:00|B. 9:30|C. 10:00,B,,,,\n"
    )
    return {"json": json_tpl, "csv": csv_tpl, "rules": [
        "type 只支持 fill（填空）和 choice（选择）",
        "options 用 | 分隔；accept（可接受答案）用 ; 分隔",
        "pid / idx 是可选绑定：填了就能在答题时一键听原句",
        "坏行只跳过并报错，好行照常导入",
    ]}
