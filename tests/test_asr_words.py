"""录音转写顺带返回词级时间（给「点错词就播那一段」用）。"""

from fastapi.testclient import TestClient

import backend.main as main
from backend.main import AUDIO_DIR, app

client = TestClient(app)


def _make_audio(name: str) -> str:
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    path = AUDIO_DIR / name
    path.write_bytes(b"RIFF0000WAVEfake")
    return f"/audio/{name}"


def test_asr_returns_word_times(monkeypatch):
    url = _make_audio("asr_words_ok.webm")

    def fake(audio_path, model_size="base.en"):
        return "the funding has not been restored", [
            {"word": "the", "start": 0.1, "end": 0.3},
            {"word": "funding", "start": 0.4, "end": 0.9},
            {"word": "restored", "start": 1.85, "end": 2.3},
        ]

    monkeypatch.setattr(main, "transcribe_file_with_words", fake)
    res = client.post("/api/audio/asr", json={"audio_url": url})
    assert res.status_code == 200
    body = res.json()
    assert body["text"].startswith("the funding")
    assert [w["word"] for w in body["words"]] == ["the", "funding", "restored"]
    assert body["words"][1]["start"] == 0.4


def test_asr_without_word_times_still_works(monkeypatch):
    """老版本 whisper 没有 word_timestamps：words 返回空数组，文本照常给。"""
    url = _make_audio("asr_words_fallback.webm")

    def fake(audio_path, model_size="base.en"):
        return "plain text only", []

    monkeypatch.setattr(main, "transcribe_file_with_words", fake)
    res = client.post("/api/audio/asr", json={"audio_url": url})
    assert res.status_code == 200
    body = res.json()
    assert body["text"] == "plain text only"
    assert body["words"] == []
