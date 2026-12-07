"""专注模式接口：Linux 上只回报"不支持"，档位仍然夹在 0..3。"""
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from backend.main import app  # noqa: E402


@pytest.fixture()
def client():
    with TestClient(app) as c:
        yield c
    app.state  # noqa: B018


def test_status_shape(client):
    data = client.get("/api/focus").json()
    assert data["level"] == 0
    assert data["active"] is False
    assert isinstance(data["note"], str)
    assert isinstance(data["supported"], bool)


def test_level_is_clamped(client):
    high = client.post("/api/focus", json={"level": 9}).json()
    assert high["level"] == 3
    assert high["active"] is True

    low = client.post("/api/focus", json={"level": -5}).json()
    assert low["level"] == 0
    assert low["active"] is False


def test_delete_resets(client):
    client.post("/api/focus", json={"level": 2})
    data = client.delete("/api/focus").json()
    assert data["level"] == 0
    assert data["active"] is False


def test_non_windows_says_unsupported(client):
    data = client.post("/api/focus", json={"level": 3}).json()
    if sys.platform != "win32":
        assert data["supported"] is False
        assert data["note"], "非 Windows 要如实说明只做了界面收束"
    client.delete("/api/focus")
