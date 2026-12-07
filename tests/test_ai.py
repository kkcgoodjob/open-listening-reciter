import json

from fastapi.testclient import TestClient

from backend import ai as ai_layer
from backend.main import app

client = TestClient(app)

ESSAY = (
    "Some people believe that university students should study whatever they like. "
    "Others think they should only study subjects that will be useful in the future. "
    "In my opinion, a balance is needed, and universities should provide clear information "
    "about employment prospects so that students can make an informed decision."
)


def _clear():
    client.post("/api/ai/config/clear")


def test_status_defaults_to_local():
    _clear()
    st = client.get("/api/ai/status").json()
    assert st["configured"] is False
    assert st["provider"] == "none"
    assert st["cloud_ready"] is False


def test_save_config_masks_key_and_never_echoes_it():
    _clear()
    r = client.post("/api/ai/config", json={
        "base_url": "https://api.deepseek.com/v1/",
        "model": "deepseek-chat",
        "api_key": "sk-test-1234abcd",
    }).json()
    assert r["configured"] is True
    assert r["base_url"] == "https://api.deepseek.com/v1"
    assert "api_key" not in r
    assert r["key_tail"] == "****abcd"
    st = client.get("/api/ai/status").json()
    assert st["configured"] is True
    assert st["model"] == "deepseek-chat"


def test_entitlement_reflects_ai_config():
    _clear()
    ent = client.get("/api/entitlement").json()
    assert ent["plan"] == "local"
    assert ent["features"]["writing_rule_check"] is True
    assert ent["features"]["writing_ai_review"] is False
    assert ent["upgrade"]["cloud_available"] is False

    client.post("/api/ai/config", json={"base_url": "https://x/v1", "model": "m", "api_key": "k-1234"})
    ent2 = client.get("/api/entitlement").json()
    assert ent2["features"]["writing_ai_review"] is True
    _clear()


def test_review_without_config_returns_503():
    _clear()
    res = client.post("/api/writing/review", json={"text": ESSAY, "task": "task2"})
    assert res.status_code == 503
    assert "未配置" in res.json()["detail"]


def test_review_rejects_too_short_essay():
    res = client.post("/api/writing/review", json={"text": "too short", "task": "task2"})
    assert res.status_code == 400


def test_review_parses_ai_json(monkeypatch):
    _clear()
    client.post("/api/ai/config", json={"base_url": "https://x/v1", "model": "m", "api_key": "k-1234"})

    def fake_chat(messages, temperature=0.2, timeout=45):
        assert "雅思" in messages[0]["content"]
        return json.dumps({
            "band": "6.5",
            "summary": "结构清楚，但论证略空。",
            "strengths": ["立场明确"],
            "fixes": [{"quote": "a balance is needed", "issue": "论点太笼统", "suggestion": "补一个具体场景"}],
            "next_steps": ["每个主体段加一个例子"],
        }, ensure_ascii=False)

    monkeypatch.setattr(ai_layer, "chat", fake_chat)
    data = client.post("/api/writing/review", json={"text": ESSAY, "task": "task2"}).json()
    assert data["source"] == "ai"
    assert data["band"] == 6.5
    assert data["fixes"][0]["quote"] == "a balance is needed"
    assert "AI 估计分" in data["band_note"]
    _clear()


def test_review_tolerates_fenced_json_and_bad_band(monkeypatch):
    _clear()
    client.post("/api/ai/config", json={"base_url": "https://x/v1", "model": "m", "api_key": "k-1234"})
    monkeypatch.setattr(ai_layer, "chat", lambda *a, **k: '```json\n{"band": "不是分数", "summary": "ok"}\n```')
    data = client.post("/api/writing/review", json={"text": ESSAY, "task": "task2"}).json()
    assert data["band"] is None
    assert data["summary"] == "ok"
    _clear()


def test_clear_config_removes_file():
    client.post("/api/ai/config", json={"base_url": "https://x/v1", "model": "m", "api_key": "k-1234"})
    assert ai_layer.config_path().exists()
    r = client.post("/api/ai/config/clear").json()
    assert r["configured"] is False
    assert not ai_layer.config_path().exists()
