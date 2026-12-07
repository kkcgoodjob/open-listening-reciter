"""Anki 媒体包导出：没有音频也要能出一份能用的 tsv。"""

import io
import math
import struct
import wave
import zipfile

from fastapi.testclient import TestClient

from backend.main import AUDIO_DIR, app

client = TestClient(app)


def test_export_without_audio_still_gives_tsv():
    r = client.post(
        "/api/anki/export",
        json={
            "name": "unit_anki",
            "cards": [
                {"en": "The government should invest more money.", "cn": "政府应该多投钱。", "title": "P1 第 2 句"},
                {"en": "It is difficult to measure the impact.", "cn": "", "title": "P1 第 3 句"},
            ],
        },
    )
    assert r.status_code == 200
    assert r.headers["content-type"] == "application/zip"
    zf = zipfile.ZipFile(io.BytesIO(r.content))
    names = zf.namelist()
    assert "cards.tsv" in names and "README.txt" in names
    tsv = zf.read("cards.tsv").decode("utf-8")
    lines = [ln for ln in tsv.strip().split("\n") if ln]
    assert len(lines) == 2
    assert "\t" in lines[0], "必须是 Tab 分隔"
    assert "The government should invest more money." in lines[0]
    assert "政府应该多投钱" in lines[0]
    assert "(无中文翻译)" in lines[1]
    assert not any(n.startswith("media/") for n in names), "没给音频就不该有 media"


def test_export_rejects_empty():
    r = client.post("/api/anki/export", json={"cards": [{"en": "   "}]})
    assert r.status_code == 400


def _tone_wav(name: str, seconds: int = 6) -> str:
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    path = AUDIO_DIR / name
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(16000)
        w.writeframes(b"".join(
            struct.pack("<h", int(12000 * math.sin(2 * math.pi * 440 * i / 16000)))
            for i in range(16000 * seconds)
        ))
    return name


def test_export_with_audio_cuts_wav_clip():
    name = _tone_wav("unit_anki_tone.wav")
    r = client.post(
        "/api/anki/export",
        json={
            "audio": name,
            "name": "unit_anki_audio",
            "cards": [{"en": "It is difficult to measure the impact.", "cn": "很难衡量影响。", "start": 1.0, "end": 2.5}],
        },
    )
    assert r.status_code == 200
    zf = zipfile.ZipFile(io.BytesIO(r.content))
    media = [n for n in zf.namelist() if n.startswith("media/")]
    assert len(media) == 1, media
    tsv = zf.read("cards.tsv").decode("utf-8")
    clip_name = media[0].split("/")[-1]
    assert f"[sound:{clip_name}]" in tsv, "卡片上要挂 [sound:] 才能在 Anki 里响"
    data = zf.read(media[0])
    with wave.open(io.BytesIO(data)) as w:
        dur = w.getnframes() / w.getframerate()
        assert w.getnchannels() == 1 and w.getframerate() == 16000
    assert 1.3 <= dur <= 1.8, dur
