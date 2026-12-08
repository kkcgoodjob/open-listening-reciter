"""自造文章（composer）：拿错词本 / 生词本里的词当关键词，拼一篇能直接拿去练的短文。

设计原则：
1. 两条路。模板模式不联网、零配置，句式固定，只保证「这些词真的被用上了」；
   AI 模式走用户自己在「设置 → AI 增强」配的 OpenAI 兼容接口，写得像人话。
2. 等级不是许愿。生成后一律用同一套规则重新量（句长 / 词频 / 生僻占比），
   给「目标等级 vs 实测等级」，对不上就直说差在哪，不替它圆场。
3. 关键词只认词形变化范围内的命中（analyse → analysed），不认同义替换，
   否则「写进去了」就是自欺。

词频表来自 backend/data/freq_en.json（FrequencyWords / OpenSubtitles 2018，MIT），
以 "the" = zipf 6.75 标定，和 main.py 里 `_freq_band` 的 5.5 / 4.3 / 3.3 阈值同尺。
不在表里的词按「生僻」算（表只收前 2.5 万词，这是刻意的保守估计）。
"""

from __future__ import annotations

import json
import math
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

FREQ_PATH = Path(__file__).resolve().parent / "data" / "freq_en.json"

LEVELS = ("A2", "B1", "B2", "C1")
STYLES = ("story", "essay", "dialogue")
MAX_SENT_WORDS = {"A2": 10, "B1": 14, "B2": 18, "C1": 22}
LEVEL_HINT = {
    "A2": "只用最常见词，句子短，一件事说清楚",
    "B1": "日常表达，允许少量从句，读者能猜出词义",
    "B2": "抽象一点的话题，有连接词和让步",
    "C1": "接近外刊短文，允许长句与低频词",
}

_FREQ: Optional[Dict[str, float]] = None


def _freq_table() -> Dict[str, float]:
    global _FREQ
    if _FREQ is None:
        try:
            _FREQ = json.loads(FREQ_PATH.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            _FREQ = {}
    return _FREQ


def zipf(word: str) -> Optional[float]:
    """词频；复数 / 过去式 / ing 回落原形，和 main.py 的 _zipf 同口径。"""
    table = _freq_table()
    w = (word or "").strip().lower()
    if not w:
        return None
    if w in table:
        return table[w]
    for suffix, repl in (("ies", "y"), ("es", ""), ("s", ""), ("ed", ""), ("ing", ""), ("ly", ""), ("er", ""), ("est", "")):
        if w.endswith(suffix) and len(w) - len(suffix) >= 3:
            cand = w[: -len(suffix)] + repl
            if cand in table:
                return table[cand]
            if suffix in ("ed", "ing") and (cand + "e") in table:
                return table[cand + "e"]
    return None


def band(word_or_zipf: Any) -> str:
    z = word_or_zipf if isinstance(word_or_zipf, (int, float)) else zipf(str(word_or_zipf))
    if z is None:
        return "生僻"
    if z >= 5.5:
        return "高频"
    if z >= 4.3:
        return "中频"
    if z >= 3.3:
        return "低频"
    return "生僻"


def options(ai_ready: bool = False) -> Dict[str, Any]:
    return {
        "levels": [{"id": k, "hint": LEVEL_HINT[k]} for k in LEVELS],
        "styles": [
            {"id": "story", "name": "小故事", "hint": "有起承转合，适合复述"},
            {"id": "essay", "name": "短文", "hint": "说理，适合精读和语法点"},
            {"id": "dialogue", "name": "对话", "hint": "一问一答，适合跟读"},
        ],
        "engines": {
            "ai": ai_ready,
            "template": True,
            "note": "没配 AI 时用拼句模板：句式固定，只保证关键词都用上，不当范文。" if not ai_ready
            else "已配 AI：优先让模型写，写崩了自动退回模板。",
        },
        "limits": {"keywords_max": 12, "sentences_min": 4, "sentences_max": 14},
    }


# ---------------------------------------------------------------------------
# 判定：把一段文字量成「它现在这个难度」
# ---------------------------------------------------------------------------

_WORD_RE = re.compile(r"[A-Za-z][A-Za-z'-]*")
_SENT_RE = re.compile(r"(?<=[.!?])\s+")
_STOP = {
    "the", "a", "an", "and", "or", "but", "if", "of", "to", "in", "on", "at", "for",
    "with", "as", "is", "are", "was", "were", "be", "been", "it", "this", "that",
    "i", "you", "he", "she", "we", "they", "my", "your", "his", "her", "their",
    "do", "does", "did", "not", "so", "than", "then", "there", "here", "when",
}


def _words(text: str) -> List[str]:
    return [w.lower() for w in _WORD_RE.findall(text or "")]


def _sentences(text: str) -> List[str]:
    parts = [s.strip() for s in _SENT_RE.split((text or "").strip()) if s.strip()]
    return parts or ([text.strip()] if (text or "").strip() else [])


def _matches(token: str, keyword: str) -> bool:
    """只认词形变化：analyse → analysed / analysing；不认同义替换。"""
    kw = (keyword or "").strip().lower()
    if not kw or not token:
        return False
    if token == kw:
        return True
    if len(kw) < 5:
        return False
    stem = kw[:-1] if kw.endswith(("e", "y")) else kw
    if token.startswith(stem) and len(token) - len(stem) <= 3:
        return True
    return False


def grade(text: str, keywords: Optional[List[str]] = None, target: str = "B1") -> Dict[str, Any]:
    """返回实测等级 + 四个可核对的指标 + 落差建议。"""
    keywords = [k for k in (keywords or []) if (k or "").strip()]
    kws = [k.strip().lower() for k in keywords]
    clean = re.sub(r"^[AB]:", "", (text or ""), flags=re.MULTILINE)  # 对话里的说话人标签不算词
    sents = _sentences(clean)
    tokens = _words(clean)
    total = len(tokens) or 1
    kw_hits = {k: 0 for k in kws}
    base_tokens: List[str] = []
    for tk in tokens:
        hit = None
        for k in kws:
            if _matches(tk, k):
                hit = k
                break
        if hit:
            kw_hits[hit] += 1
        elif tk not in _STOP:
            base_tokens.append(tk)

    rare = 0
    known_z: List[float] = []
    for tk in base_tokens:
        z = zipf(tk)
        if z is None or z < 3.6:
            rare += 1
        if z is not None:
            known_z.append(z)
    base_total = len(base_tokens) or 1
    rare_share = rare / base_total
    avg_zipf = (sum(known_z) / len(known_z)) if known_z else 0.0
    avg_sent = total / (len(sents) or 1)
    longest = max([len(_words(s)) for s in sents] or [0])

    if avg_sent <= 11:
        syntax_band = "A2"
    elif avg_sent <= 15:
        syntax_band = "B1"
    elif avg_sent <= 20:
        syntax_band = "B2"
    else:
        syntax_band = "C1"

    if rare_share <= 0.06:
        lexis_band = "A2"
    elif rare_share <= 0.14:
        lexis_band = "B1"
    elif rare_share <= 0.30:
        lexis_band = "B2"
    else:
        lexis_band = "C1"

    # 两个维度分开判，综合取低的那个：读者能被长句绊住，也会被生词绊住，取低更接近真实阅读难度
    measured = LEVELS[min(LEVELS.index(syntax_band), LEVELS.index(lexis_band))]

    target = target if target in LEVELS else "B1"
    advice: List[str] = []
    if LEVELS.index(measured) > LEVELS.index(target):
        if LEVELS.index(syntax_band) > LEVELS.index(target):
            advice.append(f"句式维度 {syntax_band}：平均每句 {avg_sent:.1f} 词，{target} 的上限是 {MAX_SENT_WORDS[target]} 词，拆句或加断点")
        if LEVELS.index(lexis_band) > LEVELS.index(target):
            advice.append(f"词汇维度 {lexis_band}：背景词里生僻词占 {rare_share:.0%}，把一部分换成常见表达就能降下来")
    elif LEVELS.index(measured) < LEVELS.index(target):
        if LEVELS.index(syntax_band) < LEVELS.index(target):
            advice.append(f"句式维度 {syntax_band} 低于 {target}：平均每句 {avg_sent:.1f} 词，加从属句或连接词才上得去")
        if LEVELS.index(lexis_band) > LEVELS.index(target):
            advice.append(f"词汇维度已经 {lexis_band}，别再堆生词了，问题在句式")
        elif LEVELS.index(syntax_band) == LEVELS.index(lexis_band):
            advice.append(f"整体偏简单（{measured}）：加从句、加抽象名词")
    if LEVELS.index(syntax_band) != LEVELS.index(lexis_band):
        advice.append(f"两个维度不齐：句式 {syntax_band} / 词汇 {lexis_band}，综合按更低的 {measured} 算")

    missing = [k for k in keywords if kw_hits.get(k.strip().lower(), 0) == 0]
    # 只出现一次的词，第二天基本想不起来：SRS-Stories（arXiv 2512.18362）要求每个新词出现 2–3 次
    weak = [k for k in keywords if 0 < kw_hits.get(k.strip().lower(), 0) < 2]
    occurrences = {k: kw_hits.get(k.strip().lower(), 0) for k in keywords}
    solid = len([k for k in keywords if occurrences.get(k, 0) >= 2])
    if weak:
        advice.append(f"只出现 1 次的词：{'、'.join(weak)}——同篇里再提一次，比新加一个词有用")
    return {
        "band": measured,
        "syntax_band": syntax_band,
        "lexis_band": lexis_band,
        "target": target,
        "match": measured == target,
        "metrics": {
            "words": total,
            "sentences": len(sents),
            "avg_sentence_words": round(avg_sent, 1),
            "longest_sentence_words": longest,
            "rare_share": round(rare_share, 3),
            "avg_zipf": round(avg_zipf, 2),
            "keyword_coverage": f"{len(keywords) - len(missing)}/{len(keywords)}" if keywords else "0/0",
            "repeat_ok": f"{solid}/{len(keywords)}" if keywords else "0/0",
        },
        "keyword_bands": {k: band(k) for k in keywords},
        "occurrences": occurrences,
        "missing": missing,
        "weak": weak,
        "advice": advice,
    }


# ---------------------------------------------------------------------------
# 模板模式：不联网也能拼出一篇「词都用上了」的稿子
# ---------------------------------------------------------------------------

_FRAMES = {
    "story": {
        "noun": [
            "The word {k} came up again at the kitchen table.",
            "Nobody could explain {k} without using three harder words.",
            "She wrote {k} on a sticky note and put it on the screen.",
            "That {k} mattered more than the plan we started with.",
        ],
        "verb": [
            "We had to {k} everything before Friday.",
            "He might {k} if the rain ever stopped.",
            "You can {k} later, but not tonight.",
            "They decided to {k} first and argue afterwards.",
        ],
        "adj": [
            "The hallway felt {k} after the meeting.",
            "It was a {k} answer, short but honest.",
            "Everything looked {k} from the back of the bus.",
            "Her voice sounded {k} on the phone.",
        ],
        "mention": [
            "I first met {k} on a page I did not understand.",
            "The word {k} came up three times that morning.",
            "Nobody explained what {k} meant, so I looked it up.",
            "The note said {k}, underlined twice.",
        ],
        "fill": [
            "It started on a wet Tuesday, the kind nobody remembers.",
            "For a week, nothing happened that seemed worth writing down.",
            "Then the small thing turned into the whole week.",
            "By Friday, the office felt quieter than usual.",
        ],
        "close": ["By the end of the week, the word felt familiar."],
    },
    "essay": {
        "noun": [
            "In practice, {k} decides how the rest of the plan works.",
            "{k} is easy to name and much harder to measure.",
            "Most teams treat {k} as paperwork until something breaks.",
            "The cost of {k} shows up months later, not on the invoice.",
        ],
        "verb": [
            "People often {k} first and ask questions later.",
            "A better habit is to {k} once, then check the result.",
            "If we {k} too early, the outcome looks fine but stays wrong.",
            "Few teams {k} on purpose, and that is the problem.",
        ],
        "adj": [
            "The result is {k} rather than simply wrong.",
            "A {k} choice now saves a week later.",
            "The evidence looks {k}, but it is enough to start.",
            "The room stayed {k} long after the decision was made.",
        ],
        "mention": [
            "Take the word {k} as a starting point.",
            "Most readers skip {k} and hope the sentence still works.",
            "The idea behind {k} is simpler than the word itself.",
            "People use {k} in meetings without agreeing on it.",
        ],
        "fill": [
            "This sounds abstract until you watch it happen.",
            "The pattern repeats in almost every small team.",
            "One example is enough to see the shape of it.",
            "The fix is rarely dramatic.",
        ],
        "close": ["None of this is new, but it is easy to forget."],
    },
    "dialogue": {
        "noun": [
            "A: Did you catch what {k} meant in that paragraph?",
            "B: I can use {k}, but I cannot define it.",
            "A: Is {k} the reason the numbers moved?",
            "B: Partly. {k} explains the rest.",
        ],
        "verb": [
            "A: Do we really have to {k} today?",
            "B: We do, or the file stays open all week.",
            "A: If we {k} now, what breaks?",
            "B: Nothing today. Everything next month.",
        ],
        "adj": [
            "A: Was the room really that {k}?",
            "B: It was, and nobody said a word.",
            "A: Does it always feel this {k} at first?",
            "B: Only until you stop translating in your head.",
        ],
        "mention": [
            "A: What does {k} mean here?",
            "B: Honestly, I only know how it sounds.",
            "A: Then use {k} in a sentence.",
            "B: Give me a minute. It is still new.",
        ],
        "fill": [
            "A: Can we start with the easy part?",
            "B: The easy part is the part we keep skipping.",
            "A: Fine. One sentence at a time.",
            "B: That is how it usually goes.",
        ],
        "close": ["A: Same time tomorrow?", "B: Same time."],
    },
}

_VERB_SUFFIX = ("ise", "ize", "yse", "yze", "ate", "ify", "fy", "en")
_ADJ_SUFFIX = ("ous", "ive", "able", "ible", "al", "ic", "ful", "less", "ish", "ary", "ent", "ant")
_NOUN_SUFFIX = ("tion", "sion", "ment", "ness", "ity", "ance", "ence", "ship", "ism", "age", "ure", "dom", "hood")


def pos_guess(word: str) -> str:
    """够用的词性猜测：只在高置信后缀上押注，猜不出就归到 mention（把词本身当话题说）。

    mention 类是刻意留的：英语里大量动词（delay / postpone / borrow）没有可辨后缀，
    硬套名词句式会写出「Nobody could explain postpone」这种病句，不如老老实实说这个词。
    """
    w = (word or "").strip().lower()
    if len(w) < 3:
        return "mention"
    if w.endswith(_NOUN_SUFFIX):
        return "noun"
    if w.endswith(_ADJ_SUFFIX):
        return "adj"
    if w.endswith(_VERB_SUFFIX) or (w.endswith("ing") and len(w) > 5):
        return "verb"
    return "mention"


_TITLES = [
    "A Short Piece About {k}",
    "{k}, and Everything After",
    "The Week We Learned {k}",
    "Notes on {k}",
]

_EXTRA = [
    "Nobody said it out loud, but everyone noticed.",
    "The details are small, and they add up.",
    "It took longer than anyone expected.",
    "By then, the question had changed shape.",
]


def compose_template(keywords: List[str], style: str, sentences: int) -> Dict[str, Any]:
    """拼句模板：每个词固定出现 2 次（不同句式），句数不够时自动加长，不为凑句数删词。"""
    style = style if style in STYLES else "story"
    frames = _FRAMES[style]
    kws = [k.strip() for k in keywords if k.strip()]
    reps = 2
    wanted = max(len(kws) * reps + 2, min(max(int(sentences or 8), 4), 14))
    wanted = min(wanted, 26)

    lines: List[str] = [frames["fill"][0]]
    counters = {"noun": 0, "verb": 0, "adj": 0, "mention": 0}
    for kw in kws:
        pos = pos_guess(kw)
        pool = frames[pos]
        for _ in range(reps):
            # 同一个词换一条句式再出现一次：连着重复同一句会被当成凑字数
            frame = pool[counters[pos] % len(pool)]
            counters[pos] += 1
            lines.append(frame.format(k=kw))

    # 垫场句只从没用过的里面挑，用完了就上是非中性的过渡句，绝不重复同一句
    fill_i = 1
    used_fill = {0}
    while len(lines) < wanted - 1:
        idx = fill_i % len(frames["fill"])
        if idx not in used_fill:
            used_fill.add(idx)
            lines.append(frames["fill"][idx])
        elif len(used_fill) >= len(frames["fill"]):
            lines.append(_EXTRA[(len(lines) - len(kws)) % len(_EXTRA)])
        fill_i += 1

    lines.append(frames["close"][0])  # 收尾句固定在最后一句
    lines = lines[:wanted] if len(lines) > wanted else lines
    while len(lines) < wanted:
        lines.insert(len(lines) - 1, _EXTRA[len(lines) % len(_EXTRA)])

    if style == "dialogue":
        # 对话体：没带说话人的句子自动补 A: / B:，再保证整段是交替的
        for i, line in enumerate(lines):
            if line[:2] not in ("A:", "B:"):
                lines[i] = ("A:" if i % 2 == 0 else "B:") + " " + line
        for i in range(1, len(lines)):
            prev = lines[i - 1][:2]
            cur = lines[i][:2]
            if cur in ("A:", "B:") and cur == prev:
                lines[i] = ("B:" if cur == "A:" else "A:") + lines[i][2:]

    first = kws[0] if kws else "Small Words"
    idx = sum(len(k) for k in kws) % len(_TITLES)  # 不用 hash()：跨进程不稳定，同一组词要出同一个标题
    title = _TITLES[idx].format(k=first.title())
    return {"title": title, "lines": [{"en": s, "cn": ""} for s in lines]}


# ---------------------------------------------------------------------------
# AI 模式
# ---------------------------------------------------------------------------

_SYSTEM = (
    "你是英语分级读物编辑。只输出 JSON，不要 markdown："
    '{"title": string, "lines": [{"en": string, "cn": string}]}。'
    "硬约束：1) 每个给定关键词必须在正文里至少出现 2 次，允许时态/单复数变化，不许换成同义词；"
    "2) 同一句里只放一个关键词，别把两个生词塞一句；3) 每句不超过给定词数上限；"
    "4) en 字段只写英文，cn 字段写自然中文翻译；5) 句子之间要有逻辑衔接，不要一句一个话题；"
    "6) 不要解释，不要加标题之外的空话。"
)

_EXAMPLE_SYSTEM = (
    "你是英语例句作者。只输出 JSON，不要 markdown："
    '{"examples": [{"word": string, "en": string, "cn": string}]}。'
    "每个词写一句短例句：场景具体、能看出这个词怎么用，en 只写英文，cn 写中文翻译。"
)


def _examples(kws: List[str], level: str, ai_layer: Any) -> Dict[str, Dict[str, str]]:
    """先给每个词造一句例句，再拿例句当上下文成文。

    这一步是 SRS-Stories 里效果最好的那套（先例句后成文），
    直接让模型「用这些词写故事」容易写出词性错误——词放在句子里就骗不了人了。
    """
    user = f"词表：{', '.join(kws)}\n目标等级：{level}（{LEVEL_HINT.get(level, '')}）"
    content = ai_layer.chat(
        [{"role": "system", "content": _EXAMPLE_SYSTEM}, {"role": "user", "content": user}],
        temperature=0.5,
        timeout=40,
    )
    data = _extract_json(content)
    out: Dict[str, Dict[str, str]] = {}
    for item in (data.get("examples") or []):
        if not isinstance(item, dict):
            continue
        w = str(item.get("word", "")).strip().lower()
        en = str(item.get("en", "")).strip()
        if w and en:
            out[w] = {"en": en, "cn": str(item.get("cn", "")).strip()}
    return out


def _extract_json(text: str) -> Dict[str, Any]:
    raw = (text or "").strip()
    raw = re.sub(r"^```(?:json)?|```$", "", raw, flags=re.MULTILINE).strip()
    try:
        return json.loads(raw)
    except ValueError:
        pass
    start, end = raw.find("{"), raw.rfind("}")
    if start >= 0 and end > start:
        return json.loads(raw[start : end + 1])
    raise ValueError("模型没有按 JSON 返回")


def compose_ai(
    keywords: List[str],
    style: str,
    level: str,
    sentences: int,
    theme: str,
    ai_layer: Any,
    examples: Optional[Dict[str, Dict[str, str]]] = None,
    extra_hint: str = "",
) -> Dict[str, Any]:
    st = ai_layer.status()
    if not st.get("configured"):
        raise RuntimeError("未配置 AI 模型")
    kws = [k.strip() for k in keywords if k.strip()]
    limit = MAX_SENT_WORDS.get(level, 14)
    style_name = {"story": "一个连贯的小故事", "essay": "一篇短小的说明性短文", "dialogue": "一段两人对话（行首用 A: / B:）"}.get(style, "一个连贯的小故事")
    ex_lines = ""
    if examples:
        picked = [f"{w} → {examples[w]['en']}" for w in (k.lower() for k in kws) if w in examples]
        if picked:
            ex_lines = "先用这些例句定住词义和搭配（可改写，但不要换词）：\n" + "\n".join(picked) + "\n"
    user = (
        f"关键词（必须全用上，每词至少出现 2 次）：{', '.join(kws)}\n"
        f"{ex_lines}"
        f"文体：{style_name}\n"
        f"目标等级：{level}（{LEVEL_HINT.get(level, '')}）\n"
        f"篇幅：{sentences} 句左右（每词出现两次，篇幅不够就写长一点），每句不超过 {limit} 词\n"
        f"主题提示：{theme.strip() or '不限，自己找一个具体场景'}\n"
        f"{extra_hint}"
        "给每句配中文翻译。"
    )
    content = ai_layer.chat(
        [{"role": "system", "content": _SYSTEM}, {"role": "user", "content": user}],
        temperature=0.7,
        timeout=60,
    )
    data = _extract_json(content)
    lines = []
    for item in (data.get("lines") or [])[:20]:
        if isinstance(item, dict):
            en = str(item.get("en", "")).strip()
            cn = str(item.get("cn", "")).strip()
        else:
            en, cn = str(item).strip(), ""
        if en:
            lines.append({"en": en, "cn": cn})
    if not lines:
        raise ValueError("模型返回的正文是空的")
    title = str(data.get("title", "")).strip()[:120]
    if not title:
        title = f"{kws[0].title()} in Context" if kws else "Short Piece"
    return {"title": title, "lines": lines}


def _text_of(lines: List[Dict[str, str]]) -> str:
    return "\n".join(l["en"] for l in lines)


def compose(
    keywords: List[str],
    style: str = "story",
    level: str = "B1",
    sentences: int = 8,
    engine: str = "auto",
    theme: str = "",
    ai_layer: Any = None,
) -> Dict[str, Any]:
    kws = [k.strip() for k in (keywords or []) if k and k.strip()][:12]
    if not kws:
        raise ValueError("至少给一个关键词：从错词本 / 生词本挑，或自己敲一个")
    style = style if style in STYLES else "story"
    level = level if level in LEVELS else "B1"
    sentences = min(max(int(sentences or 8), 4), 14)

    engine_used = "template"
    fallback = ""
    payload: Optional[Dict[str, Any]] = None
    note = ""
    if engine in ("auto", "ai") and ai_layer is not None:
        try:
            examples: Dict[str, Dict[str, str]] = {}
            try:  # 例句这步是加分项，失败就跳过，不要因为前置步骤把整次生成卡死
                examples = _examples(kws, level, ai_layer)
            except Exception:  # noqa: BLE001
                examples = {}
            payload = compose_ai(kws, style, level, sentences, theme, ai_layer, examples=examples)
            engine_used = "ai"
            note = (
                f"AI 生成：先给 {len(examples)} 个词定了例句，再成文"
                if examples
                else "AI 生成（例句预生成没跑成，直接成文）"
            )
            # 模型经常把后半个词漏掉：只出现 1 次就自动再写一稿，最多重试 1 次
            first = grade(_text_of(payload["lines"]), kws, level)
            if first["weak"] or first["missing"]:
                flags = first["weak"] + first["missing"]
                retry = compose_ai(
                    kws,
                    style,
                    level,
                    max(sentences, len(kws) * 2 + 2),
                    theme,
                    ai_layer,
                    examples=examples,
                    extra_hint=f"上一稿这些词没写够两次：{'、'.join(flags)}。这一稿每个词必须出现两次，缺一次都不行。",
                )
                payload = retry
                note += "；有词只出现一次，已自动重写一稿"
        except Exception as exc:  # noqa: BLE001 - 失败就退回模板，别让生成按钮变砖
            fallback = f"AI 没写成（{exc}），已退回拼句模板"
            if engine == "ai":
                raise ValueError(fallback) from exc
    if payload is None:
        payload = compose_template(kws, style, sentences)
        note = "拼句模板：每词固定出现 2 次，句式固定，只保证词用上，不当范文"

    lines = payload["lines"]
    text = _text_of(lines)
    report = grade(text, kws, level)
    if not note:
        note = "AI 生成，人工没改过，当练习材料用"
    return {
        "ok": True,
        "engine": engine_used,
        "engine_note": note,
        "fallback": fallback,
        "title": payload["title"],
        "text": text,
        "lines": lines,
        "level": report,
        "keywords": {
            "used": [k for k in kws if k.lower() not in [m.lower() for m in report["missing"]]],
            "missing": report["missing"],
            "weak": report["weak"],
            "bands": report["keyword_bands"],
            "occurrences": report["occurrences"],
        },
        "stats": report["metrics"],
        "advice": report["advice"],
    }
