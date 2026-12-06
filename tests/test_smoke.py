import sqlite3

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
    assert payload["version"] == "2.6.3"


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
