"""PDF 学习笔记：能生成、能带中文、空篇目也不炸。"""

from backend import pdf_notes


def test_build_returns_pdf_bytes_with_chinese():
    data = pdf_notes.build(
        {"title": "劳动力市场", "sentences": [{"en": "The report was written by a former student.", "cn": "这份报告由一位前学生撰写。"}]},
        {
            "points": {"0": {"score": 88, "at": 1796634000000, "band": 7}},
            "mastered": [0],
            "mistakes": [{"word": "reluctant", "kinds": "写错", "count": 4}],
            "vocab": [{"word": "council", "status": "不认识", "cn": "市政会"}],
            "notes": "第一行备注\n第二行备注",
            "hardSentences": [{"no": 1, "en": "The report was written.", "cn": "报告写完了。"}],
        },
    )
    assert data[:5] == b"%PDF-"
    assert len(data) > 4000


def test_build_tolerates_empty_passage():
    data = pdf_notes.build({"title": "空篇目", "sentences": []}, {})
    assert data[:5] == b"%PDF-"


def test_escape_strips_markup():
    assert pdf_notes._esc("<script>&") == "&lt;script&gt;&amp;"
