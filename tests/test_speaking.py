import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

import speaking  # noqa: E402
import resources  # noqa: E402
from backend.main import app  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

client = TestClient(app)

TEXT = """Part 1
# Food
What food do you eat most often?
Do you cook at home?
# Weather
Which season do you prefer?

Part 2
Describe a place you like to spend time in
- where it is
- how often you go there
You should say:
- what you do there

Part 3
# Cities
Why do people move to big cities?
"""


def test_parse_text_splits_three_parts():
    out = speaking.parse_any(TEXT, "text")
    assert out["counts"] == {"part1": 3, "part2": 1, "part3": 1}
    assert [g["cat"] for g in out["part1"]] == ["Food", "Weather"]
    card = out["part2"][0]
    assert card["title"].startswith("Describe a place")
    assert card["bullets"] == ["where it is", "how often you go there", "what you do there"], "You should say 不该混进要点"
    assert card["id"].startswith("imp_")


def test_parse_text_without_headings_defaults_to_part1():
    out = speaking.parse_any("Do you like music?\nWhat music do you listen to?")
    assert out["counts"]["part1"] == 2
    assert out["part1"][0]["cat"], "没写分类也要给一个默认分类名，不能空着"


def test_parse_json_and_broken_json_fallback():
    raw = '{"part2":[{"title":"Describe a book","bullets":["what it was","why you liked it"]}]}'
    out = speaking.parse_any(raw, "json")
    assert out["counts"]["part2"] == 1
    assert out["part2"][0]["bullets"] == ["what it was", "why you liked it"]

    broken = speaking.parse_any('{"part1": [', "auto")
    assert any("JSON 读不了" in e for e in broken["errors"]), "auto 模式下 JSON 坏了要退回纯文本，而不是整张丢"
    assert broken["counts"]["part1"] >= 1


def test_parse_empty_text_reports_error():
    out = speaking.parse_any("", "text")
    assert out["errors"], "空文本要明确说没识别到题"
    assert out["counts"] == {"part1": 0, "part2": 0, "part3": 0}


def test_api_parse_and_empty_400():
    r = client.post("/api/speaking/parse", json={"text": TEXT})
    assert r.status_code == 200
    assert r.json()["counts"]["part1"] == 3
    assert client.post("/api/speaking/parse", json={"text": "  "}).status_code == 400


def test_import_audio_copies_and_picks_up_sibling_subtitle(tmp_path):
    data = tmp_path / "data"
    audio = data / "audio"
    resources.ensure_dirs(data)
    (data / "exam" / "audio" / "c12-test1.mp3").write_bytes(b"ID3fake")
    (data / "exam" / "audio" / "c12-test1.srt").write_text(
        "1\n00:00:01,000 --> 00:00:03,000\nHello there.\n", encoding="utf-8")

    out = resources.import_audio(data, audio, "c12-test1.mp3")
    assert out["audioUrl"].startswith("/audio/shelf_")
    assert (audio / out["filename"]).is_file(), "音频要复制进应用音频目录（不是移动）"
    assert (data / "exam" / "audio" / "c12-test1.mp3").is_file(), "书架里的原文件不能被搬走"
    assert out["subtitle"]["name"] == "c12-test1.srt"
    assert "Hello there" in out["subtitle"]["text"]
    assert out["title"] == "c12-test1"


def test_import_audio_rejects_traversal_and_non_audio(tmp_path):
    data = tmp_path / "data"
    resources.ensure_dirs(data)
    (data / "exam" / "audio" / "ok.txt").write_text("not audio", encoding="utf-8")
    try:
        resources.import_audio(data, data / "audio", "../recite.db")
        assert False, "不许跳出书架目录"
    except FileNotFoundError:
        pass
    try:
        resources.import_audio(data, data / "audio", "ok.txt")
        assert False, "非音频扩展名要拒绝"
    except ValueError:
        pass


def test_api_import_audio_404_for_missing_file():
    r = client.post("/api/exam/resources/import-audio", json={"folder": "audio", "name": "no-such-file.mp3"})
    assert r.status_code == 404
