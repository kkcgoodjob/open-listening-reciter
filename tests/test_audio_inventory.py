import json
import sqlite3
import time

from fastapi.testclient import TestClient

from backend.main import AUDIO_DIR, DB_PATH, app

client = TestClient(app)


def _save_state(passages):
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            "INSERT INTO kv_store (key, value, updated_at) VALUES ('app_state', ?, ?) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (json.dumps({"customPassages": passages}, ensure_ascii=False), time.time()),
        )
        conn.commit()


def _read_state():
    with sqlite3.connect(DB_PATH) as conn:
        row = conn.execute("SELECT value FROM kv_store WHERE key = 'app_state'").fetchone()
    return json.loads(row[0]) if row else None


def test_inventory_flags_orphans_and_missing_files():
    old = _read_state()
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    orphan = AUDIO_DIR / "unit_orphan.mp3"
    orphan.write_bytes(b"x" * 32)
    try:
        _save_state([
            {"id": "p_ok", "title": "有音频的", "audioUrl": f"/audio/{orphan.name}", "sentences": []},
            {"id": "p_gone", "title": "音频丢了的", "audioUrl": "/audio/unit_missing_file.mp3", "sentences": []},
        ])
        data = client.get("/api/audio/inventory").json()
        names = {f["name"]: f for f in data["files"]}
        assert orphan.name in names
        assert names[orphan.name]["orphan"] is False
        assert names[orphan.name]["refs"][0]["pid"] == "p_ok"
        assert any(m["name"] == "unit_missing_file.mp3" and m["refs"][0]["pid"] == "p_gone" for m in data["missing"])
        assert data["total_bytes"] >= 32
    finally:
        orphan.unlink(missing_ok=True)
        if old is None:
            with sqlite3.connect(DB_PATH) as conn:
                conn.execute("DELETE FROM kv_store WHERE key = 'app_state'")
                conn.commit()
        else:
            with sqlite3.connect(DB_PATH) as conn:
                conn.execute("UPDATE kv_store SET value = ? WHERE key = 'app_state'",
                             (json.dumps(old, ensure_ascii=False),))
                conn.commit()


def test_prune_deletes_only_selected_or_orphans():
    old = _read_state()
    keep = AUDIO_DIR / "unit_keep.mp3"
    orphan = AUDIO_DIR / "unit_orphan2.mp3"
    keep.write_bytes(b"k" * 8)
    orphan.write_bytes(b"o" * 8)
    try:
        _save_state([{"id": "p_keep", "title": "在用", "audioUrl": f"/audio/{keep.name}", "sentences": []}])
        # 只勾选一个文件
        res = client.post("/api/audio/prune", json={"names": [orphan.name]}).json()
        assert orphan.name in res["deleted"]
        assert keep.exists()
        # 清理无引用
        orphan.write_bytes(b"o" * 8)
        res2 = client.post("/api/audio/prune", json={"orphans_only": True}).json()
        assert orphan.name in res2["deleted"]
        assert keep.exists(), "被篇目引用的文件不能当成无引用清掉"
    finally:
        keep.unlink(missing_ok=True)
        orphan.unlink(missing_ok=True)
        if old is None:
            with sqlite3.connect(DB_PATH) as conn:
                conn.execute("DELETE FROM kv_store WHERE key = 'app_state'")
                conn.commit()
        else:
            with sqlite3.connect(DB_PATH) as conn:
                conn.execute("UPDATE kv_store SET value = ? WHERE key = 'app_state'",
                             (json.dumps(old, ensure_ascii=False),))
                conn.commit()


def test_prune_respects_keep_days():
    old = _read_state()
    fresh = AUDIO_DIR / "unit_fresh.mp3"
    stale = AUDIO_DIR / "unit_stale.mp3"
    fresh.write_bytes(b"f" * 8)
    stale.write_bytes(b"s" * 8)
    try:
        old_time = time.time() - 40 * 86400
        import os
        os.utime(stale, (old_time, old_time))
        _save_state([])
        res = client.post("/api/audio/prune", json={"orphans_only": True, "older_than_days": 30}).json()
        assert stale.name in res["deleted"], "超过 30 天的无引用文件应被清掉"
        assert fresh.exists(), "新文件在保留期内不能删"
    finally:
        fresh.unlink(missing_ok=True)
        stale.unlink(missing_ok=True)
        if old is None:
            with sqlite3.connect(DB_PATH) as conn:
                conn.execute("DELETE FROM kv_store WHERE key = 'app_state'")
                conn.commit()
        else:
            with sqlite3.connect(DB_PATH) as conn:
                conn.execute("UPDATE kv_store SET value = ? WHERE key = 'app_state'",
                             (json.dumps(old, ensure_ascii=False),))
                conn.commit()
