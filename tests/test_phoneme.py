from backend import phoneme as ph


def test_word_info_ipa_shape():
    info = ph.word_info("thought")
    assert info["ipa"].startswith("/") and info["ipa"].endswith("/")
    assert info["syllables"] >= 1
    assert info["source"] in ("cmudict", "rule")


def test_polysyllable_stress_and_hints():
    info = ph.word_info("photograph")
    assert info["syllables"] >= 3
    assert any("重音" in h for h in info["hints"])


def test_sentence_report_skips_punctuation_and_limits():
    rep = ph.sentence_report("I thought it was terrifying, wasn't it?", limit=3)
    assert len(rep["words"]) == 3
    assert [w["word"] for w in rep["words"]][:2] == ["I", "thought"]
    assert rep["note"], "必须说明这是目标读音而不是录音识别"


def test_unknown_word_falls_back_to_rule():
    info = ph.word_info("zzzqqq")
    assert info["source"] in ("rule", "cmudict")
    assert info["ipa"].startswith("/")
