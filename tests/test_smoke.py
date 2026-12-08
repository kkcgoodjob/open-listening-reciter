import sqlite3

import pytest

from fastapi.testclient import TestClient

from backend.main import DB_PATH, OFFICIAL_SOURCES, app


client = TestClient(app)


def test_health_reports_local_app_version() -> None:
    response = client.get("/api/health")

    assert response.status_code == 200
    assert app.title == "Open Listening Reciter"
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["mode"] == "local_fullstack"
    assert payload["version"] == "3.31.1"


def test_home_serves_the_application_shell() -> None:
    response = client.get("/")

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")
    assert "<title>Open Listening Reciter</title>" in response.text
    assert "Open Listening Reciter</h1>" in response.text
    assert "<!DOCTYPE html>" in response.text
    assert len(response.text) > 100_000


def test_sources_api_exposes_the_curated_catalog() -> None:
    response = client.get("/api/sources")

    assert response.status_code == 200
    payload = response.json()
    assert len(payload["sources"]) == len(OFFICIAL_SOURCES)
    assert len(payload["sources"]) >= 20
    assert any(item["requires_proxy"] for item in payload["categories"])


def test_settings_are_safe_by_default() -> None:
    response = client.get("/api/settings")

    assert response.status_code == 200
    payload = response.json()
    assert payload["ai_key_set"] is False
    assert payload["baidu_configured"] is False


def test_first_run_state_and_database_are_empty() -> None:
    state_response = client.get("/api/state")
    assert state_response.status_code == 200
    assert state_response.json()["state"] is None

    with sqlite3.connect(DB_PATH) as connection:
        tables = {
            row[0]
            for row in connection.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table'"
            )
        }

    assert {"kv_store", "dict_cache", "vocab", "trans_cache"} <= tables


def test_cache_jobs_start_empty() -> None:
    response = client.get("/api/cache/jobs")

    assert response.status_code == 200
    assert response.json()["jobs"] == []


def test_cache_start_rejects_non_http_url() -> None:
    response = client.post(
        "/api/cache/start", json={"title": "x", "audio_url": "file:///etc/passwd"}
    )

    assert response.status_code == 400


def test_cache_actions_on_unknown_job_return_404() -> None:
    for action in ("pause", "resume", "cancel"):
        response = client.post(f"/api/cache/{action}", json={"job_id": "nope"})
        assert response.status_code == 404


def test_whisper_status_exposes_progress_fields() -> None:
    response = client.get("/api/whisper/status")

    assert response.status_code == 200
    payload = response.json()
    assert "install_progress" in payload
    assert "model_progress" in payload
    assert payload["install_total"] > 0


def test_asr_missing_file_returns_404() -> None:
    response = client.post("/api/audio/asr", json={"audio_url": "/audio/nope.webm"})

    assert response.status_code == 404


def test_asr_transcribes_user_recording(monkeypatch) -> None:
    from backend import main as backend_main

    audio = backend_main.AUDIO_DIR / "rec_test.webm"
    audio.write_bytes(b"fake-audio")
    monkeypatch.setattr(
        backend_main, "transcribe_file_with_words", lambda path, model: (" hello world ", [])
    )
    try:
        response = client.post("/api/audio/asr", json={"audio_url": "/audio/rec_test.webm"})
    finally:
        audio.unlink(missing_ok=True)

    assert response.status_code == 200
    assert response.json()["text"] == " hello world "
    assert response.json()["words"] == []


def test_sentences_from_words_pads_head_and_tail():
    """词级时间戳拼句：句首留白、句尾留白，且不越界到下一句。"""
    from types import SimpleNamespace
    from backend.main import sentences_from_words, PAD_HEAD, PAD_TAIL

    words = [
        SimpleNamespace(word=" The", start=1.00, end=1.15),
        SimpleNamespace(word=" majority", start=1.15, end=1.55),
        SimpleNamespace(word=" of", start=1.55, end=1.65),
        SimpleNamespace(word=" students", start=1.65, end=1.95),
        SimpleNamespace(word=" procrastinates.", start=1.95, end=2.30),
        SimpleNamespace(word=" They", start=2.60, end=2.75),
        SimpleNamespace(word=" always", start=2.75, end=2.90),
        SimpleNamespace(word=" delay", start=2.90, end=3.00),
        SimpleNamespace(word=" their", start=3.00, end=3.20),
        SimpleNamespace(word=" work.", start=3.20, end=3.40),
    ]
    out = sentences_from_words(words)
    assert len(out) == 2
    assert out[0]["en"] == "The majority of students procrastinates."
    assert out[1]["en"] == "They always delay their work."
    assert abs(out[0]["start"] - (1.00 - PAD_HEAD)) < 0.011
    assert out[0]["end"] <= 2.60 - 0.019, "前一句不能压到后一句第一个词"
    assert abs(out[1]["end"] - (3.40 + PAD_TAIL)) < 0.011


def test_sentences_from_words_single_word_and_empty():
    from types import SimpleNamespace
    from backend.main import sentences_from_words

    assert sentences_from_words([]) == []
    one = sentences_from_words([SimpleNamespace(word=" Hi.", start=0.5, end=0.7)])
    assert len(one) == 1 and one[0]["start"] == 0.32
    assert abs(one[0]["end"] - (0.7 + 0.24)) < 0.011


def test_sentences_from_words_keeps_min_duration():
    """两个词贴得极近时也不能出现零长度区间。"""
    from types import SimpleNamespace
    from backend.main import sentences_from_words

    out = sentences_from_words(
        [
            SimpleNamespace(word=" A.", start=1.00, end=1.01),
            SimpleNamespace(word=" B.", start=1.02, end=1.03),
        ],
        min_words=1,
    )
    assert len(out) == 2
    for s in out:
        assert s["end"] - s["start"] >= 0.2


def test_short_sentences_merge_into_neighbours():
    """少于 5 个词的句子要并进相邻句，不单独成句。"""
    from backend.main import split_into_sentences

    out = split_into_sentences("Yes. This is a proper sentence with enough words. Really? Another complete sentence follows here.")
    assert len(out) == 2, [s["en"] for s in out]
    assert out[0]["en"].startswith("Yes. This is a proper sentence")
    assert out[1]["en"].endswith("Another complete sentence follows here.")


def test_first_short_sentence_merges_forward():
    from backend.main import split_into_sentences

    out = split_into_sentences("OK. The rest of this sentence carries the meaning.")
    assert len(out) == 1
    assert out[0]["en"].startswith("OK. The rest")


def test_single_short_passage_is_kept():
    from backend.main import split_into_sentences, MIN_SENTENCE_WORDS

    out = split_into_sentences("Too short.")
    assert len(out) == 1
    assert MIN_SENTENCE_WORDS == 5


def test_word_level_sentences_still_respect_min_words():
    from types import SimpleNamespace
    from backend.main import sentences_from_words

    words = [
        SimpleNamespace(word=" Yes.", start=0.0, end=0.2),
        SimpleNamespace(word=" This", start=0.6, end=0.8),
        SimpleNamespace(word=" sentence", start=0.8, end=1.0),
        SimpleNamespace(word=" has", start=1.0, end=1.1),
        SimpleNamespace(word=" enough", start=1.1, end=1.3),
        SimpleNamespace(word=" words.", start=1.3, end=1.6),
    ]
    out = sentences_from_words(words)
    assert len(out) == 1, [s["en"] for s in out]
    assert out[0]["start"] == 0.0

def test_energy_valley_cuts_between_sentences():
    """有音频包络时，句尾切在两句之间的静音谷底，句首切在真正起声处。"""
    np = pytest.importorskip("numpy")
    from types import SimpleNamespace
    from backend.main import sentences_from_words

    hop = 0.01
    db = np.full(400, -70.0)          # 4s，默认静音
    db[100:230] = -20.0               # 第一句语音 1.00–2.30
    db[230:236] = -35.0               # 尾音衰减
    db[260:340] = -20.0               # 第二句语音 2.60–3.40

    words = [
        SimpleNamespace(word=" The", start=1.00, end=1.15),
        SimpleNamespace(word=" majority", start=1.15, end=1.55),
        SimpleNamespace(word=" of", start=1.55, end=1.65),
        SimpleNamespace(word=" students", start=1.65, end=1.95),
        SimpleNamespace(word=" procrastinates.", start=1.95, end=2.30),
        SimpleNamespace(word=" They", start=2.60, end=2.75),
        SimpleNamespace(word=" always", start=2.75, end=2.90),
        SimpleNamespace(word=" delay", start=2.90, end=3.00),
        SimpleNamespace(word=" their", start=3.00, end=3.20),
        SimpleNamespace(word=" work.", start=3.20, end=3.40),
    ]
    out = sentences_from_words(words, envelope=(db, hop))
    assert len(out) == 2
    # 句尾落在谷底（2.36–2.60 之间最静的地方），不许碰到第二句首词 2.60
    assert 2.35 <= out[0]["end"] <= 2.60
    # 句首要能听到起声，不能带半秒空白
    assert 2.50 <= out[1]["start"] <= 2.62


