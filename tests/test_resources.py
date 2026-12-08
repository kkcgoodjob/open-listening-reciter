import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

import resources  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from backend.main import app  # noqa: E402

client = TestClient(app)


def test_resources_lists_only_verified_links():
    data = client.get("/api/exam/resources").json()
    urls = [it["url"] for c in data["categories"] for it in c["items"]]
    assert urls, "引用清单不能是空的"
    assert all(u.startswith("https://") for u in urls)
    # 不允许出现盗版镜像仓库：项目口径是「不提供、不链接受版权保护的真题扫描件」
    banned = ("zeeklog", "Oxford-Cambridge", "ielts-academic-platform")
    assert not any(b.lower() in u.lower() for u in urls for b in banned)
    assert "盗版" in data["note"]


def test_local_shelf_has_four_folders_with_paths():
    data = client.get("/api/exam/resources").json()
    keys = [f["key"] for f in data["local"]["folders"]]
    assert keys == ["pdf", "audio", "essays", "speaking"]
    assert all(Path(f["path"]).is_absolute() or f["path"] for f in data["local"]["folders"])
    assert data["local"]["how_to"], "要有「怎么放文件」的说明，否则用户不知道填哪"


def test_ensure_dirs_creates_folders_and_lists_files(tmp_path):
    root = resources.ensure_dirs(tmp_path)
    assert (root / "pdf").is_dir() and (root / "audio").is_dir()
    (root / "pdf" / "cambridge-12-test1.pdf").write_bytes(b"%PDF-1.4 fake")
    (root / "audio" / "cambridge-12-test1-s1.mp3").write_bytes(b"fake")
    (root / "essays" / "task2-notes.md").write_text("范文", encoding="utf-8")
    (root / "snapshot").write_text("不是这四个格子的文件，不该出现", encoding="utf-8")

    data = resources.payload(tmp_path)
    by_key = {f["key"]: f for f in data["local"]["folders"]}
    assert by_key["pdf"]["count"] == 1
    assert by_key["audio"]["files"][0]["kind"] == "audio"
    assert by_key["essays"]["count"] == 1
    assert by_key["speaking"]["count"] == 0
