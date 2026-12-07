"""PDF 学习笔记：把一篇的逐句、译文、录音成绩、错词、生词、备注排成能打印/传阅的 A4 笔记。

为什么在本地生成：笔记里有你的错词和录音成绩，不该为了导个 PDF 传到别人的服务器上。
排版用 reportlab（纯 Python，不依赖 Word/WPS），中文字体优先用系统自带，找不到就退回 PDF 内置的
STSong-Light CID 字体——那样在个别老阅读器里会显示为缺字，但不会报错、也不会乱码成方块外的字符。
"""

from __future__ import annotations

import io
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

_FONT_CANDIDATES = [
    # Windows
    ("C:/Windows/Fonts/msyh.ttc", 0),
    ("C:/Windows/Fonts/msyhbd.ttc", 0),
    ("C:/Windows/Fonts/simsun.ttc", 0),
    ("C:/Windows/Fonts/simhei.ttf", None),
    ("C:/Windows/Fonts/deng.ttf", None),
    # Linux（云主机 / 容器）
    ("/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc", 0),
    ("/usr/share/fonts/truetype/arphic/uming.ttc", 0),
    ("/usr/share/fonts/truetype/droid/DroidSansFallbackFull.ttf", None),
    # macOS
    ("/System/Library/Fonts/PingFang.ttc", 0),
    ("/Library/Fonts/Arial Unicode.ttf", None),
]

_FONT_NAME: Optional[str] = None


def _register_font() -> str:
    """注册一个能显示中文的字体；整个进程只做一次。"""
    global _FONT_NAME
    if _FONT_NAME:
        return _FONT_NAME
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont

    for path, index in _FONT_CANDIDATES:
        if not Path(path).exists():
            continue
        try:
            kwargs = {"subfontIndex": index} if index is not None else {}
            pdfmetrics.registerFont(TTFont("OLRCJK", path, **kwargs))
            _FONT_NAME = "OLRCJK"
            return _FONT_NAME
        except Exception:
            continue
    # 最后兜底：PDF 阅读器自带的 CJK 字体（无需外部字体文件）
    from reportlab.pdfbase.cidfonts import UnicodeCIDFont

    pdfmetrics.registerFont(UnicodeCIDFont("STSong-Light"))
    _FONT_NAME = "STSong-Light"
    return _FONT_NAME


def _esc(text: Any) -> str:
    s = "" if text is None else str(text)
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _fmt_at(ms: Any) -> str:
    try:
        t = time.localtime(int(ms) / 1000)
        return time.strftime("%Y-%m-%d %H:%M", t)
    except Exception:
        return "—"


def build(passage: Dict[str, Any], extras: Optional[Dict[str, Any]] = None) -> bytes:
    """passage: 前端那条篇目（含 sentences）；extras: 成绩/错词/生词/备注等已有数据。"""
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import HRFlowable, Paragraph, SimpleDocTemplate, Spacer

    extras = extras or {}
    font = _register_font()
    base = getSampleStyleSheet()["Normal"]
    styles = {
        "title": ParagraphStyle("t", parent=base, fontName=font, fontSize=19, leading=26, spaceAfter=4),
        "meta": ParagraphStyle("m", parent=base, fontName=font, fontSize=9, leading=14, textColor=colors.HexColor("#5b6472")),
        "h2": ParagraphStyle("h2", parent=base, fontName=font, fontSize=12.5, leading=18, spaceBefore=10, spaceAfter=4,
                             textColor=colors.HexColor("#0f172a")),
        "en": ParagraphStyle("en", parent=base, fontName=font, fontSize=10.5, leading=16, textColor=colors.HexColor("#111827")),
        "cn": ParagraphStyle("cn", parent=base, fontName=font, fontSize=9.5, leading=14, textColor=colors.HexColor("#4b5563")),
        "small": ParagraphStyle("s", parent=base, fontName=font, fontSize=8.5, leading=12.5, textColor=colors.HexColor("#6b7280")),
        "row": ParagraphStyle("r", parent=base, fontName=font, fontSize=9, leading=13.5),
    }

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=A4,
        leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=16 * mm,
        title=f"{passage.get('title') or '学习笔记'}", author="Open Listening Reciter",
    )
    story: List[Any] = []
    title = passage.get("title") or "未命名篇目"
    story.append(Paragraph(_esc(title), styles["title"]))

    sentences = passage.get("sentences") or []
    points = extras.get("points") or {}
    mastered = set(extras.get("mastered") or [])
    scores = [v.get("score") for v in points.values() if isinstance(v, dict) and isinstance(v.get("score"), (int, float))]
    meta_bits = [
        f"生成：{time.strftime('%Y-%m-%d %H:%M')}",
        f"{len(sentences)} 句",
        f"已录 {len(scores)} 句",
    ]
    if scores:
        meta_bits.append(f"平均 {round(sum(scores) / len(scores), 1)} 分")
    if mastered:
        meta_bits.append(f"已掌握 {len(mastered)} 句")
    story.append(Paragraph(" · ".join(meta_bits), styles["meta"]))
    story.append(Spacer(1, 6))
    story.append(HRFlowable(width="100%", thickness=0.6, color=colors.HexColor("#dbe2ea")))

    story.append(Paragraph("逐句", styles["h2"]))
    for i, s in enumerate(sentences):
        en = (s or {}).get("en") or ""
        cn = (s or {}).get("cn") or ""
        rec = points.get(str(i)) or points.get(i) or {}
        flags = []
        if rec.get("score") is not None:
            flags.append(f"最近 {rec.get('score')} 分")
        if rec.get("at"):
            flags.append(_fmt_at(rec.get("at")))
        if rec.get("band") is not None:
            flags.append(f"band {rec.get('band')}")
        if i in mastered:
            flags.append("已掌握")
        head = f"<b>{i + 1}.</b> {_esc(en)}"
        story.append(Paragraph(head, styles["en"]))
        if cn:
            story.append(Paragraph(_esc(cn), styles["cn"]))
        if flags:
            story.append(Paragraph(_esc(" · ".join(flags)), styles["small"]))
        story.append(Spacer(1, 3))

    mistakes = extras.get("mistakes") or []
    if mistakes:
        story.append(Paragraph("错词本（这一篇）", styles["h2"]))
        for m in mistakes[:60]:
            kinds = " / ".join(x for x in [m.get("kinds") or "", m.get("spell"), m.get("wrong"), m.get("miss")] if x)
            story.append(Paragraph(f"• <b>{_esc(m.get('word'))}</b>　{_esc(kinds)}　×{_esc(m.get('count'))}", styles["row"]))

    vocab = extras.get("vocab") or []
    if vocab:
        story.append(Paragraph("生词", styles["h2"]))
        for v in vocab[:60]:
            story.append(Paragraph(f"• <b>{_esc(v.get('word'))}</b>　{_esc(v.get('status') or '')}　{_esc(v.get('cn') or '')}", styles["row"]))

    notes = (extras.get("notes") or "").strip()
    if notes:
        story.append(Paragraph("我的备注", styles["h2"]))
        for line in notes.splitlines()[:40]:
            story.append(Paragraph(_esc(line) or "&nbsp;", styles["row"]))

    hard = extras.get("hardSentences") or []
    if hard:
        story.append(Paragraph("难句本（这一篇）", styles["h2"]))
        for h in hard[:40]:
            story.append(Paragraph(f"• 第 {_esc(h.get('no'))} 句　{_esc(h.get('en'))}", styles["row"]))
            if h.get("cn"):
                story.append(Paragraph(_esc(h.get("cn")), styles["small"]))

    doc.build(story)
    data = buf.getvalue()
    buf.close()
    return data
