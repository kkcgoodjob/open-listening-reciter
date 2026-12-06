"""音素层：目标词 → 音素（ARPAbet / IPA），以及"这词该怎么念"的规则提示。

口径：
- 有 cmudict 就用词典（126k 词，权威）；没有就退回规则 G2P，并在返回值里标 `source: "rule"`。
- 这里给的是**目标音素**（这个词应该怎么念），不是"你实际发了什么音"。
  真音素识别需要 wav2vec2 这类模型，便携包不内置；本模块只负责"把该念的音摆出来 + 指出中文母语者最容易错的那一个点"，
  再配合录音的词级对照定位"哪些词可疑"。界面上必须标"音素近似"。
"""

from __future__ import annotations

import re
import threading
from typing import Any, Dict, List, Optional

_LOCK = threading.Lock()
_CMU: Optional[Dict[str, List[List[str]]]] = None
_CMU_TRIED = False

# ARPAbet → IPA（不含重音符号，重音单独处理）
_ARPA_TO_IPA = {
    "AA": "ɑ", "AE": "æ", "AH": "ʌ", "AO": "ɔ", "AW": "aʊ", "AY": "aɪ",
    "B": "b", "CH": "tʃ", "D": "d", "DH": "ð", "EH": "e", "ER": "ɜːr",
    "EY": "eɪ", "F": "f", "G": "ɡ", "HH": "h", "IH": "ɪ", "IY": "iː",
    "JH": "dʒ", "K": "k", "L": "l", "M": "m", "N": "n", "NG": "ŋ",
    "OW": "oʊ", "OY": "ɔɪ", "P": "p", "R": "r", "S": "s", "SH": "ʃ",
    "T": "t", "TH": "θ", "UH": "ʊ", "UW": "uː", "V": "v", "W": "w",
    "Y": "j", "Z": "z", "ZH": "ʒ",
}

_VOWELS = {"AA", "AE", "AH", "AO", "AW", "AY", "EH", "ER", "EY", "IH", "IY", "OW", "OY", "UH", "UW"}


_CMU_ERROR: Optional[str] = None


def _dict_file_candidates() -> List[str]:
    """cmudict.dict 的可能位置：正常安装 / PyInstaller 打包后。"""
    out: List[str] = []
    try:
        import importlib.resources as res

        out.append(str(res.files("cmudict").joinpath("data/cmudict.dict")))
    except Exception:
        pass
    try:
        import pathlib
        import cmudict  # type: ignore

        out.append(str(pathlib.Path(cmudict.__file__).parent / "data" / "cmudict.dict"))
    except Exception:
        pass
    import sys
    base = getattr(sys, "_MEIPASS", None)
    if base:
        out.append(str(__import__("pathlib").Path(base) / "cmudict" / "data" / "cmudict.dict"))
    out.append(str(__import__("pathlib").Path(__file__).resolve().parent.parent / "libs" / "cmudict" / "data" / "cmudict.dict"))
    return out


def _parse_cmudict_file(path: str) -> Dict[str, List[List[str]]]:
    table: Dict[str, List[List[str]]] = {}
    with open(path, "r", encoding="utf-8", errors="ignore") as fh:
        for line in fh:
            line = line.strip()
            if not line or line.startswith(";;;"):
                continue
            head, _, rest = line.partition(" ")
            word = head.split("(")[0].lower()
            phones = rest.split()
            if word and phones:
                table.setdefault(word, []).append(phones)
    return table


def _load_cmudict() -> Optional[Dict[str, List[List[str]]]]:
    """先走 cmudict 包；包读不到就直接读它那个 .dict 文件（打包后常见）。"""
    global _CMU, _CMU_TRIED, _CMU_ERROR
    if _CMU is not None or _CMU_TRIED:
        return _CMU
    with _LOCK:
        if _CMU is not None or _CMU_TRIED:
            return _CMU
        _CMU_TRIED = True
        try:
            import cmudict  # type: ignore

            _CMU = cmudict.dict()
            if _CMU:
                return _CMU
        except Exception as exc:  # noqa: BLE001
            _CMU_ERROR = f"{type(exc).__name__}: {exc}"
        import os
        for cand in _dict_file_candidates():
            try:
                if cand and os.path.exists(cand):
                    table = _parse_cmudict_file(cand)
                    if table:
                        _CMU = table
                        _CMU_ERROR = None
                        return _CMU
            except Exception as exc:  # noqa: BLE001
                _CMU_ERROR = f"{type(exc).__name__}: {exc}"
        _CMU = None
    return _CMU


# ---------------------------------------------------------------------------
# 规则 G2P（cmudict 缺词时的兜底，只求"能读个大概"）
# ---------------------------------------------------------------------------
_RULES = [
    ("tion", ["SH", "AH0", "N"]),
    ("sion", ["ZH", "AH0", "N"]),
    ("ough", ["AO1"]),
    ("tch", ["CH"]),
    ("dge", ["JH"]),
    ("sch", ["S", "K"]),
    ("ph", ["F"]),
    ("sh", ["SH"]),
    ("ch", ["CH"]),
    ("th", ["TH"]),
    ("wh", ["W"]),
    ("ck", ["K"]),
    ("ng", ["NG"]),
    ("qu", ["K", "W"]),
    ("ee", ["IY1"]),
    ("ea", ["IY1"]),
    ("oo", ["UW1"]),
    ("ou", ["AW1"]),
    ("ow", ["OW1"]),
    ("ai", ["EY1"]),
    ("ay", ["EY1"]),
    ("oa", ["OW1"]),
    ("oi", ["OY1"]),
    ("oy", ["OY1"]),
    ("au", ["AO1"]),
    ("aw", ["AO1"]),
    ("ie", ["IY1"]),
    ("ei", ["EY1"]),
    ("ar", ["AA1", "R"]),
    ("or", ["AO1", "R"]),
    ("er", ["ER0"]),
    ("ir", ["ER0"]),
    ("ur", ["ER0"]),
    ("a", ["AE1"]),
    ("e", ["EH1"]),
    ("i", ["IH1"]),
    ("o", ["AA1"]),
    ("u", ["AH1"]),
    ("y", ["IY1"]),
    ("b", ["B"]), ("c", ["K"]), ("d", ["D"]), ("f", ["F"]), ("g", ["G"]),
    ("h", ["HH"]), ("j", ["JH"]), ("k", ["K"]), ("l", ["L"]), ("m", ["M"]),
    ("n", ["N"]), ("p", ["P"]), ("r", ["R"]), ("s", ["S"]), ("t", ["T"]),
    ("v", ["V"]), ("w", ["W"]), ("x", ["K", "S"]), ("z", ["Z"]),
]


def _rule_g2p(word: str) -> List[str]:
    w = re.sub(r"[^a-z]", "", word.lower())
    out: List[str] = []
    i = 0
    while i < len(w):
        for pat, phones in _RULES:
            if w.startswith(pat, i):
                out.extend(phones)
                i += len(pat)
                break
        else:
            i += 1
    if not out:
        out = ["AH0"]
    return out


def _strip_stress(phone: str) -> str:
    return phone.rstrip("012")


def _syllables(phones: List[str]) -> int:
    return max(1, sum(1 for p in phones if _strip_stress(p) in _VOWELS))


def _stress_pattern(phones: List[str]) -> List[str]:
    """返回每个音节的 'P'（重读）/ 'S'（次重读）/ '0'（弱读）。"""
    pattern: List[str] = []
    for p in phones:
        if _strip_stress(p) not in _VOWELS:
            continue
        if p.endswith("1"):
            pattern.append("P")
        elif p.endswith("2"):
            pattern.append("S")
        else:
            pattern.append("0")
    return pattern or ["0"]


def _to_ipa(phones: List[str]) -> str:
    """把音素拼成 IPA。

    重音符号要落在**音节开头**（onset 之前），不是元音前面；单音节词不标重音。
    """
    sylls: List[List[str]] = []
    onset: List[str] = []
    for p in phones:
        base = _strip_stress(p)
        sym = _ARPA_TO_IPA.get(base)
        if not sym:
            continue
        if base in _VOWELS:
            sylls.append(onset + [(sym, p)])
            onset = []
        else:
            onset.append((sym, p))
    if onset:
        if sylls:
            sylls[-1].extend(onset)
        else:
            sylls.append(onset)

    multi = len(sylls) > 1
    out = ""
    for syll in sylls:
        mark = ""
        if multi:
            for sym, phone in syll:
                if phone.endswith("1"):
                    mark = "ˈ"
                    break
                if phone.endswith("2"):
                    mark = "ˌ"
                    break
        out += mark + "".join(sym for sym, _ in syll)
    return "/" + out + "/"


# 中文母语者最常出问题的音素 → 一句可执行的提示
_PHONEME_TIPS = {
    "TH": "th 是齿间音：舌尖轻放在上下齿之间送气，别读成 s / z / t",
    "DH": "这个 th 是浊音（this / that）：舌尖齿间 + 声带振动",
    "V": "v 要上齿轻咬下唇；别读成 w",
    "W": "w 是圆唇滑音，嘴唇先圆再放开；别读成 v",
    "R": "r 舌尖后卷但不碰上颚，别用中文的 r",
    "L": "l 舌尖抵上齿龈；词尾的 l 不要吞掉",
    "NG": "ng 是鼻音，舌根抵软腭，别在后面加一个 g",
    "AE": "æ 嘴角向两边拉开、下巴放低，比 e 更扁",
    "IH": "ɪ 是短松音，别拉成长音 iː",
    "IY": "iː 要拉长、嘴角微展",
    "SH": "ʃ 嘴唇略圆、气流平缓，别读成 s",
    "CH": "tʃ 是 t + ʃ 的合体，要有爆破再摩擦",
    "Z": "z 是浊音，声带要振动；别读成 s",
    "ER": "er 是卷舌的 ɜːr，别拆成两个音节",
}


def _hints_for(phones: List[str], syllables: int, stress: List[str], word: str) -> List[str]:
    tips: List[str] = []
    present = {_strip_stress(p) for p in phones}
    for key in ("TH", "DH", "V", "W", "R", "L", "NG", "AE", "SH", "CH", "Z", "ER", "IY"):
        if key in present and len(tips) < 2:
            tips.append(_PHONEME_TIPS[key])
    if syllables >= 3 and "P" in stress:
        idx = stress.index("P") + 1
        if idx > 1:
            tips.append(f"{syllables} 个音节，重音在第 {idx} 个音节上，别平均用力")
    if word.lower().endswith("ed") and len(word) > 3:
        last = _strip_stress(phones[-1]) if phones else ""
        if last in {"T", "D"}:
            tips.append("-ed 这里只加一个 /t/ 或 /d/，不要念成「-id」")
        elif last in {"IH", "AH"}:
            tips.append("-ed 在 t/d 后面才念 /ɪd/，这里是对的")
    return tips


def word_info(word: str) -> Dict[str, Any]:
    """一个词的音素信息。cmudict 命中用词典，否则规则兜底。"""
    raw = (word or "").strip()
    clean = re.sub(r"[^A-Za-z']", "", raw)
    if not clean:
        return {"word": raw, "ipa": "", "syllables": 0, "stress": [], "hints": [], "source": "none"}

    cmu = _load_cmudict()
    phones: Optional[List[str]] = None
    source = "rule"
    if cmu:
        cand = cmu.get(clean.lower())
        if cand:
            phones = list(cand[0])
            source = "cmudict"
    if not phones:
        phones = _rule_g2p(clean)

    syllables = _syllables(phones)
    stress = _stress_pattern(phones)
    hints = _hints_for(phones, syllables, stress, clean)
    if syllables >= 2 and "P" in stress:
        n = stress.index("P") + 1
        tips = f"重音在第 {n} 个音节（共 {syllables} 个），带 ˈ 的那个要压重、其余放轻"
        if tips not in hints:
            hints.insert(0, tips)
    return {
        "word": clean,
        "arpabet": [p for p in phones],
        "ipa": _to_ipa(phones),
        "syllables": syllables,
        "stress": stress,
        "hints": hints,
        "source": source,
    }


def sentence_report(text: str, focus: Optional[List[str]] = None, limit: int = 40) -> Dict[str, Any]:
    """整句的音素报告：逐词 IPA + 重点词提示。

    focus 给了就只算这些词（比如录音里漏读/读错的），没给就按"长词、多音节、含易错音"挑。
    """
    words = re.findall(r"[A-Za-z][A-Za-z'-]*", text or "")[:limit]
    focus_set = {w.lower() for w in (focus or []) if w}
    out: List[Dict[str, Any]] = []
    seen = set()
    for w in words:
        low = w.lower()
        if low in seen:
            continue
        seen.add(low)
        info = word_info(w)
        if focus_set and low not in focus_set:
            continue
        out.append(info)

    # 保持原句词序：用户是对着句子听的，乱序会让人对不上
    tips: List[str] = []
    for item in out:
        for t in item.get("hints") or []:
            if t not in tips:
                tips.append(t)

    return {
        "words": out,
        "tips": tips[:6],
        "source": "cmudict" if (out and out[0].get("source") == "cmudict") else "rule",
        "note": "音素是目标读音（词典/规则），不是对你录音的音素识别",
    }
