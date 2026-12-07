"""可选音素评分：没装模型就老实说没装；装了（用假引擎代跑）要能产出词级结果。"""

import sys
import types
from pathlib import Path

import pytest

from backend import phoneme_engine


def _fake_model_dir(tmp_path, with_weight=True):
    d = tmp_path / "phoneme"
    d.mkdir()
    (d / "config.json").write_text("{}", encoding="utf-8")
    if with_weight:
        f = d / "pytorch_model.bin"
        with open(f, "wb") as fh:
            fh.seek(21 * 1024 * 1024)
            fh.write(b"\0")
    return d


def test_status_defaults_to_builtin_and_says_what_is_missing(tmp_path):
    st = phoneme_engine.status(tmp_path, {})
    assert st["engine"] == "builtin"
    assert st["usable"] is False
    assert "模型权重" in st["missing"]
    # Windows 是反斜杠，别拿字符串比斜杠，直接比 Path
    assert Path(st["model_dir"]) == tmp_path / "models" / "phoneme"
    assert st["how_to"] and st["suggested"]


def test_status_detects_installed_model_dir(tmp_path):
    d = _fake_model_dir(tmp_path)
    st = phoneme_engine.status(tmp_path, {"phoneme_model_dir": str(d)})
    assert st["installed"] is True
    assert st["model_size_mb"] >= 20
    assert st["model_dir"] == str(d)


def test_set_dir_rejects_file_path(tmp_path):
    f = tmp_path / "not-a-dir"
    f.write_text("x", encoding="utf-8")
    with pytest.raises(ValueError):
        phoneme_engine.set_dir(tmp_path, {}, str(f))


def test_set_dir_accepts_writable_dir(tmp_path):
    target = tmp_path / "models" / "custom"
    out = phoneme_engine.set_dir(tmp_path, {}, str(target))
    assert out["saved"] is True and target.exists()


def test_score_without_model_never_pretends(tmp_path):
    out = phoneme_engine.score(tmp_path / "a.wav", "hello world", data_dir=tmp_path, cfg={})
    assert out["available"] is False
    assert out["engine"] == "builtin"
    assert "音素近似" in out["reason"]
    assert out["how_to"]


def test_word_align_finds_missing_and_extra():
    r = phoneme_engine._word_align(["the", "report", "was", "written"], ["the", "report", "was", "writen"])
    assert r["total"] == 4
    assert r["hits"] == 3
    assert r["miss"][0]["word"] == "written"
    r2 = phoneme_engine._word_align(["a", "b"], ["a", "b", "c"])
    assert r2["extra"] == ["c"]


def test_score_with_injected_engine_produces_words(tmp_path, monkeypatch):
    d = _fake_model_dir(tmp_path)
    cfg = {"phoneme_model_dir": str(d)}

    class Proc:
        def __call__(self, data, sampling_rate=16000, return_tensors="pt"):
            return types.SimpleNamespace(input_values=object())

        def batch_decode(self, ids):
            return ["the report was written by a former student"]

    class Model:
        def __call__(self, x):
            return types.SimpleNamespace(logits=object())

        def eval(self):
            return self

    fake_torch = types.ModuleType("torch")
    fake_torch.no_grad = lambda: __import__("contextlib").nullcontext()
    fake_torch.argmax = lambda logits, dim=-1: [1, 2, 3]
    monkeypatch.setitem(sys.modules, "torch", fake_torch)
    monkeypatch.setattr(phoneme_engine, "_deps", lambda: {"torch": True, "transformers": True, "numpy": True})
    monkeypatch.setattr(phoneme_engine, "_read_audio", lambda p: (object(), 16000))
    monkeypatch.setattr(phoneme_engine, "_INJECTED", {"proc": Proc(), "model": Model()})

    out = phoneme_engine.score(tmp_path / "a.wav", "The report was written by a former student.",
                               data_dir=tmp_path, cfg=cfg)
    assert out["available"] is True
    assert out["engine"] == "wav2vec2"
    assert out["words"]["accuracy"] == 1.0
    assert "report" in out["transcript"]
    phoneme_engine._INJECTED = None
