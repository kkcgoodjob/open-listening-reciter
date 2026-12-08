import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

import composer  # noqa: E402
from backend.main import app  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

client = TestClient(app)


def test_freq_table_is_shipped_and_shared_scale_with_main():
    assert composer.FREQ_PATH.exists(), "词频表没打包，所有词都会显示「未收录」"
    assert composer.zipf("the") and composer.zipf("the") > 6.0
    assert composer.band("the") == "高频"
    # 表只收前 2.5 万词，表外的词按生僻算，这是刻意的保守估计
    assert composer.band("ephemeral") == "生僻"


def test_zipf_falls_back_to_lemma_for_inflections():
    assert composer.zipf("analysed") is not None
    assert composer.zipf("running") is not None


def test_pos_guess_keeps_unknown_verbs_out_of_noun_frames():
    assert composer.pos_guess("resilience") == "noun"
    assert composer.pos_guess("transparent") == "adj"
    assert composer.pos_guess("analyse") == "verb"
    assert composer.pos_guess("postpone") == "mention"


def test_template_uses_every_keyword_and_reports_coverage():
    r = composer.compose(["resilience", "postpone", "fragile"], "story", "B1", 8, "template")
    assert r["engine"] == "template"
    assert r["keywords"]["missing"] == []
    assert r["stats"]["keyword_coverage"] == "3/3"
    for k in ("resilience", "postpone", "fragile"):
        assert k in r["text"].lower()


def test_template_does_not_repeat_the_same_filler_line():
    r = composer.compose(["resilience"], "story", "B1", 10, "template")
    lines = [x["en"] for x in r["lines"]]
    assert len(lines) == len(set(lines)), "垫场句重复了：同一句出现两次会让人以为生成坏了"


def test_dialogue_lines_alternate_speakers():
    r = composer.compose(["resilience", "postpone"], "dialogue", "B1", 8, "template")
    speakers = [x["en"][:2] for x in r["lines"]]
    assert all(s in ("A:", "B:") for s in speakers)
    assert all(speakers[i] != speakers[i + 1] for i in range(len(speakers) - 1))


def test_grade_separates_syntax_and_lexis():
    short = composer.grade("The cat sat on the mat. It was warm.", [], "A2")
    assert short["band"] == "A2"
    assert short["syntax_band"] == "A2"

    long_rare = composer.grade(
        "Although the preliminary assessment suggested otherwise, the committee "
        "nonetheless postponed its decision until the subsequent quarter, citing "
        "unresolved questions about feasibility and long-term sustainability.",
        [],
        "B2",
    )
    assert composer.LEVELS.index(long_rare["band"]) >= composer.LEVELS.index("B1")


def test_grade_flags_missing_keywords():
    r = composer.grade("Nothing here uses the target word.", ["resilience"], "B1")
    assert r["missing"] == ["resilience"]
    assert r["metrics"]["keyword_coverage"] == "0/1"


def test_grade_counts_inflected_forms_as_hits():
    r = composer.grade("She analysed the data twice.", ["analyse"], "B1")
    assert r["missing"] == []


def test_compose_options_lists_three_styles_and_four_levels():
    payload = client.get("/api/compose/options").json()
    assert [s["id"] for s in payload["styles"]] == ["story", "essay", "dialogue"]
    assert [l["id"] for l in payload["levels"]] == ["A2", "B1", "B2", "C1"]
    assert payload["engines"]["template"] is True


def test_compose_api_falls_back_to_template_when_ai_is_not_configured():
    r = client.post("/api/compose/article", json={
        "keywords": ["resilience", "postpone"],
        "style": "story",
        "level": "B1",
        "sentences": 8,
        "engine": "auto",
    })
    assert r.status_code == 200
    data = r.json()
    assert data["engine"] == "template"
    assert data["fallback"], "没配 AI 时应该说明为什么退回模板"
    assert data["lines"] and data["stats"]["keyword_coverage"] == "2/2"


def test_compose_api_rejects_empty_keywords():
    r = client.post("/api/compose/article", json={"keywords": [], "style": "story"})
    assert r.status_code == 400
    assert "关键词" in r.json()["detail"]


def test_compose_api_clamps_sentence_count():
    r = client.post("/api/compose/article", json={
        "keywords": ["resilience"], "style": "essay", "sentences": 99, "engine": "template"
    })
    assert r.status_code == 200
    assert r.json()["stats"]["sentences"] <= 14

def test_template_gives_every_keyword_two_exposures():
    r = composer.compose(["resilience", "postpone", "fragile"], "story", "B1", 6, "template")
    occ = r["keywords"]["occurrences"]
    for k in ("resilience", "postpone", "fragile"):
        assert occ[k] >= 2, f"{k} 只出现 {occ[k]} 次：要做到每词两次"
    assert r["keywords"]["weak"] == []
    assert r["stats"]["repeat_ok"] == "3/3"


def test_template_extends_sentences_instead_of_dropping_words():
    r = composer.compose(["resilience", "postpone", "fragile", "ambiguous"], "essay", "B1", 4, "template")
    assert r["stats"]["sentences"] >= 4 * 2 + 1, "句数不够时应自动加长，而不是少用一个词"


def test_grade_flags_words_that_appear_only_once():
    r = composer.grade("She talked about resilience for a while.", ["resilience", "fragile"], "B1")
    assert r["weak"] == ["resilience"]
    assert r["missing"] == ["fragile"]
    assert r["occurrences"]["resilience"] == 1
    assert any("只出现 1 次" in a for a in r["advice"])


def test_compose_api_reports_occurrences_per_keyword():
    r = client.post("/api/compose/article", json={
        "keywords": ["resilience", "postpone"], "style": "story", "sentences": 8, "engine": "template"
    })
    assert r.status_code == 200
    assert set(r.json()["keywords"]["occurrences"]) == {"resilience", "postpone"}
