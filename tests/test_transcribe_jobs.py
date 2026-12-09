"""下载只抓网页稿 + 「原生音频转文本」任务化（进度/取消）的回归测试。"""

import pytest
from fastapi.testclient import TestClient

from backend import main

client = TestClient(main.app)


def test_initial_text_only_scrapes_webpage(monkeypatch) -> None:
    async def fake_scrape(url):  # 有稿：正常切句
        return "This is a fairly long sentence for testing. Another long sentence appears here too."

    monkeypatch.setattr(main, "try_scrape_transcript", fake_scrape)
    sentences, source = main._initial_text_for_job({"episode_url": "https://example.com/ep"})
    assert source == "official_webpage"
    assert sentences and sentences[0]["en"].startswith("This is")


def test_initial_text_empty_when_no_webpage(monkeypatch) -> None:
    async def empty_scrape(url):
        return ""

    monkeypatch.setattr(main, "try_scrape_transcript", empty_scrape)
    sentences, source = main._initial_text_for_job({"episode_url": "https://example.com/ep"})
    assert sentences == []
    assert source == ""


def test_initial_text_skips_scrape_without_url(monkeypatch) -> None:
    async def boom(url):
        raise AssertionError("没有网页地址时不该去抓稿")

    monkeypatch.setattr(main, "try_scrape_transcript", boom)
    sentences, source = main._initial_text_for_job({"summary": "should be ignored"})
    assert sentences == []
    assert source == ""


def test_transcribe_start_without_whisper_returns_501(monkeypatch) -> None:
    monkeypatch.setattr(main, "_whisper_importable", lambda: False)
    response = client.post("/api/transcribe/start", json={"audio_url": "/audio/nope.mp3"})
    assert response.status_code == 501
    assert "Whisper" in response.json()["detail"]


def test_transcribe_start_missing_audio_returns_404(monkeypatch) -> None:
    monkeypatch.setattr(main, "_whisper_importable", lambda: True)
    response = client.post("/api/transcribe/start", json={"audio_url": "/audio/nope.mp3"})
    assert response.status_code == 404


def test_transcribe_cancel_unknown_job_returns_404() -> None:
    response = client.post("/api/transcribe/cancel", json={"job_id": "tr_nope"})
    assert response.status_code == 404


def test_transcribe_progress_report_is_clamped(monkeypatch) -> None:
    job = {"status": "queued"}

    def fake_transcribe(path, model_size="base.en", progress=None, should_cancel=None):
        progress(-0.5)
        progress(2.0)
        return [{"en": "Hi.", "cn": ""}]

    monkeypatch.setattr(main, "transcribe_audio_to_sentences", fake_transcribe)
    main._run_transcribe_job(job, main.AUDIO_DIR / "x.mp3")
    assert job["status"] == "done"
    assert job["progress"] == 1.0
    assert job["count"] == 1


@pytest.mark.parametrize("status", ["running", "cancelled"])
def test_transcribe_job_cancel_marks_cancelled(monkeypatch, status) -> None:
    job = {"status": status, "cancel": True}

    def fake_transcribe(path, model_size="base.en", progress=None, should_cancel=None):
        raise main.TranscriptionCancelled()

    monkeypatch.setattr(main, "transcribe_audio_to_sentences", fake_transcribe)
    main._run_transcribe_job(job, main.AUDIO_DIR / "x.mp3")
    assert job["status"] == "cancelled"
    assert "停止" in job["message"]
