"""可选音素评分引擎（选做组件，默认不启用）。

口径（必须和界面一致，不能吹）：
- 默认走 `builtin`：只给"这个词该念成什么音"（目标音素）+ 词级对照，界面标「音素近似」。
- 想升级成"真的听你发了什么音"，需要另外放一套声学模型到**独立目录**（默认 `data/models/phoneme/`，
  可以指到别的盘），本模块负责：
    1. 报告通道状态（torch / transformers 在不在、模型目录里有没有东西）；
    2. 把上传的录音交给模型，产出词级命中 + 目标音素对照 + 可疑词；
    3. 模型缺失时给出可执行的安装路线，绝不静默降级成"看起来像评分"的东西。

模型目录约定（放 HuggingFace 的 wav2vec2 CTC 目录即可）：
    <model_dir>/
        config.json
        preprocessor_config.json
        vocab.json
        pytorch_model.bin | model.safetensors
"""

from __future__ import annotations

import json
import os
import re
import threading
from pathlib import Path
from typing import Any, Dict, List, Optional

DEFAULT_MODEL_DIRNAME = "phoneme"

# 常见的可离线放进来的模型（体积按 fp32 估，int8 减半）
SUGGESTED_MODELS = [
    {
        "id": "wav2vec2-lv-60-espeak-cv-ft",
        "name": "wav2vec2 · 多语种音素 CTC（espeak 音素集）",
        "size_mb": 380,
        "note": "官方 OSS 许可，多语种音素输出，英语表现稳；需要自己做音素比对",
    },
    {
        "id": "wav2vec2-base-960h",
        "name": "wav2vec2 · 英文字母 CTC（960h）",
        "size_mb": 360,
        "note": "输出是字母不是音素，只能当逐字听写用，词级命中够用",
    },
]

_LOCK = threading.Lock()
_ENGINE: Optional[Dict[str, Any]] = None      # 已加载的 {proc, model, dir}
_ENGINE_DIR: str = ""
_LAST_ERROR: str = ""
_INJECTED = None                              # 单测注入的假引擎


def _model_dir(data_dir: Path, cfg: Dict[str, Any]) -> Path:
    raw = (cfg.get("phoneme_model_dir") or "").strip()
    if raw:
        return Path(raw).expanduser()
    return Path(data_dir) / "models" / DEFAULT_MODEL_DIRNAME


def _dir_state(path: Path) -> Dict[str, Any]:
    out: Dict[str, Any] = {"path": str(path), "exists": path.exists(), "weight_bytes": 0, "has_config": False}
    if not path.exists():
        return out
    cfg = path / "config.json"
    out["has_config"] = cfg.exists()
    for pattern in ("*.bin", "*.safetensors", "*.safetensors.index.json"):
        for f in path.glob(pattern):
            try:
                out["weight_bytes"] += f.stat().st_size
            except OSError:
                pass
    return out


def _deps() -> Dict[str, bool]:
    def has(name: str) -> bool:
        try:
            __import__(name)
            return True
        except Exception:
            return False

    return {"torch": has("torch"), "transformers": has("transformers"), "numpy": has("numpy")}


def status(data_dir: Path, cfg: Dict[str, Any]) -> Dict[str, Any]:
    path = _model_dir(data_dir, cfg)
    d = _dir_state(path)
    deps = _deps()
    weight_mb = round(d["weight_bytes"] / (1024 * 1024), 1)
    installed = bool(d["exists"] and d["has_config"] and d["weight_bytes"] > 20 * 1024 * 1024)
    missing: List[str] = []
    if not deps["torch"]:
        missing.append("torch")
    if not deps["transformers"]:
        missing.append("transformers")
    if not installed:
        missing.append("模型权重")
    return {
        "engine": "wav2vec2" if installed and not missing else "builtin",
        "label": "声学模型（可选）" if installed and not missing else "目标音素近似（默认）",
        "installed": installed,
        "usable": installed and not missing,
        "model_dir": str(path),
        "model_size_mb": weight_mb,
        "deps": deps,
        "missing": missing,
        "last_error": _LAST_ERROR,
        "loaded": bool(_ENGINE),
        "suggested": SUGGESTED_MODELS,
        "how_to": [
            "把模型目录放到「模型目录」里（默认 data/models/phoneme，可改到别的盘）",
            "目录里要有 config.json / preprocessor_config.json / vocab.json 和权重文件",
            "依赖 torch 与 transformers：可用「安装组件」把它们装进程序目录的 libs，不污染系统 Python",
            "装好后点「重新检测」，状态变成「可评分」即接通；没接通时仍然只用音素近似，不会假装打分",
        ],
    }


def set_dir(data_dir: Path, cfg: Dict[str, Any], path: str) -> Dict[str, Any]:
    """记录模型目录；空字符串表示回到默认位置。不搬文件、不下载。"""
    global _ENGINE, _ENGINE_DIR, _LAST_ERROR
    raw = (path or "").strip()
    target = Path(raw).expanduser() if raw else Path(data_dir) / "models" / DEFAULT_MODEL_DIRNAME
    if raw and not target.is_absolute():
        target = Path(data_dir) / raw
    if raw:
        try:
            target.mkdir(parents=True, exist_ok=True)
        except Exception as exc:  # 目录不可写就直接拒绝，别让后面报莫名的错
            raise ValueError(f"目录不可写：{type(exc).__name__}: {exc}") from exc
    with _LOCK:
        _ENGINE = None
        _ENGINE_DIR = ""
        _LAST_ERROR = ""
    return {"saved": True, "model_dir": str(target)}


def _load(path: Path) -> Dict[str, Any]:
    """按需加载模型；失败只记 last_error，不抛到接口外面。"""
    global _ENGINE, _ENGINE_DIR, _LAST_ERROR
    with _LOCK:
        if _ENGINE and _ENGINE_DIR == str(path):
            return _ENGINE
        try:
            import torch  # noqa: F401
            from transformers import AutoModelForCTC, AutoProcessor

            proc = AutoProcessor.from_pretrained(str(path), local_files_only=True)
            model = AutoModelForCTC.from_pretrained(str(path), local_files_only=True)
            model.eval()
            _ENGINE = {"proc": proc, "model": model, "dir": str(path)}
            _ENGINE_DIR = str(path)
            _LAST_ERROR = ""
        except Exception as exc:
            _ENGINE = None
            _ENGINE_DIR = ""
            _LAST_ERROR = f"{type(exc).__name__}: {exc}"
            raise
        return _ENGINE


def _read_audio(path: Path):
    """读成 16k 单声道 float32；优先 soundfile，其次 torchaudio，最后 ffmpeg 转 wav 再读。"""
    import numpy as np

    try:
        import soundfile as sf

        data, sr = sf.read(str(path), dtype="float32", always_2d=False)
    except Exception:
        try:
            import torchaudio

            wav, sr = torchaudio.load(str(path))
            data = wav.mean(dim=0).numpy()
        except Exception:
            import subprocess
            import tempfile

            with tempfile.TemporaryDirectory() as td:
                wav_path = Path(td) / "a.wav"
                subprocess.run(
                    ["ffmpeg", "-y", "-i", str(path), "-ac", "1", "-ar", "16000", str(wav_path)],
                    check=True, capture_output=True,
                )
                import soundfile as sf2

                data, sr = sf2.read(str(wav_path), dtype="float32", always_2d=False)
    if getattr(data, "ndim", 1) > 1:
        data = data.mean(axis=0)
    if sr != 16000:
        # 线性重采样够了：只用来喂 CTC，不追求高保真
        n = int(round(len(data) * 16000 / sr))
        data = np.interp(np.linspace(0, len(data) - 1, n), np.arange(len(data)), data).astype("float32")
        sr = 16000
    return data, sr


_WORD_RE = re.compile(r"[A-Za-z']+")


def _norm_words(text: str) -> List[str]:
    return [w.lower().strip("'") for w in _WORD_RE.findall(text or "")]


def _word_align(expected: List[str], heard: List[str]) -> Dict[str, Any]:
    """简单的单词级对齐：够判断"哪个词没听出来"，不做精细 forced alignment。"""
    import difflib

    sm = difflib.SequenceMatcher(a=expected, b=heard, autojunk=False)
    hits, miss, extra = 0, [], []
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            hits += i2 - i1
        elif tag == "replace":
            a, b = i2 - i1, j2 - j1
            for k in range(min(a, b)):
                miss.append({"word": expected[i1 + k], "heard": heard[j1 + k]})
            for k in range(a, b):
                extra.append(heard[j1 + k])
            for k in range(b, a):
                miss.append({"word": expected[i1 + k], "heard": ""})
        elif tag == "delete":
            for k in range(i1, i2):
                miss.append({"word": expected[k], "heard": ""})
        elif tag == "insert":
            for k in range(j1, j2):
                extra.append(heard[k])
    total = max(1, len(expected))
    return {
        "hits": hits,
        "total": len(expected),
        "accuracy": round(hits / total, 3),
        "miss": miss[:40],
        "extra": extra[:40],
    }


def score(
    audio_path: Path,
    text: str,
    focus: str = "",
    *,
    data_dir: Path,
    cfg: Dict[str, Any],
    phoneme_words: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """对一段录音做可选音素评分；未接通时返回 available=False，并说明缺什么。"""
    global _LAST_ERROR
    path = _model_dir(data_dir, cfg)
    st = status(data_dir, cfg)
    if not st["usable"]:
        return {
            "available": False,
            "engine": "builtin",
            "reason": "未接通声学模型，当前仍是「音素近似」",
            "missing": st["missing"],
            "model_dir": st["model_dir"],
            "how_to": st["how_to"][:3],
        }
    try:
        eng = _INJECTED or _load(path)
        data, sr = _read_audio(Path(audio_path))
        import torch  # numpy 由 torch / transformers 自己带，这里不需要单独 import

        inputs = eng["proc"](data, sampling_rate=sr, return_tensors="pt")
        with torch.no_grad():
            logits = eng["model"](inputs.input_values).logits
        ids = torch.argmax(logits, dim=-1)
        heard_text = eng["proc"].batch_decode(ids)[0]
        heard = _norm_words(heard_text)
        expected = _norm_words(text)
        align = _word_align(expected, heard)
        out: Dict[str, Any] = {
            "available": True,
            "engine": "wav2vec2",
            "label": "声学模型判词（近似音素）",
            "transcript": heard_text[:500],
            "words": align,
            "focus": focus[:80],
        }
        if phoneme_words:
            # 目标音素表由 phoneme.py 给，这里只负责把它和"哪些词没听出来"配起来
            suspect = {m["word"] for m in align["miss"]}
            out["phonemes"] = [
                {**w, "suspect": (w.get("word") or "").lower().strip("'") in suspect}
                for w in phoneme_words[:60]
            ]
        return out
    except Exception as exc:
        _LAST_ERROR = f"{type(exc).__name__}: {exc}"
        return {
            "available": False,
            "engine": "builtin",
            "reason": f"模型加载/推理失败：{_LAST_ERROR}",
            "missing": ["可用的模型文件"],
            "model_dir": str(path),
            "how_to": st["how_to"][:3],
        }


def dump_manifest(data_dir: Path, cfg: Dict[str, Any]) -> Dict[str, Any]:
    """给「导出诊断」用：只读的事实，不含任何音频内容。"""
    st = status(data_dir, cfg)
    return {
        "engine": st["engine"],
        "model_dir": st["model_dir"],
        "model_size_mb": st["model_size_mb"],
        "deps": st["deps"],
        "missing": st["missing"],
        "last_error": st["last_error"],
        "python": os.sys.version.split()[0],
    }


def _manifest_json(data_dir: Path, cfg: Dict[str, Any]) -> str:
    return json.dumps(dump_manifest(data_dir, cfg), ensure_ascii=False, indent=2)
