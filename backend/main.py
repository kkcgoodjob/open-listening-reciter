import asyncio
import hashlib
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import threading
import time
import zipfile
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

# ---------------------------------------------------------------------------
# IMPORTANT: HuggingFace endpoint must be configured BEFORE faster_whisper /
# huggingface_hub is imported, because huggingface_hub reads HF_ENDPOINT into a
# module-level constant at import time. Setting it later has no effect at all.
# ---------------------------------------------------------------------------
if not os.environ.get("HF_ENDPOINT"):
    os.environ["HF_ENDPOINT"] = os.environ.get("IELTS_HF_ENDPOINT", "https://hf-mirror.com")
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

import feedparser
import httpx
from bs4 import BeautifulSoup
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool

try:  # 作为包导入（pytest）与直接跑 main.py 两种入口都要能用
    import ai as ai_layer
    from exam import parse_any as exam_parse_any, template_payload as exam_template_payload
    from phoneme import sentence_report as phoneme_sentence_report, word_info as phoneme_word_info
    import composer as composer_layer
    import mailer as mail_layer
    import pdf_notes as pdf_layer
    import phoneme_engine as phoneme_engine_layer
    import resources as resources_layer
    import speaking as speaking_layer
except ImportError:  # pragma: no cover
    from backend import ai as ai_layer
    from backend import composer as composer_layer
    from backend import resources as resources_layer
    from backend import speaking as speaking_layer
    from backend import mailer as mail_layer
    from backend import pdf_notes as pdf_layer
    from backend import phoneme_engine as phoneme_engine_layer
    from backend.exam import parse_any as exam_parse_any, template_payload as exam_template_payload
    from backend.phoneme import sentence_report as phoneme_sentence_report, word_info as phoneme_word_info

# 打包成 exe 后：数据/配置放在 exe 同级目录，前端静态资源在 PyInstaller 解包目录里
if getattr(sys, "frozen", False):
    BUNDLE_DIR = Path(getattr(sys, "_MEIPASS", Path(sys.executable).resolve().parent))
    BASE_DIR = Path(sys.executable).resolve().parent
else:
    BUNDLE_DIR = Path(__file__).resolve().parent.parent
    BASE_DIR = BUNDLE_DIR
STATIC_DIR = BUNDLE_DIR / "static"
STATIC_INDEX = STATIC_DIR / "index.html"

# ---------------------------------------------------------------------------
# 数据目录可配置：优先级 IELTS_DATA_DIR 环境变量 > config.json 的 data_dir > 默认 data/
# 只改目录不影响已有库：启动时如果新目录里没有 recite.db，就把旧库和音频搬过去。
# ---------------------------------------------------------------------------
CONFIG_PATH = BASE_DIR / "config.json"
DEFAULT_DATA_DIR = BASE_DIR / "data"


def _read_config() -> Dict[str, Any]:
    try:
        return json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    except Exception:
        return {}


def _write_config(patch: Dict[str, Any]) -> Dict[str, Any]:
    cfg = _read_config()
    cfg.update(patch)
    CONFIG_PATH.write_text(json.dumps(cfg, ensure_ascii=False, indent=2), encoding="utf-8")
    return cfg


# ---------------------------------------------------------------------------
# 网络：代理识别
# Python 只认 HTTP_PROXY/HTTPS_PROXY 环境变量，不认 Windows 的「系统代理」设置。
# 所以你开了 Clash 但程序照样直连超时。这里显式读注册表 + 探测本机常见端口，
# 再把它显式传给 httpx；设置面板可以手动改（config.json 的 proxy_mode/proxy_url）。
# ---------------------------------------------------------------------------
COMMON_PROXY_PORTS = (7897, 7890, 10809, 10808, 1080, 8889)


def _env_proxy() -> str:
    for key in ("HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"):
        val = (os.environ.get(key) or "").strip()
        if val and not val.startswith("socks"):  # httpx 走 socks 需要额外依赖，先只认 http
            return val if val.startswith("http") else "http://" + val
    return ""


def _registry_proxy() -> str:
    """读 Windows「系统代理」（IE/Clash 开的那个），非 Windows 返回空。"""
    if os.name != "nt":
        return ""
    try:
        import winreg

        key = winreg.OpenKey(
            winreg.HKEY_CURRENT_USER,
            r"Software\Microsoft\Windows\CurrentVersion\Internet Settings",
        )
        enabled, _ = winreg.QueryValueEx(key, "ProxyEnable")
        if not enabled:
            return ""
        server, _ = winreg.QueryValueEx(key, "ProxyServer")
        server = str(server or "").strip()
        if not server:
            return ""
        if "=" in server:  # http=127.0.0.1:7890;https=127.0.0.1:7890
            parts = dict(p.split("=", 1) for p in server.split(";") if "=" in p)
            server = parts.get("https") or parts.get("http") or ""
        if not server:
            return ""
        return server if server.startswith("http") else "http://" + server
    except Exception:
        return ""


def _port_alive(proxy_url: str, timeout: float = 1.2) -> bool:
    """TCP 三次握手，判断代理端口是不是真有人在听。"""
    try:
        parsed = urlparse(proxy_url if "://" in proxy_url else "http://" + proxy_url)
        host = parsed.hostname or "127.0.0.1"
        port = parsed.port or 80
        import socket

        with socket.create_connection((host, port), timeout=timeout):
            return True
    except Exception:
        return False


def _proxy_candidates() -> List[Dict[str, str]]:
    out: List[Dict[str, str]] = []
    env = _env_proxy()
    if env:
        out.append({"url": env, "source": "环境变量"})
    reg = _registry_proxy()
    if reg and reg != env:
        out.append({"url": reg, "source": "系统代理"})
    for port in COMMON_PROXY_PORTS:
        cand = f"http://127.0.0.1:{port}"
        if all(c["url"] != cand for c in out):
            out.append({"url": cand, "source": f"本机端口 {port}"})
    return out


def _resolve_proxy() -> Dict[str, str]:
    """返回 {"url": ..., "source": ...}；直连时 url 为空。"""
    cfg = _read_config()
    mode = (cfg.get("proxy_mode") or "auto").strip().lower()
    if mode == "off":
        return {"url": "", "source": "已关闭（设置里手动关的）"}
    if mode == "manual":
        url = (cfg.get("proxy_url") or "").strip()
        if url and not url.startswith("http"):
            url = "http://" + url
        return {"url": url, "source": "设置里手填"}
    for cand in _proxy_candidates():
        if _port_alive(cand["url"]):
            return cand
    return {"url": "", "source": "未发现可用代理（走直连）"}


def _http_client(timeout: float = 12.0, follow_redirects: bool = False,
                 use_proxy: bool = True) -> httpx.AsyncClient:
    """所有外网请求统一走这里；国内源用 use_proxy=False，免得被挂掉的节点带死。"""
    proxy = _resolve_proxy()["url"] if use_proxy else ""
    kwargs: Dict[str, Any] = {
        "timeout": timeout,
        "follow_redirects": follow_redirects,
        "headers": HEADERS,
        "trust_env": False,
    }
    if proxy:
        try:
            return httpx.AsyncClient(proxy=proxy, **kwargs)
        except TypeError:  # httpx < 0.26 用 proxies
            return httpx.AsyncClient(proxies=proxy, **kwargs)
    return httpx.AsyncClient(**kwargs)


def _resolve_data_dir() -> Path:
    raw = os.environ.get("IELTS_DATA_DIR") or _read_config().get("data_dir") or ""
    if not raw:
        return DEFAULT_DATA_DIR
    p = Path(str(raw)).expanduser()
    return p if p.is_absolute() else (BASE_DIR / p)


def _seed_new_data_dir(target: Path) -> None:
    """切换缓存位置时把旧的进度库和音频一并搬过去，避免"换了目录进度归零"。"""
    if target == DEFAULT_DATA_DIR or not target.exists():
        return
    old_db = DEFAULT_DATA_DIR / "recite.db"
    if old_db.exists() and not (target / "recite.db").exists():
        try:
            target.mkdir(parents=True, exist_ok=True)
            shutil.copy2(old_db, target / "recite.db")
        except Exception:
            pass
    old_audio = DEFAULT_DATA_DIR / "audio"
    new_audio = target / "audio"
    if old_audio.exists() and not new_audio.exists():
        try:
            shutil.copytree(old_audio, new_audio)
        except Exception:
            pass


DATA_DIR = _resolve_data_dir()
_seed_new_data_dir(DATA_DIR)
ai_layer.configure(DATA_DIR)
AUDIO_DIR = DATA_DIR / "audio"
EXPORT_DIR = DATA_DIR / "exports"
MODELS_DIR = DATA_DIR / "models"
DB_PATH = DATA_DIR / "recite.db"

for _d in (DATA_DIR, AUDIO_DIR, MODELS_DIR):
    _d.mkdir(parents=True, exist_ok=True)

# 可选组件（faster-whisper 等）装在程序目录下的 libs，跟缓存目录解耦：
# 换缓存盘不会把已装好的组件一起搬走
LIBS_DIR = BASE_DIR / "libs"
WHEELS_DIR = BASE_DIR / "wheels"  # 可选离线组件包（*.whl），有就离线装


def _ensure_libs_on_path() -> Path:
    if LIBS_DIR.exists():
        if str(LIBS_DIR) not in sys.path:
            # 追加而不是插到最前：组件自带的依赖不能盖过程序内置的版本
            sys.path.append(str(LIBS_DIR))
        for p in [LIBS_DIR, *[q for q in LIBS_DIR.rglob("*") if q.is_dir() and any(q.glob("*.dll"))]]:
            try:
                os.add_dll_directory(str(p))
            except Exception:
                pass
    return LIBS_DIR


_ensure_libs_on_path()

app = FastAPI(title="Open Listening Reciter", version="3.31.1")

# Only the local page itself may talk to this API. A wildcard here lets any
# website you happen to visit use this local server for SSRF or read your notes.
ALLOWED_ORIGINS = [
    "http://127.0.0.1:8000",
    "http://localhost:8000",
    "http://127.0.0.1:8010",
    "http://localhost:8010",
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

# 专注模式的系统级执行器：Windows 上做锁窗与快捷键拦截，其他平台只回报"不支持"。
# 打包时若没被收集，退化成"仅应用内专注"，不能让整个服务起不来。
sys.path.insert(0, str(BASE_DIR))
try:  # noqa: E402
    import focus_guard
except Exception:  # pragma: no cover
    class _FocusGuardStub:
        @staticmethod
        def status():
            return {"level": 0, "supported": False, "active": False,
                    "since": 0, "note": "系统级专注组件未打包进当前版本", "maxDeepSeconds": 0}

        @staticmethod
        def apply(level, title=""):
            out = _FocusGuardStub.status()
            out["level"] = max(0, min(3, int(level or 0)))
            out["active"] = out["level"] >= 1
            return out

        @staticmethod
        def stop(reason=""):
            return _FocusGuardStub.status()

    focus_guard = _FocusGuardStub()


OFFICIAL_SOURCES = [
    # ---------- 电影美剧 ----------
    {
        "id": "rewatchables",
        "name": "The Rewatchables",
        "category": "电影美剧",
        "description": "The Ringer 出品 · 每期重看一部电影，聊导演手法与名场面",
        "rss_url": "https://feeds.megaphone.fm/the-rewatchables",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 96,
    },
    {
        "id": "big_picture",
        "name": "The Big Picture",
        "category": "电影美剧",
        "description": "影评人圆桌 · 颁奖季、类型片与产业深度讨论",
        "rss_url": "https://feeds.megaphone.fm/the-big-picture",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 154,
    },
    {
        "id": "pchh",
        "name": "Pop Culture Happy Hour",
        "category": "电影美剧",
        "description": "NPR 流行文化圆桌 · 语速适中、观点密集，适合精听",
        "rss_url": "https://feeds.npr.org/510282/podcast.xml",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 23,
    },
    {
        "id": "hdtgm",
        "name": "How Did This Get Made?",
        "category": "电影美剧",
        "description": "吐槽烂片 · 口语与俚语密度高，练真实语感",
        "rss_url": "https://feeds.simplecast.com/Ao0C24M8",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 44,
    },
    {
        "id": "cinema_therapy",
        "name": "Cinema Therapy",
        "category": "电影美剧",
        "description": "心理咨询师 + 导演拆解电影里的心理议题",
        "rss_url": "https://feeds.simplecast.com/l2i9YnTd",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 56,
    },
    # ---------- 名人访谈 / TED ----------
    {
        "id": "how_i_built_this",
        "name": "How I Built This",
        "category": "名人访谈 / TED",
        "description": "创始人访谈 · 叙事结构极清晰，学讲故事的首选",
        "rss_url": "https://feeds.megaphone.fm/VMP2035168248",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 57,
    },
    {
        "id": "fresh_air",
        "name": "Fresh Air (NPR)",
        "category": "名人访谈 / TED",
        "description": "NPR 老牌访谈 · 提问设计值得直接模仿",
        "rss_url": "https://feeds.npr.org/381444908/podcast.xml",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 48,
    },
    {
        "id": "ted_radio_hour",
        "name": "TED Radio Hour",
        "category": "名人访谈 / TED",
        "description": "TED 演讲主题串联 · 练观点与论述（TED 官方 Daily 源在国内不可达，用这版替代）",
        "rss_url": "https://feeds.npr.org/510298/podcast.xml",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 48,
    },
    {
        "id": "no_stupid_questions",
        "name": "No Stupid Questions",
        "category": "名人访谈 / TED",
        "description": "心理学家 Angela Duckworth 问答 · 句子短、逻辑清楚",
        "rss_url": "https://feeds.simplecast.com/dfh_verV",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 40,
    },
    {
        "id": "my_unsung_hero",
        "name": "My Unsung Hero",
        "category": "名人访谈 / TED",
        "description": "Hidden Brain 团队短篇 · 每集 5–10 分钟，通勤精听刚好",
        "rss_url": "https://feeds.simplecast.com/_EGvSe3D",
        "accent": "en-US",
        "level": "初级",
        "avg_mb": 12,
    },
    # ---------- 科技心理科普 ----------
    {
        "id": "hidden_brain",
        "name": "Hidden Brain",
        "category": "科技心理科普",
        "description": "心理学与人类行为深度叙事 · 故事感强、听感上瘾",
        "rss_url": "https://feeds.simplecast.com/kwWc0lhf",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 45,
    },
    {
        "id": "freakonomics",
        "name": "Freakonomics Radio",
        "category": "科技心理科普",
        "description": "经济学思维看日常 · 雅思写作论证素材库",
        "rss_url": "https://feeds.simplecast.com/Y8lFbOT4",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 56,
    },
    {
        "id": "science_vs",
        "name": "Science Vs",
        "category": "科技心理科普",
        "description": "用证据拆解流行说法 · 高频出现研究、数据类表达",
        "rss_url": "https://feeds.megaphone.fm/sciencevs",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 41,
    },
    {
        "id": "radiolab",
        "name": "Radiolab",
        "category": "科技心理科普",
        "description": "声音设计教科书级 · 练长句与修辞",
        "rss_url": "https://feeds.simplecast.com/EmVW7VGp",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 55,
    },
    {
        "id": "ologies",
        "name": "Ologies",
        "category": "科技心理科普",
        "description": "每期聊一门学科 · 学术词汇多，适合冲 7+",
        "rss_url": "https://feeds.simplecast.com/FO6kxYGj",
        "accent": "en-US",
        "level": "高阶",
        "avg_mb": 85,
    },
    # ---------- 有趣的雅思口语 ----------
    {
        "id": "ielts_energy",
        "name": "IELTS Energy English 7+",
        "category": "有趣的雅思口语",
        "description": "三位前雅思考官 · 直接讲评分标准与高分表达，最对口",
        "rss_url": "https://feeds.megaphone.fm/ALLE4310393056",
        "accent": "en-US",
        "level": "雅思 6.5–7+",
        "avg_mb": 35,
    },
    {
        "id": "all_ears_english",
        "name": "All Ears English",
        "category": "有趣的雅思口语",
        "description": "两个美国老师聊地道说法 · 每集一个连接词/短语",
        "rss_url": "https://feeds.megaphone.fm/allearsenglish",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 35,
    },
    {
        "id": "espresso_english",
        "name": "Espresso English",
        "category": "有趣的雅思口语",
        "description": "2 分钟一个知识点 · 最短最轻，碎片时间专用",
        "rss_url": "https://rss.libsyn.com/shows/56803/destinations/212704.xml",
        "accent": "en-US",
        "level": "初级",
        "avg_mb": 2,
    },
    {
        "id": "influency",
        "name": "The InFluency Podcast",
        "category": "有趣的雅思口语",
        "description": "发音与流利度专项 · 连读、重音、语调拆得很细",
        "rss_url": "https://rss.libsyn.com/shows/529522/destinations/4554797.xml",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 13,
    },
    # ---------- 需要代理才连得上（保留在列表里，方便有代理时使用） ----------
    {
        "id": "bbc_6min",
        "name": "BBC 6 Minute English",
        "category": "官方实时音频",
        "description": "6 分钟地道英音对话 + 官方网页文稿（国内直连超时，需代理）",
        "rss_url": "https://podcasts.files.bbci.co.uk/p02pc9tn.rss",
        "accent": "en-GB",
        "level": "雅思 6.0–6.5",
        "avg_mb": 6,
        "requires_proxy": True,
    },
    {
        "id": "ted_daily",
        "name": "TED Talks Daily",
        "category": "官方实时音频",
        "description": "每日 TED 演讲（acast 托管，国内直连超时，需代理）",
        "rss_url": "https://feeds.acast.com/public/shows/67587e77c705e441797aff96",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 30,
        "requires_proxy": True,
    },
]

CATEGORY_ORDER = ["电影美剧", "名人访谈 / TED", "科技心理科普", "有趣的雅思口语", "官方实时音频"]

HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; IELTSReciteStudio/2.1; +http://127.0.0.1:8000)"
}

MAX_UPLOAD_BYTES = int(os.environ.get("IELTS_MAX_UPLOAD_MB", "300")) * 1024 * 1024
MAX_DOWNLOAD_BYTES = int(os.environ.get("IELTS_MAX_DOWNLOAD_MB", "400")) * 1024 * 1024
ALLOWED_MODELS = {"tiny.en", "base.en", "small.en"}

# Cache loaded Whisper models in memory so subsequent transcriptions are fast
_WHISPER_CACHE: Dict[str, Any] = {}


def init_db() -> None:
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS kv_store (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at REAL NOT NULL
            )
            """
        )
        # 词典缓存：查一次存一次，断网也能回看
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS dict_cache (
                word TEXT PRIMARY KEY,
                payload TEXT NOT NULL,
                source TEXT NOT NULL,
                ts REAL NOT NULL
            )
            """
        )
        # 生词本 + 复习状态（SM-2）
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS vocab (
                word TEXT PRIMARY KEY,
                phonetic TEXT,
                meaning TEXT,
                zipf REAL,
                source_pid TEXT,
                source_idx INTEGER,
                source_text TEXT,
                added_at REAL NOT NULL,
                due REAL NOT NULL,
                interval REAL NOT NULL DEFAULT 0,
                ease REAL NOT NULL DEFAULT 2.5,
                reps INTEGER NOT NULL DEFAULT 0,
                lapses INTEGER NOT NULL DEFAULT 0,
                last_grade INTEGER,
                last_reviewed REAL
            )
            """
        )
        # 整句翻译缓存：同一句话只翻一次，复习时不再联网
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS trans_cache (
                src TEXT PRIMARY KEY,
                zh TEXT NOT NULL,
                provider TEXT NOT NULL,
                ts REAL NOT NULL
            )
            """
        )
        conn.commit()


init_db()


# ---------------------------------------------------------------------------
# Sentence splitting
# ---------------------------------------------------------------------------
_PROTECTED_DOT = "\u0001"  # placeholder so a "safe" dot never triggers a split

# Abbreviations whose trailing dot is not a sentence boundary
_ABBREV = (
    "mr|mrs|ms|mx|dr|prof|sr|jr|st|mt|vs|etc|inc|ltd|co|corp|dept|univ|fig|approx|"
    "est|al|vol|pp|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec"
)


def _protect_multi_dot_token(match: "re.Match[str]") -> str:
    """U.S. / e.g. / a.m. -- protect every dot, unless it actually ends a sentence."""
    token = match.group(0)
    rest = match.string[match.end():].lstrip()
    next_ch = rest[:1]
    ends_sentence = bool(next_ch) and (next_ch.isupper() or next_ch in "\"\u201c\u2018(")
    if ends_sentence and token.endswith("."):
        return token[:-1].replace(".", _PROTECTED_DOT) + "."
    return token.replace(".", _PROTECTED_DOT)


MIN_SENTENCE_WORDS = 5


def merge_short_sentences(items: List[Dict[str, Any]], min_words: int = MIN_SENTENCE_WORDS) -> List[Dict[str, Any]]:
    """把不足 min_words 个词的句子并进相邻句（默认 5 词）。

    理由：像 "Really?" "Yes." "For example." 这种碎片单独成句既没法练也占位置，
    合并只会让一句变长一点，不会改变原文措辞。第一句太短就并到后一句；
    整篇只有一句时不合并，避免把唯一的内容并没了。
    """
    if not items:
        return []
    out: List[Dict[str, Any]] = []
    for item in items:
        words = len((item.get("en") or "").split())
        if out and words < min_words:
            out[-1]["en"] = (out[-1]["en"].rstrip() + " " + item["en"].lstrip()).strip()
            for k in ("end", "word_end"):   # 段级与词级两种字段都跟着延到新句尾
                if item.get(k) is not None:
                    out[-1][k] = item[k]
            continue
        if words < min_words and len(items) > 1 and not out:
            # 第一句太短：先留着，等第二句进来时并进去（下面统一处理）
            out.append(dict(item))
            continue
        out.append(dict(item))
    # 第一句仍然太短且有多句：把第一句并到第二句
    if len(out) > 1:
        first_words = len(out[0]["en"].split())
        if first_words < min_words:
            head = out.pop(0)
            out[0]["en"] = (head["en"].rstrip() + " " + out[0]["en"].lstrip()).strip()
            for k in ("start", "word_start"):
                if head.get(k) is not None:
                    out[0][k] = head[k]
    return out


def split_into_sentences(text: str) -> List[Dict[str, Any]]:
    """Split English text into sentences without cutting 6.5 / U.S. / e.g. apart."""
    cleaned = re.sub(r"\s+", " ", text or "").strip()
    if not cleaned:
        return []

    protected = re.sub(r"(?<=\d)\.(?=\d)", _PROTECTED_DOT, cleaned)          # 6.5, 3.2%
    protected = re.sub(r"(?<=\d)\.(?=\d{3}\b)", _PROTECTED_DOT, protected)   # 1.299,99
    protected = re.sub(r"\b(?:[A-Za-z]\.){2,}", _protect_multi_dot_token, protected)
    protected = re.sub(rf"\b(?:{_ABBREV})\.", lambda m: m.group(0)[:-1] + _PROTECTED_DOT, protected, flags=re.I)
    protected = re.sub(r"\bNo\.(?=\s*\d)", "No" + _PROTECTED_DOT, protected)  # No. 5
    protected = re.sub(r"\.{2,}", "\u2026", protected)                        # ... is not a boundary

    raw_parts = re.findall(r"[^.!?]+[.!?]+|[^.!?]+$", protected)
    sentences: List[Dict[str, Any]] = []
    for part in raw_parts:
        s = part.strip().replace(_PROTECTED_DOT, ".").strip()
        if len(s) > 1:
            sentences.append({"en": s, "cn": "", "start": None, "end": None})
    return merge_short_sentences(sentences)


def merge_segments_into_sentences(items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Whisper returns short phrases; glue them back into sentence-sized units."""
    merged: List[Dict[str, Any]] = []
    buf: List[Dict[str, Any]] = []
    for item in items:
        buf.append(item)
        text = " ".join(x["en"] for x in buf).strip()
        finished = bool(re.search(r"[.!?][\"'\u201d\u2019)]?$", text)) or len(text) > 220
        if finished:
            merged.append(
                {"en": text, "cn": "", "start": buf[0]["start"], "end": buf[-1]["end"]}
            )
            buf = []
    if buf:
        text = " ".join(x["en"] for x in buf).strip()
        merged.append({"en": text, "cn": "", "start": buf[0]["start"], "end": buf[-1]["end"]})
    return merge_short_sentences(merged)


# ---------------------------------------------------------------------------
# RSS / webpage helpers
# ---------------------------------------------------------------------------
def extract_audio_url(entry: Any) -> Optional[str]:
    for enc in entry.get("enclosures", []) or []:
        href = enc.get("href") or enc.get("url")
        if href and ("audio" in (enc.get("type") or "") or ".mp3" in href.lower() or ".m4a" in href.lower()):
            return href
    for link in entry.get("links", []) or []:
        if link.get("rel") == "enclosure" and link.get("href"):
            return link.get("href")
    return None


def extract_webpage_link(entry: Any) -> Optional[str]:
    summary = entry.get("summary") or ""
    bbc_match = re.search(r"https?://www\.bbc\.co\.uk/learningenglish/[^\s\"'<>]+", summary)
    if bbc_match:
        return bbc_match.group(0).rstrip(".,)")
    return entry.get("link")


async def try_scrape_transcript(page_url: str) -> str:
    if not page_url or not page_url.startswith(("http://", "https://")):
        return ""
    try:
        async with _http_client(timeout=15.0, follow_redirects=True) as client:
            resp = await client.get(page_url)
            if resp.status_code != 200:
                return ""
            soup = BeautifulSoup(resp.text, "html.parser")
            for tag in soup(["script", "style", "nav", "footer", "header"]):
                tag.decompose()
            transcript_candidates = []
            for heading in soup.find_all(["h2", "h3", "h4"]):
                if "transcript" in heading.get_text(" ", strip=True).lower():
                    parent = heading.parent
                    if parent:
                        for p in parent.find_all("p"):
                            txt = p.get_text(" ", strip=True)
                            if len(txt) > 25:
                                transcript_candidates.append(txt)
                    break
            if transcript_candidates:
                return "\n".join(transcript_candidates[:60])
            article = soup.find("article") or soup.find("main") or soup.body
            if article:
                paras = [
                    p.get_text(" ", strip=True)
                    for p in article.find_all("p")
                    if len(p.get_text(" ", strip=True)) > 40
                ]
                return "\n".join(paras[:25])
    except Exception:
        return ""
    return ""


# ---------------------------------------------------------------------------
# Local Whisper (optional)
# ---------------------------------------------------------------------------
def get_whisper_model(model_size: str = "base.en") -> Any:
    size = model_size if model_size in ALLOWED_MODELS else "base.en"
    if size in _WHISPER_CACHE:
        return _WHISPER_CACHE[size]

    try:
        from faster_whisper import WhisperModel  # type: ignore
    except ImportError as exc:
        if getattr(sys, "frozen", False):
            raise RuntimeError(
                "当前是打包版，本身不含本地 Whisper（为了把体积压到 35MB）。"
                "需要逐句时间轴，请改用源码版 start.bat 运行，或导入时选择带网页文字稿的来源。"
            ) from exc
        raise RuntimeError(
            "尚未安装 faster-whisper。请在项目目录运行："
            ".venv\\Scripts\\python.exe -m pip install -r requirements-whisper.txt"
        ) from exc

    # 1) reuse a model already sitting in data/models, 2) otherwise download
    # (HF_ENDPOINT already points at the mirror for mainland networks).
    try:
        model = WhisperModel(
            size, device="cpu", compute_type="int8", download_root=str(MODELS_DIR), local_files_only=True
        )
    except Exception:
        stop_model = threading.Event()
        threading.Thread(target=_watch_model_progress, args=(size, stop_model), daemon=True).start()
        try:
            model = WhisperModel(size, device="cpu", compute_type="int8", download_root=str(MODELS_DIR))
        except Exception as exc:
            raise RuntimeError(
                f"Whisper 模型 {size} 加载失败（当前下载源：{os.environ.get('HF_ENDPOINT')}）。"
                f"请检查网络，或手动把模型放到 {MODELS_DIR}。原始错误：{type(exc).__name__}: {exc}"
            ) from exc
        finally:
            stop_model.set()
            _MODEL_JOB.update(running=False, progress=1.0, message=f"模型 {size} 已就绪")

    _WHISPER_CACHE[size] = model
    return model


def _ensure_whisper_deps() -> None:
    """faster-whisper 会调用 av.open(..., metadata_errors=...)，而 PyAV 19 删掉了该参数。

    不拦下来的话，报错是 `TypeError: open() got an unexpected keyword argument
    'metadata_errors'`，完全看不出该动哪个包，这里换成能直接照做的提示。
    """
    try:
        import av  # type: ignore
    except Exception:
        return
    if "metadata_errors" in (av.open.__doc__ or ""):
        return
    raise RuntimeError(
        f"PyAV {av.__version__} 与 faster-whisper 不兼容（av.open 已不接受 metadata_errors）。"
        '请执行：.venv\\Scripts\\python.exe -m pip install "av<19"'
    )


_SENT_END_RE = re.compile(r"[.!?][\"'\u201d\u2019)]*$")

# 句首/句尾留白：Whisper 的段级时间戳天生"抠得太紧"，
# 起点常常落在一句话第一个词的中间，终点又常常在最后一个词的爆破音之前，
# 所以播放时会出现"少一个词 / 念到一半就断了"的错觉。
# 这里按词级时间戳给两头各留一点余量，同时不允许压到相邻句的实际词。
PAD_HEAD = 0.18
# 句尾留白：whisper 的 word_end 平均比真实收音早 0.2s 左右，留 0.24 既补回尾音，
# 又不至于和下一句首词撞上（旧值 0.30 在 gap 只有 0.5s 的句子上会顶到下一句）
PAD_TAIL = 0.24
# 有音频时改为"按能量找真实收音终点"：whisper 的 word_end 普遍早 0.2~0.5s，
# 纯靠常数补会两头不讨好——补少了尾巴被切，补多了把下一句第一个词吞进来。
TAIL_MARGIN = 0.06      # 找到最后一个有声帧后再留一点，收住尾音
HEAD_MARGIN = 0.05      # 句首同理
VOICED_DROP_DB = 22.0   # 比该句峰值低 22dB 视作静音（口播底噪一般低于此）
# 句尾离下一句首词的保险距离：宁可少留一点，也不要把下一句的第一个词吞进来
GAP_GUARD = 0.10


def audio_envelope_db(audio_path: Any, sr: int = 16000, hop_ms: int = 10):
    """把音频解码成 10ms 一帧的 dB 包络；解码不了就返回 None（调用方退回常数留白）。

    用 faster_whisper 自带的 decode_audio，跟转写走同一条解码链，
    便携版里不用额外装 ffmpeg。
    """
    try:
        import numpy as np  # type: ignore
        from faster_whisper import decode_audio  # type: ignore

        samples = decode_audio(str(audio_path), sampling_rate=sr)
        hop = max(1, int(sr * hop_ms / 1000))
        n = len(samples) // hop
        if n < 10:
            return None
        frames = samples[: n * hop].reshape(n, hop).astype("float32")
        rms = np.sqrt((frames ** 2).mean(axis=1) + 1e-12)
        return 20.0 * np.log10(rms + 1e-9), hop_ms / 1000.0
    except Exception:
        return None


def _gap_valley(db, t_lo: float, t_hi: float, hop: float):
    """在 [t_lo, t_hi] 里找能量最低的一帧（两句之间的静音谷底），返回时间点。

    两句之间只要真有停顿，谷底就在停顿中间，从这里切既不会切掉尾音，
    也不会把下一句的第一个词带进来。
    """
    import numpy as np  # type: ignore

    lo = max(0, int(t_lo / hop))
    hi = min(len(db), int(t_hi / hop))
    if hi - lo < 4:
        return None
    idx = lo + int(np.argmin(db[lo:hi]))
    return idx * hop


def _trim_energy_start(db, t_word_start: float, floor_t: float, hop: float) -> float:
    """句首落点：从 t_word_start 往前找能量起来的那一帧（不早于 floor_t）。"""
    import numpy as np  # type: ignore

    lo = max(0, int(max(floor_t, t_word_start - 0.5) / hop))
    hi = min(len(db), int((t_word_start + 0.08) / hop))
    if hi - lo < 4:
        return max(0.0, t_word_start - PAD_HEAD)
    seg = db[lo:hi]
    peak = float(np.percentile(seg, 95))
    voiced = seg > (peak - VOICED_DROP_DB)
    idx = np.where(voiced[:-1] & voiced[1:])[0]
    if len(idx) == 0:
        return max(0.0, t_word_start - PAD_HEAD)
    return max(0.0, (lo + int(idx[0])) * hop - HEAD_MARGIN)


def sentences_from_words(
    words: List[Any],
    min_words: int = None,
    envelope=None,
) -> List[Dict[str, Any]]:
    """把 whisper 的词级时间戳拼成句子，并按真实收音位置前后留白。

    切句只按词尾标点，不做语音判断；但句首/句尾的落点会优先用音频能量包络校准：
    whisper 的 word_start / word_end 系统性偏晚/偏早，只靠常数 pad 会一边切掉尾音、
    一边把下一句第一个词吞进来。给了 envelope（`audio_envelope_db()` 的返回值）时，
    句尾取"最后一个有声帧"，句首取"第一个有声帧"；没给就退回常数留白。
    """
    units: List[List[Any]] = []
    buf: List[Any] = []
    for w in words or []:
        text = (getattr(w, "word", "") or "").strip()
        if not text:
            continue
        buf.append(w)
        if _SENT_END_RE.search(text):
            units.append(buf)
            buf = []
    if buf:
        units.append(buf)

    raw = []
    for unit in units:
        text = " ".join((getattr(x, "word", "") or "").strip() for x in unit).strip()
        text = re.sub(r"\s+", " ", text)
        text = re.sub(r"\s+([,.!?;:])", r"\1", text)   # "word ," -> "word,"
        text = re.sub(r"\s+(-+)", r"\1", text)          # "two -minute" -> "two-minute"
        if len(text) <= 1:
            continue
        raw.append(
            {
                "en": text,
                "cn": "",
                "word_start": float(unit[0].start),
                "word_end": float(unit[-1].end),
            }
        )

    raw = merge_short_sentences(raw, min_words if min_words is not None else MIN_SENTENCE_WORDS)

    db, hop = (envelope if envelope else (None, 0.01))
    total = (len(db) * hop) if db is not None else None

    # 先算每两句之间的静音谷底，再据此给两句定边
    valleys: List[Optional[float]] = [None] * max(0, len(raw) - 1)
    if db is not None:
        for i in range(len(raw) - 1):
            lo_t = float(raw[i]["word_end"])
            hi_t = float(raw[i + 1]["word_start"])
            if hi_t - lo_t >= 0.08:
                valleys[i] = _gap_valley(db, lo_t, hi_t, hop)

    out: List[Dict[str, Any]] = []
    for i, item in enumerate(raw):
        ws, we = float(item["word_start"]), float(item["word_end"])

        # 句首：落在"第一个词真正起声"的地方（不是谷底，谷底会带来半秒空白），
        # 下限卡在上一句的谷底之后，保证不会把上一句的尾音拖进来
        start = max(0.0, ws - PAD_HEAD)
        floor = 0.0
        if i > 0 and valleys[i - 1] is not None:
            floor = valleys[i - 1] + 0.04
        if db is not None:
            start = _trim_energy_start(db, ws, floor, hop)
            start = max(start, floor)

        # 句尾：本句的谷底；没有谷底（两句连读）就退回常数留白
        end = we + PAD_TAIL
        if i < len(raw) - 1 and valleys[i] is not None:
            end = valleys[i] + 0.02

        # 夹逼：句首最多提前 0.5s、句尾最多延后 0.45s，且不许越到相邻句的谷底之外
        start = max(start, ws - 0.5)
        start = min(start, ws + 0.04)
        end = max(end, we + 0.06)
        end = min(end, we + 0.45)
        if i < len(raw) - 1 and valleys[i] is not None:
            end = min(end, valleys[i] + 0.02)
        if i > 0 and valleys[i - 1] is not None:
            start = max(start, valleys[i - 1] + 0.02)
        start = max(0.0, start)

        out.append(
            {
                "en": item["en"],
                "cn": "",
                "start": round(start, 2),
                "end": round(max(end, start + 0.2), 2),
            }
        )

    return out


def transcribe_audio_to_sentences(audio_path: Path, model_size: str = "base.en") -> List[Dict[str, Any]]:
    """Blocking CPU work -- always call it through run_in_threadpool."""
    _ensure_whisper_deps()
    model = get_whisper_model(model_size)
    segments, _info = model.transcribe(
        str(audio_path),
        beam_size=3,
        vad_filter=True,
        condition_on_previous_text=False,
        word_timestamps=True,
    )
    words: List[Any] = []
    raw_items: List[Dict[str, Any]] = []
    for seg in segments:
        words.extend(getattr(seg, "words", []) or [])
        text = re.sub(r"\s+", " ", seg.text or "").strip()
        if text:
            raw_items.append(
                {
                    "en": text,
                    "cn": "",
                    "start": round(float(seg.start), 2),
                    "end": round(float(seg.end), 2),
                }
            )
    # 优先用词级时间戳拼句：这条路径不存在"段级时间戳挪半个词"的问题
    # 同时把音频包络传进去，让句首/句尾落在真实收音位置上（而不是 whisper 估的位置）
    by_words = sentences_from_words(words, envelope=audio_envelope_db(audio_path))
    if by_words:
        return by_words
    # 模型没吐词级时间戳时退回段级合并（边界会略松，但不会崩）
    return merge_segments_into_sentences(raw_items)


def transcribe_file_to_text(audio_path: Path, model_size: str = "base.en") -> str:
    """把一段音频整体转成一行文本（给"用户录音 → 词级对照"用）。"""
    _ensure_whisper_deps()
    model = get_whisper_model(model_size)
    segments, _info = model.transcribe(
        str(audio_path), beam_size=3, vad_filter=True, condition_on_previous_text=False
    )
    parts = [re.sub(r"\s+", " ", seg.text or "").strip() for seg in segments]
    return " ".join([p for p in parts if p]).strip()


def transcribe_file_with_words(
    audio_path: Path, model_size: str = "base.en"
) -> tuple[str, list[dict]]:
    """同上，但顺带要每个词的起止时间，供「点错词就播那一段」用。

    faster-whisper 的 word_timestamps 在部分老版本上没有，这种情况退回纯文本，
    words 返回空列表（前端会自己降级），不让整条转写链路失败。
    """
    _ensure_whisper_deps()
    model = get_whisper_model(model_size)
    try:
        segments, _info = model.transcribe(
            str(audio_path),
            beam_size=3,
            vad_filter=True,
            condition_on_previous_text=False,
            word_timestamps=True,
        )
    except TypeError:
        return transcribe_file_to_text(audio_path, model_size), []

    parts: list[str] = []
    words: list[dict] = []
    for seg in segments:
        text = re.sub(r"\s+", " ", seg.text or "").strip()
        if text:
            parts.append(text)
        for item in getattr(seg, "words", None) or []:
            token = re.sub(r"\s+", " ", getattr(item, "word", "") or "").strip()
            if not token:
                continue
            start = getattr(item, "start", None)
            end = getattr(item, "end", None)
            if start is None or end is None:
                continue
            words.append(
                {"word": token, "start": round(float(start), 2), "end": round(float(end), 2)}
            )
    return " ".join(parts).strip(), words


def _guess_ext(url: str) -> str:
    suffix = Path(urlparse(url).path).suffix.lower()
    if suffix in (".mp3", ".m4a", ".wav", ".ogg", ".webm", ".aac", ".mp4"):
        return suffix
    return ".mp3"


async def download_audio(url: str, dest: Path) -> None:
    """Stream a remote audio file to disk with a hard size cap."""
    written = 0
    try:
        async with _http_client(timeout=120.0, follow_redirects=True) as client:
            async with client.stream("GET", url) as resp:
                resp.raise_for_status()
                with open(dest, "wb") as f:
                    async for chunk in resp.aiter_bytes(chunk_size=65536):
                        written += len(chunk)
                        if written > MAX_DOWNLOAD_BYTES:
                            raise HTTPException(
                                status_code=413,
                                detail=f"音频超过 {MAX_DOWNLOAD_BYTES // (1024 * 1024)}MB 上限，已中止下载",
                            )
                        f.write(chunk)
    except HTTPException:
        dest.unlink(missing_ok=True)
        raise
    except Exception as exc:
        dest.unlink(missing_ok=True)
        raise HTTPException(
            status_code=502, detail=f"下载官方音频失败：{type(exc).__name__}: {exc}"
        ) from exc


# ---------- Request Models ----------
class FetchRSSRequest(BaseModel):
    rss_url: str
    limit: int = 12


class ImportEpisodeRequest(BaseModel):
    title: str
    category: str = "官方实时音频"
    audio_url: str
    episode_url: Optional[str] = None
    summary: Optional[str] = ""
    manual_transcript: Optional[str] = ""
    use_whisper: bool = True
    model_size: str = "base.en"


class TranscribeRequest(BaseModel):
    audio_url: str
    model_size: str = "base.en"


class ExamParseRequest(BaseModel):
    text: str = ""
    format: str = "auto"   # auto | json | csv


class ShelfFileRequest(BaseModel):
    folder: str = "audio"   # audio | speaking | essays | pdf
    name: str = ""
    title: str = ""


class SpeakingParseRequest(BaseModel):
    text: str = ""
    format: str = "auto"    # auto | json | text


class PhonemeSentenceRequest(BaseModel):
    text: str = ""
    focus: List[str] = []
    limit: int = 40


class AnkiCard(BaseModel):
    en: str = ""
    cn: str = ""
    start: Optional[float] = None
    end: Optional[float] = None
    title: str = ""


class AnkiExportRequest(BaseModel):
    audio: Optional[str] = None       # AUDIO_DIR 里的文件名，给了才切音频
    name: str = "ielts_cards"
    cards: List[AnkiCard] = []


class StatePayload(BaseModel):
    state: Dict[str, Any]


# ---------- API Endpoints ----------
@app.get("/", response_class=HTMLResponse)
async def serve_index():
    if not STATIC_INDEX.exists():
        raise HTTPException(status_code=404, detail="Frontend static/index.html not found.")
    return HTMLResponse(STATIC_INDEX.read_text(encoding="utf-8"))


class FocusPayload(BaseModel):
    level: int = 0
    title: str = ""


@app.get("/api/focus")
async def focus_status():
    return focus_guard.status()


@app.post("/api/focus")
async def focus_set(payload: FocusPayload):
    """切专注档位：0 关闭 / 1 轻 / 2 中 / 3 深。"""
    return focus_guard.apply(payload.level, payload.title)


@app.delete("/api/focus")
async def focus_reset():
    return focus_guard.stop("界面请求解除")


@app.get("/api/health")
async def health_check():
    _ensure_libs_on_path()
    whisper_available = False
    try:
        import faster_whisper  # type: ignore  # noqa: F401

        whisper_available = True
    except ImportError:
        whisper_available = False
    av_version = None
    whisper_deps_ok = None
    if whisper_available:
        try:
            import av  # type: ignore

            av_version = av.__version__
            whisper_deps_ok = "metadata_errors" in (av.open.__doc__ or "")
        except Exception:
            whisper_deps_ok = False
    return {
        "status": "ok",
        "mode": "local_fullstack",
        "version": app.version,
        "whisper_available": whisper_available,
        "whisper_deps_ok": whisper_deps_ok,
        "av_version": av_version,
        "hf_endpoint": os.environ.get("HF_ENDPOINT"),
        "data_dir": str(DATA_DIR),
    }


@app.get("/api/sources")
async def get_sources():
    counts = {}
    for s in OFFICIAL_SOURCES:
        counts[s["category"]] = counts.get(s["category"], 0) + 1
    categories = [
        {"name": c, "count": counts.get(c, 0), "requires_proxy": c == "官方实时音频"}
        for c in CATEGORY_ORDER
    ]
    return {"sources": OFFICIAL_SOURCES, "categories": categories}


class SettingsPayload(BaseModel):
    data_dir: Optional[str] = None
    proxy_mode: Optional[str] = None   # auto / off / manual
    proxy_url: Optional[str] = None
    translate_engine: Optional[str] = None   # auto / ai / baidu / google / mymemory
    ai_base_url: Optional[str] = None
    ai_api_key: Optional[str] = None
    ai_model: Optional[str] = None
    ai_vendor: Optional[str] = None
    # 周报邮件（自家 SMTP）
    mail_host: Optional[str] = None
    mail_port: Optional[int] = None
    mail_user: Optional[str] = None
    mail_pass: Optional[str] = None
    mail_to: Optional[str] = None
    mail_ssl: Optional[bool] = None
    mail_auto: Optional[bool] = None
    mail_from_name: Optional[str] = None
    # 可选音素评分：模型放哪
    phoneme_model_dir: Optional[str] = None


class MailPayload(BaseModel):
    subject: str
    text: str
    html: Optional[str] = None


class PdfPayload(BaseModel):
    title: str = "学习笔记"
    sentences: List[Dict[str, Any]] = []
    points: Dict[str, Any] = {}
    mastered: List[Any] = []
    mistakes: List[Dict[str, Any]] = []
    vocab: List[Dict[str, Any]] = []
    notes: str = ""
    hardSentences: List[Dict[str, Any]] = []


class PhonemeEnginePayload(BaseModel):
    model_dir: Optional[str] = None


class PhonemeScorePayload(BaseModel):
    audio_url: str = ""
    text: str = ""
    focus: str = ""


class TranslatePayload(BaseModel):
    texts: List[str] = []


class PassageTranslatePayload(BaseModel):
    pid: str
    idxs: Optional[List[int]] = None
    force: bool = False


@app.get("/api/settings")
async def get_settings():
    cfg = _read_config()
    proxy = _resolve_proxy()
    ai = _ai_cfg()
    return {
        "data_dir": str(DATA_DIR),
        "default_data_dir": str(DEFAULT_DATA_DIR),
        "configured": cfg.get("data_dir") or "",
        "env_override": os.environ.get("IELTS_DATA_DIR") or "",
        "config_path": str(CONFIG_PATH),
        "restart_required": False,
        "proxy_mode": (cfg.get("proxy_mode") or "auto"),
        "proxy_url": (cfg.get("proxy_url") or ""),
        "proxy_active": proxy["url"],
        "proxy_source": proxy["source"],
        "translate_engine": ai["engine"],
        "ai_base_url": ai["base"],
        "ai_model": ai["model"],
        "ai_vendor": ai["vendor"],
        "ai_configured": bool(ai["base"] and ai["model"]),
        "ai_key_set": bool(ai["key"]),
        "baidu_configured": bool((cfg.get("baidu_appid") or "").strip() and (cfg.get("baidu_key") or "").strip()),
        "mail": mail_layer.status(cfg),
        "phoneme_engine": phoneme_engine_layer.status(DATA_DIR, cfg),
    }


@app.get("/api/net/status")
async def net_status(probe: bool = True):
    """看程序到底走没走代理，以及代理/直连各自能不能通。"""
    proxy = _resolve_proxy()
    out: Dict[str, Any] = {
        "proxy_url": proxy["url"],
        "proxy_source": proxy["source"],
        "candidates": [{"url": c["url"], "source": c["source"], "alive": _port_alive(c["url"])}
                       for c in _proxy_candidates()],
        "targets": [],
    }
    if not probe:
        return out

    test_urls = [
        ("TED 官方 RSS（需出国）", "https://feeds.acast.com/public/shows/ted-talks-daily"),
        ("BBC Learning English（需出国）", "https://feeds.bbci.co.uk/learningenglish/english/features/6-minute-english/rss.xml"),
    ]
    for label, url in test_urls:
        row: Dict[str, Any] = {"label": label, "url": url}
        for mode, proxy_url in (("direct", ""), ("proxy", proxy["url"])):
            if mode == "proxy" and not proxy_url:
                row[mode] = {"ok": False, "ms": None, "error": "未识别到代理"}
                continue
            started = time.time()
            try:
                kwargs: Dict[str, Any] = {"timeout": 6.0, "follow_redirects": True,
                                          "headers": HEADERS, "trust_env": False}
                if proxy_url:
                    try:
                        client = httpx.AsyncClient(proxy=proxy_url, **kwargs)
                    except TypeError:
                        client = httpx.AsyncClient(proxies=proxy_url, **kwargs)
                else:
                    client = httpx.AsyncClient(**kwargs)
                async with client:
                    resp = await client.get(url)
                row[mode] = {"ok": resp.status_code < 400, "status": resp.status_code,
                             "ms": int((time.time() - started) * 1000)}
            except Exception as exc:
                row[mode] = {"ok": False, "ms": int((time.time() - started) * 1000),
                             "error": f"{type(exc).__name__}: {str(exc)[:80]}"}
        out["targets"].append(row)
    return out


MAIL_KEYS = ("mail_host", "mail_port", "mail_user", "mail_pass", "mail_to", "mail_ssl", "mail_auto", "mail_from_name")


def _mail_and_engine_status() -> Dict[str, Any]:
    cfg = _read_config()
    return {
        "mail": mail_layer.status(cfg),
        "phoneme_engine": phoneme_engine_layer.status(DATA_DIR, cfg),
    }


@app.get("/api/mail/status")
async def mail_status():
    cfg = _read_config()
    return {"mail": mail_layer.status(cfg), "phoneme_engine": phoneme_engine_layer.status(DATA_DIR, cfg)}


@app.post("/api/mail/send")
async def mail_send(req: "MailPayload"):
    cfg = _read_config()
    try:
        out = await run_in_threadpool(mail_layer.send, cfg, req.subject, req.text, req.html)
    except mail_layer.MailError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return out


@app.post("/api/export/pdf")
async def export_pdf(req: "PdfPayload"):
    """把一篇的逐句 / 译文 / 成绩 / 错词 / 生词 / 备注排成 PDF，直接回二进制。"""
    title = (req.title or "学习笔记").strip() or "学习笔记"
    passage = {"title": title, "sentences": req.sentences or []}
    extras = {
        "points": req.points or {},
        "mastered": req.mastered or [],
        "mistakes": req.mistakes or [],
        "vocab": req.vocab or [],
        "notes": req.notes or "",
        "hardSentences": req.hardSentences or [],
    }
    try:
        data = await run_in_threadpool(pdf_layer.build, passage, extras)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"PDF 生成失败：{type(exc).__name__}: {exc}") from exc
    from urllib.parse import quote

    fname = quote(f"{title}.pdf")
    return Response(
        content=data,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=notes.pdf; filename*=UTF-8''{fname}"},
    )


@app.get("/api/phoneme/engine")
async def phoneme_engine_status():
    return phoneme_engine_layer.status(DATA_DIR, _read_config())


@app.post("/api/phoneme/engine")
async def phoneme_engine_config(req: "PhonemeEnginePayload"):
    cfg = _read_config()
    if req.model_dir is not None:
        try:
            phoneme_engine_layer.set_dir(DATA_DIR, cfg, req.model_dir)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        _write_config({"phoneme_model_dir": (req.model_dir or "").strip()})
    return phoneme_engine_layer.status(DATA_DIR, _read_config())


@app.post("/api/phoneme/score")
async def phoneme_score(req: "PhonemeScorePayload"):
    """可选音素评分：没接通模型就老实说没接通，不拿近似值冒充。"""
    filename = os.path.basename(urlparse(req.audio_url or "").path)
    audio_path = AUDIO_DIR / filename
    if not filename or not audio_path.exists():
        raise HTTPException(status_code=404, detail="没找到这段录音文件，可能已被清理")
    cfg = _read_config()
    words = None
    try:
        rep = phoneme_sentence_report(req.text or "", req.focus or "", 40)
        words = rep.get("words")
    except Exception:
        words = None
    out = await run_in_threadpool(
        phoneme_engine_layer.score, audio_path, req.text or "", req.focus or "",
        data_dir=DATA_DIR, cfg=cfg, phoneme_words=words,
    )
    return out


@app.post("/api/settings")
async def update_settings(req: SettingsPayload):
    # 周报邮件 / 音素模型目录：只写 config.json，不触发重启
    newpatch: Dict[str, Any] = {}
    for key in MAIL_KEYS:
        val = getattr(req, key)
        if val is None:
            continue
        if key == "mail_pass":
            # 空字符串代表"不改"，避免把已存的授权码清掉；要清就用 "__clear__"
            if val == "":
                continue
            if val == "__clear__":
                newpatch["mail_pass"] = ""
                continue
            newpatch["mail_pass"] = val.strip()
        elif key == "mail_port":
            newpatch[key] = int(val)
        elif key in ("mail_ssl", "mail_auto"):
            newpatch[key] = bool(val)
        else:
            newpatch[key] = (val or "").strip()
    if req.phoneme_model_dir is not None:
        try:
            phoneme_engine_layer.set_dir(DATA_DIR, _read_config(), req.phoneme_model_dir)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        newpatch["phoneme_model_dir"] = (req.phoneme_model_dir or "").strip()
    if newpatch:
        _write_config(newpatch)
    if newpatch and all(getattr(req, k) is None for k in (
        "data_dir", "proxy_mode", "proxy_url", "translate_engine", "ai_base_url", "ai_api_key", "ai_model", "ai_vendor"
    )):
        return {"saved": True, **_mail_and_engine_status()}

    # 翻译引擎与 AI 端点（可单独保存，不影响代理/数据目录）
    tpatch: Dict[str, Any] = {}
    if req.translate_engine is not None:
        engine = req.translate_engine.strip().lower()
        if engine not in ("free", "vendor", "local", "auto", "mymemory", "ai", "baidu", "google"):
            raise HTTPException(status_code=400, detail="translate_engine 只能是 free / vendor / local / auto（兼容旧值 ai/baidu/google/mymemory）")
        engine = {"mymemory": "free", "ai": "vendor", "baidu": "free", "google": "free"}.get(engine, engine)
        tpatch["translate_engine"] = engine
    if req.ai_base_url is not None:
        tpatch["ai_base_url"] = req.ai_base_url.strip().rstrip("/")
    if req.ai_api_key is not None:
        tpatch["ai_api_key"] = req.ai_api_key.strip()
    if req.ai_model is not None:
        tpatch["ai_model"] = req.ai_model.strip()
    if req.ai_vendor is not None:
        tpatch["ai_vendor"] = req.ai_vendor.strip()
    if tpatch and req.proxy_mode is None and req.proxy_url is None and req.data_dir is None:
        _write_config(tpatch)
        _MT_STATE["working"] = None
        _MT_STATE["last_error"] = ""
        ai = _ai_cfg()
        return {"saved": True, "translate_engine": ai["engine"], "ai_base_url": ai["base"],
                "ai_model": ai["model"], "ai_configured": bool(ai["base"] and ai["model"])}
    if tpatch:
        _write_config(tpatch)

    if req.proxy_mode is not None or req.proxy_url is not None:
        patch: Dict[str, Any] = {}
        if req.proxy_mode is not None:
            mode = req.proxy_mode.strip().lower()
            if mode not in ("auto", "off", "manual"):
                raise HTTPException(status_code=400, detail="proxy_mode 只能是 auto / off / manual")
            patch["proxy_mode"] = mode
        if req.proxy_url is not None:
            patch["proxy_url"] = req.proxy_url.strip()
        _write_config(patch)
        if req.data_dir is None:
            active = _resolve_proxy()
            return {"saved": True, "proxy_mode": patch.get("proxy_mode"), "proxy_url": patch.get("proxy_url"),
                    "proxy_active": active["url"], "proxy_source": active["source"],
                    "restart_required": False}

    raw = (req.data_dir or "").strip()
    if not raw:
        _write_config({"data_dir": ""})
        return {"saved": True, "data_dir": str(DEFAULT_DATA_DIR), "restart_required": True}

    p = Path(raw).expanduser()
    if not p.is_absolute():
        p = BASE_DIR / p
    try:
        p.mkdir(parents=True, exist_ok=True)
        probe = p / ".write_test"
        probe.write_text("ok", encoding="utf-8")
        probe.unlink()
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"目录不可写：{type(exc).__name__}: {exc}") from exc

    if os.environ.get("IELTS_DATA_DIR"):
        raise HTTPException(
            status_code=409,
            detail="当前由环境变量 IELTS_DATA_DIR 接管，改配置不会生效，请先取消该环境变量",
        )
    _write_config({"data_dir": str(p)})
    return {"saved": True, "data_dir": str(p), "restart_required": True}


WHISPER_LOG = DATA_DIR / "whisper_install.log"
_WHISPER_JOB: Dict[str, Any] = {"running": False, "ok": None, "message": "", "started_at": 0.0, "progress": 0.0}
# 组件装完约 286MB（faster-whisper + ctranslate2 + av），用目录体积估进度，比解析 pip 输出稳
WHISPER_INSTALL_TARGET_BYTES = 300 * 1024 * 1024
# 模型体积（MB，四舍五入），下载进度用 models 目录体积 / 这个值估
MODEL_SIZE_MB = {"tiny.en": 76, "base.en": 145, "small.en": 484}
_MODEL_JOB: Dict[str, Any] = {"running": False, "model": "", "progress": 0.0, "message": "", "bytes": 0, "total": 0}


def _whisper_importable() -> bool:
    _ensure_libs_on_path()
    try:
        import importlib

        importlib.invalidate_caches()
        import faster_whisper  # type: ignore  # noqa: F401

        return True
    except Exception:
        return False


def _pip_cmd(args: List[str]) -> List[str]:
    # 打包版没有解释器，靠 exe 自己的 --pip 子命令；源码版直接 -m pip
    if getattr(sys, "frozen", False):
        return [sys.executable, "--pip", *args]
    return [sys.executable, "-m", "pip", *args]


def _watch_whisper_install(libs: Path, stop: threading.Event) -> None:
    """按 libs 目录体积估算安装进度：pip 边下边写，体积涨得比较线性。"""
    while not stop.wait(1.5):
        if not _WHISPER_JOB.get("running"):
            return
        size = sum(p.stat().st_size for p in libs.rglob("*") if p.is_file()) if libs.exists() else 0
        pct = min(0.9, 0.9 * size / WHISPER_INSTALL_TARGET_BYTES)
        _WHISPER_JOB["progress"] = round(max(_WHISPER_JOB.get("progress", 0.0), pct), 3)


def _watch_model_progress(model: str, stop: threading.Event) -> None:
    target = MODEL_SIZE_MB.get(model, 145) * 1024 * 1024
    _MODEL_JOB.update(running=True, model=model, progress=0.02, total=int(target),
                      message=f"正在下载模型 {model}（首次约 {MODEL_SIZE_MB.get(model, 145)}MB，只下一次）")
    while not stop.wait(1.0):
        size = sum(p.stat().st_size for p in MODELS_DIR.rglob("*") if p.is_file()) if MODELS_DIR.exists() else 0
        pct = min(0.95, 0.95 * size / target) if target else 0.5
        _MODEL_JOB.update(progress=round(max(_MODEL_JOB.get("progress", 0.0), pct), 3), bytes=size)


def _run_whisper_install() -> None:
    libs = _ensure_libs_on_path()
    libs.mkdir(parents=True, exist_ok=True)
    _WHISPER_JOB.update(running=True, ok=None, message="正在下载并安装组件…", started_at=time.time(), progress=0.02)
    stop_flag = threading.Event()
    threading.Thread(target=_watch_whisper_install, args=(libs, stop_flag), daemon=True).start()
    args = [
        "install",
        "--no-input",
        "--disable-pip-version-check",
        "--upgrade",
        "--target",
        str(libs),
    ]
    # 程序旁边如果放了 wheels 目录（离线组件包），就完全不走网络
    local_wheels = list(WHEELS_DIR.glob("*.whl")) if WHEELS_DIR.exists() else []
    if local_wheels:
        args += ["--no-index", "--find-links", str(WHEELS_DIR)]
        _WHISPER_JOB.update(message=f"检测到本地离线包（{len(local_wheels)} 个 wheel），正在离线安装…")
    args += ["faster-whisper>=1.0.3,<2", "av>=11,<19"]
    cmd = _pip_cmd(args)
    # pip 子进程也要走代理，否则清华/官方源在部分网络下同样连不上
    child_env = os.environ.copy()
    proxy_url = _resolve_proxy()["url"]
    if proxy_url:
        child_env.update({"HTTP_PROXY": proxy_url, "HTTPS_PROXY": proxy_url,
                          "http_proxy": proxy_url, "https_proxy": proxy_url})
    try:
        with open(WHISPER_LOG, "w", encoding="utf-8") as logf:
            logf.write("$ " + " ".join(cmd) + "\n")
            if proxy_url:
                logf.write(f"# 走代理 {proxy_url}\n")
            logf.flush()
            proc = subprocess.run(cmd, stdout=logf, stderr=subprocess.STDOUT, timeout=2400, env=child_env)
        ok = proc.returncode == 0 and _whisper_importable()
        _WHISPER_JOB.update(
            running=False,
            ok=ok,
            progress=1.0 if ok else _WHISPER_JOB.get("progress", 0.0),
            message="安装完成，现在可以直接转文本了" if ok else f"安装失败（退出码 {proc.returncode}），看下方日志末尾",
        )
    except Exception as exc:
        _WHISPER_JOB.update(running=False, ok=False, message=f"安装失败：{type(exc).__name__}: {exc}")
    finally:
        try:
            stop_flag.set()
        except Exception:
            pass


@app.get("/api/whisper/status")
async def whisper_status():
    libs = _ensure_libs_on_path()
    tail = ""
    if WHISPER_LOG.exists():
        try:
            lines = WHISPER_LOG.read_text(encoding="utf-8", errors="replace").splitlines()
            tail = "\n".join(lines[-6:])
        except Exception:
            tail = ""
    size_mb = 0.0
    if libs.exists():
        try:
            size_mb = round(sum(p.stat().st_size for p in libs.rglob("*") if p.is_file()) / 1048576, 1)
        except Exception:
            size_mb = 0.0
    return {
        "installed": _whisper_importable(),
        "packaged": bool(getattr(sys, "frozen", False)),
        "running": bool(_WHISPER_JOB["running"]),
        "ok": _WHISPER_JOB["ok"],
        "message": _WHISPER_JOB["message"],
        "log_tail": tail,
        "install_progress": round(float(_WHISPER_JOB.get("progress") or 0.0), 3),
        "install_started_at": _WHISPER_JOB.get("started_at") or 0,
        "install_bytes": int(size_mb * 1048576),
        "install_total": WHISPER_INSTALL_TARGET_BYTES,
        "model_running": bool(_MODEL_JOB.get("running")),
        "model_name": _MODEL_JOB.get("model") or "",
        "model_progress": round(float(_MODEL_JOB.get("progress") or 0.0), 3),
        "model_message": _MODEL_JOB.get("message") or "",
        "libs_dir": str(libs),
        "libs_mb": size_mb,
        "wheels_dir": str(WHEELS_DIR) if WHEELS_DIR.exists() else "",
        "offline_wheels": len(list(WHEELS_DIR.glob("*.whl"))) if WHEELS_DIR.exists() else 0,
    }


@app.post("/api/whisper/install")
async def whisper_install():
    if _WHISPER_JOB["running"]:
        return {"started": False, "message": "已经在安装了，稍等"}
    threading.Thread(target=_run_whisper_install, daemon=True).start()
    return {"started": True, "message": "已开始安装"}



# ---------------------------------------------------------------------------
# 词典 / 词频 / 生词本 / 背词
# ---------------------------------------------------------------------------
FREQ_PATH = BUNDLE_DIR / "backend" / "data" / "freq_en.json"
_FREQ: Dict[str, float] = {}
_WORD_RE = re.compile(r"[A-Za-z][A-Za-z'’-]{1,}")


def _freq_table() -> Dict[str, float]:
    global _FREQ
    if not _FREQ and FREQ_PATH.exists():
        try:
            _FREQ = json.loads(FREQ_PATH.read_text(encoding="utf-8"))
        except Exception:
            _FREQ = {}
    return _FREQ


def _zipf(word: str) -> Optional[float]:
    """查词频；词形变化（复数/过去式/ing）回落原形。"""
    table = _freq_table()
    w = word.lower().strip()
    if w in table:
        return table[w]
    for suffix, repl in (("ies", "y"), ("es", ""), ("s", ""), ("ed", ""), ("ing", ""), ("ly", ""), ("er", ""), ("est", "")):
        if w.endswith(suffix) and len(w) - len(suffix) >= 3:
            cand = w[: -len(suffix)] + repl
            if cand in table:
                return table[cand]
            if suffix in ("ed", "ing") and (cand + "e") in table:
                return table[cand + "e"]
            if suffix == "ing" and len(w) > 4 and w[-4] == w[-5]:
                if (w[:-4]) in table:
                    return table[w[:-4]]
    return None


def _freq_band(zipf: Optional[float]) -> str:
    if zipf is None:
        return "未收录"
    if zipf >= 5.5:
        return "高频"
    if zipf >= 4.3:
        return "中频"
    if zipf >= 3.3:
        return "低频"
    return "生僻"


def _parse_youdao(data: dict, word: str) -> Dict[str, Any]:
    """把有道 jsonapi 的返回压成前端要的形状。"""
    out: Dict[str, Any] = {
        "word": word,
        "phonetic_us": "",
        "phonetic_uk": "",
        "audio_us": "",
        "audio_uk": "",
        "senses": [],
        "examples": [],
        "forms": [],
    }
    ec = data.get("ec") or {}
    words = ec.get("word") or []
    if words:
        w0 = words[0]
        out["phonetic_us"] = w0.get("usphone") or ""
        out["phonetic_uk"] = w0.get("ukphone") or ""
        out["audio_us"] = w0.get("usspeech") or ""
        out["audio_uk"] = w0.get("ukspeech") or ""
        for tr in w0.get("trs") or []:
            for item in tr.get("tr") or []:
                line = ((item.get("l") or {}).get("i") or [])
                text = "".join(line) if isinstance(line, list) else str(line)
                if text:
                    out["senses"].append(text)
        wfs = w0.get("wfs") or []
        for f in wfs:
            fw = f.get("wf") or {}
            if fw.get("name") and fw.get("value"):
                out["forms"].append(f"{fw['name']}: {fw['value']}")
    # 双语例句
    blng = (data.get("blng_sents_part") or {}).get("sentence-pair") or []
    for pair in blng[:3]:
        en = re.sub(r"<[^>]+>", "", pair.get("sentence") or "")
        cn = re.sub(r"<[^>]+>", "", pair.get("sentence-translation") or "")
        if en:
            out["examples"].append({"en": en, "cn": cn})
    return out


async def _fetch_youdao(word: str) -> Dict[str, Any]:
    url = "https://dict.youdao.com/jsonapi"
    async with _http_client(timeout=12.0) as client:
        resp = await client.get(url, params={"q": word})
        resp.raise_for_status()
        return _parse_youdao(resp.json(), word)


def _corpus_hits(word: str, limit: int = 3) -> Dict[str, Any]:
    """统计这个词在已导入篇目里出现几次，并给出前几条原句。"""
    state = _load_state()
    passages = state.get("customPassages") or []
    pat = re.compile(r"\b" + re.escape(word) + r"[A-Za-z]*\b", re.IGNORECASE)
    count = 0
    samples = []
    for p in passages:
        for idx, sent in enumerate(p.get("sentences") or []):
            text = sent.get("en") or sent.get("text") or ""
            hits = pat.findall(text)
            if not hits:
                continue
            count += len(hits)
            if len(samples) < limit:
                samples.append({"pid": p.get("id"), "idx": idx, "title": p.get("title") or "", "text": text[:220]})
    return {"count": count, "samples": samples}


@app.get("/api/dict/{word}")
async def dict_lookup(word: str, refresh: bool = False):
    w = word.strip().lower()
    if not w or len(w) > 64:
        raise HTTPException(status_code=400, detail="词太短或太长")
    with sqlite3.connect(DB_PATH) as conn:
        row = conn.execute("SELECT payload, ts FROM dict_cache WHERE word = ?", (w,)).fetchone()
    cached_at = row[1] if row else 0
    if row and not refresh:
        payload = json.loads(row[0])
        payload["cached"] = True
        payload["cached_at"] = cached_at
        payload["zipf"] = _zipf(w)
        payload["band"] = _freq_band(payload["zipf"])
        payload["corpus"] = _corpus_hits(w)
        return payload
    try:
        payload = await _fetch_youdao(w)
    except Exception as exc:
        if row:  # 联网失败但有旧缓存 → 用旧的
            payload = json.loads(row[0])
            payload["cached"] = True
            payload["stale"] = True
            payload["zipf"] = _zipf(w)
            payload["band"] = _freq_band(payload["zipf"])
            payload["corpus"] = _corpus_hits(w)
            return payload
        raise HTTPException(status_code=502, detail=f"词典查询失败：{type(exc).__name__}") from exc
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            "INSERT OR REPLACE INTO dict_cache (word, payload, source, ts) VALUES (?, ?, ?, ?)",
            (w, json.dumps(payload, ensure_ascii=False), "youdao", time.time()),
        )
        conn.commit()
    payload["cached"] = False
    payload["zipf"] = _zipf(w)
    payload["band"] = _freq_band(payload["zipf"])
    payload["corpus"] = _corpus_hits(w)
    return payload


def _load_state() -> Dict[str, Any]:
    with sqlite3.connect(DB_PATH) as conn:
        row = conn.execute("SELECT value FROM kv_store WHERE key = 'app_state'").fetchone()
        if not row:
            row = conn.execute("SELECT value FROM kv_store WHERE key = 'state'").fetchone()
    if not row:
        return {}
    try:
        return json.loads(row[0])
    except Exception:
        return {}


@app.get("/api/words/scan")
async def scan_words(pid: Optional[str] = None, threshold: float = 3.9, limit: int = 60):
    """统计篇目里的词频，并按词频筛出生词候选（默认 zipf<3.9，约等于非常用词）。"""
    state = _load_state()
    passages = state.get("customPassages") or []
    if pid:
        passages = [p for p in passages if p.get("id") == pid]
    counts: Dict[str, Dict[str, Any]] = {}
    for p in passages:
        for idx, sent in enumerate(p.get("sentences") or []):
            text = sent.get("en") or sent.get("text") or ""
            for raw in _WORD_RE.findall(text):
                w = raw.lower().strip("'’-")
                if len(w) < 3 or w in {"the", "and", "that", "with", "this", "have", "from", "they", "your"}:
                    continue
                item = counts.setdefault(
                    w, {"word": w, "count": 0, "pid": p.get("id"), "idx": idx, "sentence": text[:240], "title": p.get("title")}
                )
                item["count"] += 1
    with sqlite3.connect(DB_PATH) as conn:
        known = {r[0] for r in conn.execute("SELECT word FROM vocab").fetchall()}
    candidates = []
    for w, item in counts.items():
        z = _zipf(w)
        item["zipf"] = z
        item["band"] = _freq_band(z)
        item["in_vocab"] = w in known
        if z is not None and z < threshold and not item["in_vocab"]:
            candidates.append(item)
    candidates.sort(key=lambda x: (x["zipf"] if x["zipf"] is not None else 0, -x["count"]))
    total_words = sum(i["count"] for i in counts.values())
    return {
        "scanned_passages": len(passages),
        "unique_words": len(counts),
        "total_words": total_words,
        "candidates": candidates[: max(1, min(limit, 300))],
        "threshold": threshold,
    }


@app.get("/api/vocab")
async def vocab_list():
    with sqlite3.connect(DB_PATH) as conn:
        rows = conn.execute(
            """
            SELECT word, phonetic, meaning, zipf, source_pid, source_idx, source_text,
                   added_at, due, interval, ease, reps, lapses, last_grade
            FROM vocab ORDER BY added_at DESC
            """
        ).fetchall()
    now = time.time()
    items = []
    for r in rows:
        items.append(
            {
                "word": r[0],
                "phonetic": r[1] or "",
                "meaning": r[2] or "",
                "zipf": r[3],
                "band": _freq_band(r[3]),
                "source_pid": r[4],
                "source_idx": r[5],
                "source_text": r[6] or "",
                "added_at": r[7],
                "due": r[8],
                "interval": r[9],
                "ease": r[10],
                "reps": r[11],
                "lapses": r[12],
                "last_grade": r[13],
                "due_now": (r[8] or 0) <= now,
            }
        )
    due = [i for i in items if i["due_now"]]
    return {"total": len(items), "due": len(due), "items": items}


class VocabAdd(BaseModel):
    word: str
    meaning: str = ""
    phonetic: str = ""
    source_pid: Optional[str] = None
    source_idx: Optional[int] = None
    source_text: str = ""


@app.post("/api/vocab")
async def vocab_add(req: VocabAdd):
    w = req.word.strip().lower()
    if not w:
        raise HTTPException(status_code=400, detail="词为空")
    z = _zipf(w)
    now = time.time()
    with sqlite3.connect(DB_PATH) as conn:
        exist = conn.execute("SELECT 1 FROM vocab WHERE word = ?", (w,)).fetchone()
        if exist:
            return {"added": False, "word": w, "message": "已在生词本里"}
        conn.execute(
            """
            INSERT INTO vocab (word, phonetic, meaning, zipf, source_pid, source_idx, source_text, added_at, due)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (w, req.phonetic, req.meaning, z, req.source_pid, req.source_idx, req.source_text, now, now),
        )
        conn.commit()
    return {"added": True, "word": w, "band": _freq_band(z)}


@app.delete("/api/vocab/{word}")
async def vocab_delete(word: str):
    w = word.strip().lower()
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("DELETE FROM vocab WHERE word = ?", (w,))
        conn.commit()
    return {"deleted": True, "word": w}


class ReviewReq(BaseModel):
    word: str
    grade: int  # 0 不认识 / 1 模糊 / 2 认识


@app.post("/api/vocab/review")
async def vocab_review(req: ReviewReq):
    """简化版 SM-2：grade 0 重来（10 分钟），1 通过但缩短间隔，2 正常推进。"""
    w = req.word.strip().lower()
    g = max(0, min(2, int(req.grade)))
    now = time.time()
    with sqlite3.connect(DB_PATH) as conn:
        row = conn.execute(
            "SELECT interval, ease, reps, lapses FROM vocab WHERE word = ?", (w,)
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="生词本里没有这个词")
        interval, ease, reps, lapses = row
        if g == 0:
            lapses += 1
            ease = max(1.3, ease - 0.2)
            interval = 10 / 1440  # 10 分钟后再来
        else:
            ease = max(1.3, min(3.2, ease + (0.1 if g == 2 else -0.05)))
            if interval < 1:
                interval = 1 if g == 2 else 0.5
            else:
                interval = interval * ease * (1.0 if g == 2 else 0.6)
            reps += 1
        due = now + interval * 86400
        conn.execute(
            "UPDATE vocab SET interval = ?, ease = ?, reps = ?, lapses = ?, due = ?, last_grade = ?, last_reviewed = ? WHERE word = ?",
            (interval, ease, reps, lapses, due, g, now, w),
        )
        conn.commit()
    return {
        "word": w,
        "interval_days": round(interval, 3),
        "due": due,
        "in_minutes": max(1, round((due - now) / 60)),
        "reps": reps,
        "lapses": lapses,
        "ease": round(ease, 2),
    }


@app.get("/api/dict-stats")
async def dict_stats():
    table = _freq_table()
    with sqlite3.connect(DB_PATH) as conn:
        cached = conn.execute("SELECT COUNT(*) FROM dict_cache").fetchone()[0]
        vocab = conn.execute("SELECT COUNT(*) FROM vocab").fetchone()[0]
        reviewing = conn.execute("SELECT COUNT(*) FROM vocab WHERE reps > 0").fetchone()[0]
    return {
        "freq_words": len(table),
        "dict_cached": cached,
        "vocab_total": vocab,
        "vocab_reviewing": reviewing,
        "online_dict": True,
    }


# ---------------------------------------------------------------------------
# 整句翻译（给原文句子下面挂中文）
# 优先级：百度（自己填了 appid/key）→ Google（走代理）→ MyMemory（国内直连可用）
# 结果进 trans_cache，同一句只翻一次；翻过的不再联网。
# ---------------------------------------------------------------------------
_MT_STATE: Dict[str, Any] = {"working": None}


def _trans_cached(src: str) -> Optional[Dict[str, str]]:
    with sqlite3.connect(DB_PATH) as conn:
        row = conn.execute("SELECT zh, provider FROM trans_cache WHERE src = ?", (src,)).fetchone()
    return {"zh": row[0], "provider": row[1]} if row else None


def _trans_store(src: str, zh: str, provider: str) -> None:
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            "INSERT OR REPLACE INTO trans_cache (src, zh, provider, ts) VALUES (?, ?, ?, ?)",
            (src, zh, provider, time.time()),
        )
        conn.commit()


def _ai_cfg() -> Dict[str, str]:
    """AI 翻译配置：任何 OpenAI 兼容端点都行（Ollama / LM Studio / SiliconFlow / DeepSeek / 火山方舟…）。"""
    cfg = _read_config()
    engine = (cfg.get("translate_engine") or "free").strip().lower()
    return {
        "base": (cfg.get("ai_base_url") or "").strip().rstrip("/"),
        "key": (cfg.get("ai_api_key") or "").strip(),
        "model": (cfg.get("ai_model") or "").strip(),
        "engine": engine,
        "vendor": (cfg.get("ai_vendor") or "").strip(),
    }


AI_SYSTEM_PROMPT = (
    "你是雅思精读材料的翻译引擎。用户会给你一个 JSON 字符串数组，每一项是一句英文原文（可能带说话人口癖、"
    "也可能是播客口语）。请把每一项翻成自然、准确、符合中文阅读习惯的简体中文。要求：\n"
    "1) 与输入一一对应，顺序不变、条数不变；\n"
    "2) 口语要翻得顺，不要逐词硬译，人名/节目名保留英文；\n"
    "3) 只输出 JSON 字符串数组，不要 markdown 代码块、不要解释、不要编号；\n"
    "4) 条数必须与输入完全一致：即使两句内容相近、或某句很短，也要各占一项，绝不能合并或漏译。"
)


def _parse_json_array(content: str) -> List[str]:
    """模型可能给数组、也可能给 {"translations": [...]} / {"0": "...", "1": "..."}，都兜住。"""
    raw = (content or "").strip()
    if raw.startswith("```"):
        raw = raw.split("\n", 1)[-1]
        if raw.rstrip().endswith("```"):
            raw = raw.rstrip()[:-3]
    raw = raw.strip()

    data: Any = None
    for opener, closer in (("[", "]"), ("{", "}")):
        i, j = raw.find(opener), raw.rfind(closer)
        if i >= 0 and j > i:
            try:
                data = json.loads(raw[i:j + 1])
                break
            except Exception:
                continue
    if data is None:
        try:
            data = json.loads(raw)
        except Exception:
            raise RuntimeError("AI 没返回可解析的 JSON")

    def norm(item: Any) -> str:
        if isinstance(item, str):
            return item.strip()
        if isinstance(item, dict):
            for k in ("zh", "text", "translation", "cn", "value"):
                if isinstance(item.get(k), str):
                    return item[k].strip()
            for v in item.values():
                if isinstance(v, str):
                    return v.strip()
        return str(item).strip()

    if isinstance(data, list):
        return [norm(x) for x in data]
    if isinstance(data, dict):
        for key in ("translations", "items", "result", "results", "data", "output", "zh"):
            v = data.get(key)
            if isinstance(v, list):
                return [norm(x) for x in v]
        keys = list(data.keys())
        try:
            keys.sort(key=lambda k: int(str(k)))
        except Exception:
            pass
        vals = [norm(data[k]) for k in keys]
        if vals:
            return vals
    raise RuntimeError("AI 返回的不是数组")


async def _ai_batch_split(texts: List[str], depth: int = 0) -> List[str]:
    """模型偶尔会把两句并成一句（条数对不上）。这时把这一批对半拆开重试，尽量都走 AI。"""
    try:
        return await _mt_ai_batch(texts)
    except Exception:
        if len(texts) <= 1 or depth >= 3:
            raise
        mid = len(texts) // 2
        left = await _ai_batch_split(texts[:mid], depth + 1)
        right = await _ai_batch_split(texts[mid:], depth + 1)
        return left + right


async def _mt_ai_batch(texts: List[str]) -> List[str]:
    cfg = _ai_cfg()
    if not cfg["base"] or not cfg["model"]:
        raise RuntimeError("AI 未配置")
    messages = [
        {"role": "system", "content": AI_SYSTEM_PROMPT},
        {"role": "user", "content": json.dumps(texts, ensure_ascii=False)},
    ]
    is_local = any(h in cfg["base"] for h in ("127.0.0.1", "localhost", "0.0.0.0", "[::1]"))
    headers = {"Content-Type": "application/json"}
    if cfg["key"]:
        headers["Authorization"] = "Bearer " + cfg["key"]
    is_ollama = ("11434" in cfg["base"]) or ("ollama" in cfg["base"].lower())

    if is_ollama:
        # 走 Ollama 原生 /api/chat：能关掉“思考”并限定上下文，速度差 10 倍以上
        root = cfg["base"].split("/v1")[0].rstrip("/")
        url = root + "/api/chat"
        body = {
            "model": cfg["model"],
            "stream": False,
            "think": False,
            "format": "json",
            "options": {"temperature": 0.2, "num_ctx": 8192},
            "messages": messages,
        }
    else:
        url = cfg["base"] + "/chat/completions"
        body = {"model": cfg["model"], "temperature": 0.2, "messages": messages}

    async with _http_client(timeout=300.0, use_proxy=not is_local) as client:
        resp = await client.post(url, headers=headers, json=body)
    if resp.status_code >= 400:
        raise RuntimeError(f"AI HTTP {resp.status_code}: {resp.text[:150]}")
    data = resp.json()
    if is_ollama:
        content = ((data.get("message") or {}).get("content")) or ""
    else:
        content = (((data.get("choices") or [{}])[0].get("message") or {}).get("content")) or ""
    out = _parse_json_array(content)
    if len(out) != len(texts):
        raise RuntimeError(f"AI 条数不匹配 {len(out)}/{len(texts)}")
    return out


async def _mt_baidu(client: httpx.AsyncClient, text: str, appid: str, key: str) -> str:
    salt = str(int(time.time() * 1000))
    sign = hashlib.md5((appid + text + salt + key).encode("utf-8")).hexdigest()
    resp = await client.get(
        "https://fanyi-api.baidu.com/api/trans/vip/translate",
        params={"q": text, "from": "en", "to": "zh", "appid": appid, "salt": salt, "sign": sign},
    )
    data = resp.json()
    if data.get("error_code"):
        raise RuntimeError(f"baidu {data['error_code']}")
    return "".join(item.get("dst", "") for item in data.get("trans_result") or []).strip()


async def _mt_google(client: httpx.AsyncClient, text: str) -> str:
    resp = await client.get(
        "https://translate.googleapis.com/translate_a/single",
        params={"client": "gtx", "sl": "en", "tl": "zh-CN", "dt": "t", "q": text},
    )
    data = resp.json()
    return "".join(seg[0] for seg in data[0] if seg and seg[0]).strip()


async def _mt_mymemory(client: httpx.AsyncClient, text: str) -> str:
    resp = await client.get(
        "https://api.mymemory.translated.net/get",
        params={"q": text, "langpair": "en|zh-CN"},
    )
    data = resp.json()
    out = ((data.get("responseData") or {}).get("translatedText") or "").strip()
    if not out or "MYMEMORY WARNING" in out.upper():
        raise RuntimeError("mymemory 限额或空结果")
    return out


async def _translate_one(text: str) -> Dict[str, str]:
    src = text.strip()
    if not src:
        return {"src": text, "zh": "", "provider": "empty"}
    cached = _trans_cached(src)
    if cached:
        return {"src": src, "zh": cached["zh"], "provider": cached["provider"], "cached": True}

    cfg = _read_config()
    appid = (cfg.get("baidu_appid") or "").strip()
    bkey = (cfg.get("baidu_key") or "").strip()
    proxy = _resolve_proxy()["url"]
    engine = (cfg.get("translate_engine") or "auto").strip().lower()

    chain: List[str] = []
    if engine in ("free", "mymemory"):
        chain = ["mymemory"]
    elif engine == "google":
        chain = ["google"] if proxy else ["mymemory"]
    elif engine == "baidu" and appid and bkey:
        chain = ["baidu"]
    else:  # auto / ai（AI 失败时的兜底）
        if appid and bkey:
            chain.append("baidu")
        if proxy:
            chain.append("google")
        chain.append("mymemory")
    if _MT_STATE["working"] and _MT_STATE["working"] in chain:
        chain.remove(_MT_STATE["working"])
        chain.insert(0, _MT_STATE["working"])

    errors: List[str] = []
    async with _http_client(timeout=10.0, use_proxy=False) as direct_client:
        async with _http_client(timeout=10.0) as client:
            for name in chain:
                try:
                    if name == "baidu":
                        zh = await _mt_baidu(direct_client, src, appid, bkey)
                    elif name == "google":
                        zh = await _mt_google(client, src)
                    else:
                        # MyMemory 国内直连可用，走代理反而被死节点拖死
                        zh = await _mt_mymemory(direct_client, src)
                    if not zh:
                        raise RuntimeError("空译文")
                    _MT_STATE["working"] = name
                    _trans_store(src, zh, name)
                    return {"src": src, "zh": zh, "provider": name, "cached": False}
                except Exception as exc:
                    errors.append(f"{name}: {type(exc).__name__}")
    return {"src": src, "zh": "", "provider": "none", "error": "; ".join(errors)}


async def _translate_many(texts: List[str], ai_chunk: int = 10) -> List[Dict[str, str]]:
    """批量翻译：先用 AI 一次翻一批（质量最好、也最快），再用机器翻译兜底。

    trans_cache 里已有的句子直接复用，所以同一句永远只花钱/花时间一次。
    """
    out: List[Optional[Dict[str, str]]] = [None] * len(texts)
    todo: List[Any] = []
    for i, t in enumerate(texts):
        src = (t or "").strip()
        if not src:
            out[i] = {"src": t, "zh": "", "provider": "empty"}
            continue
        cached = _trans_cached(src)
        if cached and cached.get("zh"):
            out[i] = {"src": src, "zh": cached["zh"], "provider": cached["provider"], "cached": True}
        else:
            todo.append((i, src))

    ai = _ai_cfg()
    use_ai = ai["engine"] in ("auto", "ai", "vendor", "local") and bool(ai["base"] and ai["model"])
    if use_ai and todo:
        for start in range(0, len(todo), ai_chunk):
            chunk = todo[start:start + ai_chunk]
            try:
                zhs = await _ai_batch_split([s for _, s in chunk])
            except Exception as exc:
                _MT_STATE["last_error"] = f"ai: {type(exc).__name__}: {str(exc)[:160]}"
                continue  # 这一批交给机器翻译兜底，下一批照旧走 AI
            for (i, src), zh in zip(chunk, zhs):
                zh = (zh or "").strip()
                if zh:
                    _trans_store(src, zh, "ai")
                    _MT_STATE["working"] = "ai"
                    out[i] = {"src": src, "zh": zh, "provider": "ai", "cached": False}
        todo = [(i, s) for i, s in todo if out[i] is None]

    if todo:
        sem = asyncio.Semaphore(6)

        async def one(i: int, src: str):
            async with sem:
                return i, await _translate_one(src)

        for i, got in await asyncio.gather(*[one(i, s) for i, s in todo]):
            out[i] = got

    return [x if x is not None else {"src": t, "zh": "", "provider": "none"} for x, t in zip(out, texts)]


@app.post("/api/translate")
async def translate_texts(payload: TranslatePayload):
    texts = [t for t in (payload.texts or []) if (t or "").strip()][:60]
    if not texts:
        return {"items": [], "proxy": _resolve_proxy()["url"]}
    items = await _translate_many([t[:800] for t in texts])
    return {"items": items, "proxy": _resolve_proxy()["url"], "provider": _MT_STATE["working"],
            "engine": _ai_cfg()["engine"]}


@app.get("/api/translate/engines")
async def translate_engines():
    ai = _ai_cfg()
    return {
        "engine": ai["engine"],
        "ai_base_url": ai["base"],
        "ai_model": ai["model"],
        "ai_configured": bool(ai["base"] and ai["model"]),
        "last_error": _MT_STATE.get("last_error") or "",
        "working": _MT_STATE["working"],
        "proxy": _resolve_proxy()["url"],
    }


# 一套“专用翻译接口”的厂商预设（都是 OpenAI 兼容端点，填 Key 就能用）
TRANSLATE_PRESETS = [
    {"id": "siliconflow", "name": "硅基流动 SiliconFlow",
     "base_url": "https://api.siliconflow.cn/v1", "default_model": "Qwen/Qwen2.5-7B-Instruct",
     "models": ["Qwen/Qwen2.5-7B-Instruct", "Qwen/Qwen3-8B", "deepseek-ai/DeepSeek-V3"],
     "note": "国内直连，注册送额度，最省事"},
    {"id": "deepseek", "name": "DeepSeek 开放平台",
     "base_url": "https://api.deepseek.com/v1", "default_model": "deepseek-chat",
     "models": ["deepseek-chat"], "note": "便宜、翻译稳"},
    {"id": "ark", "name": "火山方舟（豆包）",
     "base_url": "https://ark.cn-beijing.volces.com/api/v3", "default_model": "doubao-seed-1-6-flash-250715",
     "models": ["doubao-seed-1-6-flash-250715", "doubao-seed-1-6-250615"],
     "note": "填你在方舟创建的推理接入点 ID 也可以"},
    {"id": "dashscope", "name": "阿里通义千问",
     "base_url": "https://dashscope.aliyuncs.com/compatible-mode/v1", "default_model": "qwen-plus",
     "models": ["qwen-plus", "qwen-flash", "qwen-turbo"], "note": "DashScope OpenAI 兼容模式"},
    {"id": "zhipu", "name": "智谱 GLM",
     "base_url": "https://open.bigmodel.cn/api/paas/v4", "default_model": "glm-4-flash",
     "models": ["glm-4-flash", "glm-4-air"], "note": "glm-4-flash 有免费额度"},
    {"id": "moonshot", "name": "Moonshot Kimi",
     "base_url": "https://api.moonshot.cn/v1", "default_model": "moonshot-v1-8k",
     "models": ["moonshot-v1-8k", "moonshot-v1-32k"], "note": ""},
    {"id": "openai", "name": "OpenAI",
     "base_url": "https://api.openai.com/v1", "default_model": "gpt-4o-mini",
     "models": ["gpt-4o-mini", "gpt-4.1-mini"], "note": "需要能出国的网络"},
    {"id": "custom", "name": "自定义（OpenAI 兼容）",
     "base_url": "", "default_model": "", "models": [], "note": "任何 /v1/chat/completions 都能接"},
]


@app.get("/api/translate/presets")
async def translate_presets():
    """翻译接口面板用：厂商预设 + 本机 Ollama 模型列表。"""
    ai = _ai_cfg()
    local_models: List[str] = []
    root = "http://127.0.0.1:11434"
    try:
        async with _http_client(timeout=4.0, use_proxy=False) as client:
            resp = await client.get(root + "/api/tags")
        for m in (resp.json().get("models") or []):
            name = (m.get("name") or "").strip()
            if name and ":" in name and not name.startswith("llamacpp:") and name not in local_models:
                local_models.append(name)
    except Exception:
        pass
    return {
        "engine": ai["engine"],
        "vendor": ai["vendor"],
        "presets": TRANSLATE_PRESETS,
        "local": {"root": root, "models": local_models, "online": bool(local_models)},
        "current": {"base": ai["base"], "model": ai["model"], "key_set": bool(ai["key"])},
    }


@app.get("/api/ollama/models")
async def ollama_models():
    """看看本机 Ollama 有哪些模型，方便设置面板一键填。"""
    base = _ai_cfg()["base"] or "http://127.0.0.1:11434/v1"
    root = base.split("/v1")[0].rstrip("/")
    try:
        async with _http_client(timeout=6.0, use_proxy=False) as client:
            resp = await client.get(root + "/api/tags")
        data = resp.json()
        names = []
        for m in (data.get("models") or []):
            name = (m.get("name") or "").strip()
            if not name or name.startswith("llamacpp:") or ":" not in name:
                continue
            if name not in names:
                names.append(name)
        return {"ok": True, "root": root, "models": names}
    except Exception as exc:
        return {"ok": False, "root": root, "models": [],
                "error": f"{type(exc).__name__}: {str(exc)[:120]}"}


class TranslateTestPayload(BaseModel):
    text: str = "The quick brown fox jumps over the lazy dog."
@app.post("/api/translate/test")
async def translate_test(payload: TranslateTestPayload):
    """设置面板里的“测一句”：优先走 AI，失败再走兜底链，把过程讲清楚。"""
    text = (payload.text or "").strip()[:400]
    cfg = _ai_cfg()
    ai_ok, ai_err, ai_out = False, "", ""
    if cfg["engine"] in ("vendor", "local", "auto", "ai") and cfg["base"] and cfg["model"]:
        try:
            got = await _mt_ai_batch([text])
            ai_out = got[0] if got else ""
            ai_ok = bool(ai_out)
        except Exception as exc:
            ai_err = f"{type(exc).__name__}: {str(exc)[:180]}"
    backup = None
    if not ai_ok:
        backup = await _translate_one(text)
    return {"text": text, "ai_ok": ai_ok, "ai_error": ai_err, "ai_text": ai_out,
            "fallback": backup, "engine": cfg["engine"]}


@app.post("/api/passage/translate")
async def translate_passage(payload: PassageTranslatePayload):
    """把某个篇目缺中文的句子补齐，写进 state 后返回 {idx: 中文}。"""
    state = _load_state()
    target = None
    for p in state.get("customPassages") or []:
        if p.get("id") == payload.pid:
            target = p
            break
    if target is None:
        raise HTTPException(status_code=404, detail="找不到这个篇目")

    sentences = target.get("sentences") or []
    want = payload.idxs if payload.idxs is not None else range(len(sentences))
    result: Dict[str, str] = {}
    providers: Dict[str, int] = {}
    changed = False

    pending: List[Any] = []
    for i in want:
        if i < 0 or i >= len(sentences):
            continue
        sent = sentences[i]
        if sent.get("cn") and not payload.force:
            result[str(i)] = sent["cn"]
            continue
        en = (sent.get("en") or "").strip()
        if not en:
            continue
        pending.append((i, sent, en))

    zhs: List[Dict[str, str]] = []
    if pending:
        zhs = await _translate_many([p[2] for p in pending])

    for (i, sent, _en), got in zip(pending, zhs):
        if got.get("zh"):
            sent["cn"] = got["zh"]
            result[str(i)] = got["zh"]
            providers[got["provider"]] = providers.get(got["provider"], 0) + 1
            changed = True

    if changed:
        with sqlite3.connect(DB_PATH) as conn:
            conn.execute(
                """
                INSERT INTO kv_store (key, value, updated_at)
                VALUES ('app_state', ?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
                """,
                (json.dumps(state, ensure_ascii=False), time.time()),
            )
            conn.commit()

    return {"pid": payload.pid, "sentences": result, "providers": providers,
            "proxy": _resolve_proxy()["url"], "changed": changed}


@app.post("/api/rss/fetch")
async def fetch_rss(req: FetchRSSRequest):
    rss_url = (req.rss_url or "").strip()
    parsed_url = urlparse(rss_url)
    if parsed_url.scheme not in ("http", "https"):
        raise HTTPException(status_code=400, detail="请输入合法的 http/https RSS 链接")

    try:
        async with _http_client(timeout=20.0, follow_redirects=True) as client:
            resp = await client.get(rss_url)
            resp.raise_for_status()
            feed = feedparser.parse(resp.content)
    except Exception as exc:
        used = _resolve_proxy()
        where = f"当前走代理 {used['url']}（{used['source']}）" if used["url"] else f"当前未走代理（{used['source']}）"
        raise HTTPException(
            status_code=502,
            detail=f"拉取 RSS 失败：{type(exc).__name__}: {str(exc) or '连接超时或主机不可达'}。{where}。"
            "若代理已开仍失败，多半是节点本身连不上（设置 → 网络代理 里点「测一下」能看到代理端口通不通）。",
        ) from exc

    episodes = []
    for entry in (feed.entries or [])[: max(1, min(req.limit, 25))]:
        audio_url = extract_audio_url(entry)
        if not audio_url:
            continue
        raw_summary = BeautifulSoup(entry.get("summary") or "", "html.parser").get_text(" ", strip=True)
        episodes.append(
            {
                "title": entry.get("title") or "Untitled Episode",
                "published": entry.get("published") or "",
                "duration": entry.get("itunes_duration") or "",
                "summary": raw_summary[:320],
                "audio_url": audio_url,
                "episode_url": extract_webpage_link(entry) or "",
            }
        )

    return {
        "feed_title": feed.feed.get("title") if getattr(feed, "feed", None) else "Custom RSS",
        "episodes": episodes,
    }


class AsrRequest(BaseModel):
    audio_url: str
    model_size: str = "base.en"


@app.post("/api/audio/asr")
async def transcribe_user_recording(req: AsrRequest):
    """转写用户自己录的那段音（复述 / 跟读），用于和原文做词级对照。"""
    filename = os.path.basename(urlparse(req.audio_url.strip()).path)
    audio_path = AUDIO_DIR / filename
    if not audio_path.exists():
        raise HTTPException(status_code=404, detail="没找到这段录音文件，可能已被清理")

    try:
        text, words = await run_in_threadpool(
            transcribe_file_with_words, audio_path, req.model_size
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=501, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500, detail=f"录音转文字失败：{type(exc).__name__}: {exc}"
        ) from exc

    if not text:
        raise HTTPException(status_code=422, detail="这段录音里没识别出英文内容")
    return {"text": text, "model_size": req.model_size, "words": words}


@app.post("/api/audio/transcribe")
async def transcribe_cached_audio(req: TranscribeRequest):
    filename = os.path.basename(urlparse(req.audio_url.strip()).path)
    audio_path = AUDIO_DIR / filename
    if not audio_path.exists():
        raise HTTPException(status_code=404, detail="未在本地缓存中找到该原生音频文件，请先上传或导入音频")

    try:
        sentences = await run_in_threadpool(transcribe_audio_to_sentences, audio_path, req.model_size)
    except RuntimeError as exc:  # missing package / model download failure
        raise HTTPException(status_code=501, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500, detail=f"音频转文本失败：{type(exc).__name__}: {exc}"
        ) from exc

    if not sentences:
        raise HTTPException(status_code=422, detail="未识别出有效英文语音内容")

    return {"sentences": sentences, "count": len(sentences), "model_size": req.model_size}


@app.post("/api/episodes/import")
async def import_episode(req: ImportEpisodeRequest):
    if not req.audio_url.startswith(("http://", "https://")):
        raise HTTPException(status_code=400, detail="无效的官方音频链接")

    ep_hash = hashlib.md5(req.audio_url.encode("utf-8")).hexdigest()[:12]
    local_filename = f"ep_{ep_hash}{_guess_ext(req.audio_url)}"
    local_audio_path = AUDIO_DIR / local_filename

    if not local_audio_path.exists():
        await download_audio(req.audio_url, local_audio_path)

    sentences: List[Dict[str, Any]] = []
    transcript_source = "summary"
    whisper_error = ""

    if req.manual_transcript and req.manual_transcript.strip():
        sentences = split_into_sentences(req.manual_transcript)
        transcript_source = "manual"
    elif req.use_whisper:
        try:
            sentences = await run_in_threadpool(
                transcribe_audio_to_sentences, local_audio_path, req.model_size
            )
            if sentences:
                transcript_source = f"whisper ({req.model_size})"
        except Exception as exc:
            whisper_error = f"{type(exc).__name__}: {exc}"
            sentences = []

    if not sentences and req.episode_url:
        scraped = await try_scrape_transcript(req.episode_url)
        if scraped:
            sentences = split_into_sentences(scraped)[:45]
            transcript_source = "official_webpage"

    if not sentences:
        fallback_text = (req.summary or "").strip() or f"{req.title}."
        sentences = split_into_sentences(fallback_text)
        transcript_source = "summary"

    passage = {
        "id": f"rss_{ep_hash}",
        "title": req.title,
        "subtitle": f"原生音频已缓存本地 · 文本库来源：{transcript_source}",
        "category": req.category,
        "difficulty": "原生音频",
        "audioUrl": f"/audio/{local_filename}",
        "sourceUrl": req.episode_url or req.audio_url,
        "sentences": sentences,
        "expressions": [],
    }
    if whisper_error:
        passage["subtitle"] += f"（Whisper 未生效：{whisper_error[:120]}）"
    return {"passage": passage, "transcript_source": transcript_source, "whisper_error": whisper_error}


# ---------------------------------------------------------------------------
# 缓存任务（拉取中心）：下载可暂停/取消、进度可看、关掉页面也继续跑
# ---------------------------------------------------------------------------
_CACHE_JOBS: Dict[str, Dict[str, Any]] = {}
_CACHE_LOCK = threading.Lock()
_CACHE_JOB_TTL = 3600  # 结束超过一小时的记录在下次查询时清掉


class _CacheCancelled(Exception):
    """用户点了 ×：停止下载并删掉半截文件。"""


def _dir_bytes(path: Path) -> int:
    if not path.exists():
        return 0
    total = 0
    try:
        for item in path.rglob("*"):
            if item.is_file():
                total += item.stat().st_size
    except Exception:
        pass
    return total


def _prune_cache_jobs() -> None:
    now = time.time()
    with _CACHE_LOCK:
        for jid, job in list(_CACHE_JOBS.items()):
            if job.get("status") in ("done", "error", "cancelled") and now - job.get("finished_at", now) > _CACHE_JOB_TTL:
                _CACHE_JOBS.pop(jid, None)


def _public_job(job: Dict[str, Any]) -> Dict[str, Any]:
    keys = (
        "id", "title", "status", "phase", "progress", "bytes", "total",
        "message", "audio_url", "episode_url", "category", "filename",
        "passage_id", "use_whisper", "created_at", "finished_at", "paused",
    )
    out = {k: job.get(k) for k in keys}
    out["paused"] = bool(job.get("pause")) and job.get("status") == "downloading"
    out["active"] = job.get("status") in ("queued", "downloading", "transcribing", "scraping", "importing")
    return out


def _merge_passage_into_state(passage: Dict[str, Any]) -> None:
    """把拉取到的篇目直接写进库，前端刷新 /api/state 就能看到（页面关着也一样）。"""
    st = _load_state()
    passages = [p for p in (st.get("customPassages") or []) if p.get("id") != passage["id"]]
    st["customPassages"] = [passage] + passages
    st["activeId"] = passage["id"]
    st["sentenceIdx"] = 0
    st["activeStep"] = 1
    st["savedAt"] = int(time.time() * 1000)
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """
            INSERT INTO kv_store (key, value, updated_at)
            VALUES ('app_state', ?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
            """,
            (json.dumps(st, ensure_ascii=False), time.time()),
        )
        conn.commit()


def _download_with_progress(job: Dict[str, Any], url: str, dest: Path) -> None:
    """支持 Range 续传、暂停、取消的流式下载。下载段占总进度 0–68%。"""
    tmp = dest.with_name(dest.name + ".part")
    existing = tmp.stat().st_size if tmp.exists() else 0
    headers = {"Range": f"bytes={existing}-"} if existing else {}
    proxy_url = _resolve_proxy()["url"]
    host = (urlparse(url).hostname or "").lower()
    if host in ("127.0.0.1", "localhost", "0.0.0.0", "::1"):
        proxy_url = ""  # 本机地址别走代理，否则常见的 403
    written = existing
    with httpx.Client(timeout=120.0, follow_redirects=True, proxy=proxy_url or None) as client:
        with client.stream("GET", url, headers=headers) as resp:
            resp.raise_for_status()
            if existing and resp.status_code == 200:
                # 服务端不认 Range，只能从头写
                existing = 0
                written = 0
                headers = {}
            total = int(resp.headers.get("content-length") or 0) + existing
            job.update(total=total, bytes=written)
            mode = "ab" if existing else "wb"
            with open(tmp, mode) as f:
                for chunk in resp.iter_bytes(65536):
                    while job.get("pause") and not job.get("cancel"):
                        time.sleep(0.2)
                    if job.get("cancel"):
                        raise _CacheCancelled()
                    f.write(chunk)
                    written += len(chunk)
                    if written > MAX_DOWNLOAD_BYTES:
                        raise RuntimeError(
                            f"音频超过 {MAX_DOWNLOAD_BYTES // (1024 * 1024)}MB 上限，已中止下载"
                        )
                    job["bytes"] = written
                    if total:
                        job["progress"] = round(min(0.68, 0.68 * written / total), 3)
    tmp.replace(dest)


def _tick_progress(job: Dict[str, Any], start: float, cap: float, stop: threading.Event,
                   expected_sec: float = 150.0) -> None:
    """转写/抓网页这类没法报真实进度的阶段：按耗时给一个渐近的估计值。"""
    t0 = time.time()
    while not stop.wait(1.0):
        elapsed = time.time() - t0
        ratio = 1 - pow(2.718281828, -elapsed / max(10.0, expected_sec / 2))
        job["progress"] = round(min(cap, start + (cap - start) * ratio), 3)


def _transcribe_for_job(job: Dict[str, Any], audio_path: Path) -> tuple:
    sentences: List[Dict[str, Any]] = []
    source = "summary"
    whisper_error = ""
    if job.get("use_whisper"):
        try:
            sentences = transcribe_audio_to_sentences(audio_path, job.get("model_size") or "base.en")
            if sentences:
                source = f"whisper ({job.get('model_size') or 'base.en'})"
        except Exception as exc:
            whisper_error = f"{type(exc).__name__}: {exc}"
            sentences = []
    if not sentences and job.get("episode_url"):
        job.update(phase="抓取网页文稿")
        try:
            scraped = asyncio.run(try_scrape_transcript(job["episode_url"]))
            if scraped:
                sentences = split_into_sentences(scraped)[:45]
                source = "official_webpage"
        except Exception:
            pass
    if not sentences:
        fallback_text = (job.get("summary") or "").strip() or f"{job.get('title')}."
        sentences = split_into_sentences(fallback_text)
        source = "summary"
    return sentences, source, whisper_error


def _run_cache_job(job: Dict[str, Any]) -> None:
    dest = AUDIO_DIR / job["filename"]
    tmp = dest.with_name(dest.name + ".part")
    try:
        job.update(status="downloading", phase="下载音频", progress=job.get("progress") or 0.0)
        if dest.exists():
            job.update(bytes=dest.stat().st_size, total=dest.stat().st_size, progress=0.68, phase="音频已在本地")
        else:
            _download_with_progress(job, job["audio_url"], dest)

        if job.get("cancel"):
            raise _CacheCancelled()

        job.update(status="transcribing", phase="语音转文字", progress=max(0.68, job.get("progress") or 0))
        stop = threading.Event()
        ticker = threading.Thread(target=_tick_progress, args=(job, 0.7, 0.95, stop), daemon=True)
        ticker.start()
        try:
            sentences, source, whisper_error = _transcribe_for_job(job, dest)
        finally:
            stop.set()

        job.update(status="importing", phase="写入素材库", progress=0.97)
        ep_hash = hashlib.md5(job["audio_url"].encode("utf-8")).hexdigest()[:12]
        passage = {
            "id": f"rss_{ep_hash}",
            "title": job["title"],
            "subtitle": f"原生音频已缓存本地 · 文本库来源：{source}",
            "category": job.get("category") or "官方实时音频",
            "difficulty": "原生音频",
            "audioUrl": f"/audio/{job['filename']}",
            "audioSourceUrl": job["audio_url"],
            "sourceUrl": job.get("episode_url") or job["audio_url"],
            "sentences": sentences,
            "expressions": [],
        }
        if whisper_error:
            passage["subtitle"] += f"（Whisper 未生效：{whisper_error[:120]}）"
        _merge_passage_into_state(passage)
        job.update(
            status="done",
            progress=1.0,
            phase="已导入素材库",
            passage_id=passage["id"],
            finished_at=time.time(),
            message=f"已缓存并导入（文本来源：{source}）",
        )
    except _CacheCancelled:
        tmp.unlink(missing_ok=True)
        dest.unlink(missing_ok=True)
        job.update(status="cancelled", progress=0.0, phase="已取消",
                   finished_at=time.time(), message="已停止下载并删除缓存文件")
    except Exception as exc:
        tmp.unlink(missing_ok=True)
        job.update(status="error", phase="失败", finished_at=time.time(),
                   message=f"{type(exc).__name__}: {exc}")


class CacheStartRequest(BaseModel):
    title: str
    audio_url: str
    category: str = "官方实时音频"
    episode_url: Optional[str] = None
    summary: Optional[str] = ""
    use_whisper: bool = True
    model_size: str = "base.en"


class CacheJobAction(BaseModel):
    job_id: str


@app.get("/api/cache/jobs")
async def cache_jobs():
    _prune_cache_jobs()
    with _CACHE_LOCK:
        jobs = [_public_job(j) for j in _CACHE_JOBS.values()]
    jobs.sort(key=lambda j: j.get("created_at") or 0, reverse=True)
    return {"jobs": jobs}


@app.post("/api/cache/start")
async def cache_start(req: CacheStartRequest):
    if not req.audio_url.startswith(("http://", "https://")):
        raise HTTPException(status_code=400, detail="无效的音频链接")
    ep_hash = hashlib.md5(req.audio_url.encode("utf-8")).hexdigest()[:12]
    filename = f"ep_{ep_hash}{_guess_ext(req.audio_url)}"
    with _CACHE_LOCK:
        for job in _CACHE_JOBS.values():
            if job.get("filename") == filename and job.get("status") in ("queued", "downloading", "transcribing", "scraping", "importing"):
                return {"started": False, "job": _public_job(job), "message": "这一集正在缓存"}
        job_id = hashlib.md5(f"{req.audio_url}{time.time()}".encode()).hexdigest()[:8]
        job: Dict[str, Any] = {
            "id": job_id,
            "title": req.title,
            "audio_url": req.audio_url,
            "episode_url": req.episode_url,
            "summary": req.summary or "",
            "category": req.category,
            "use_whisper": req.use_whisper,
            "model_size": req.model_size,
            "filename": filename,
            "status": "queued",
            "phase": "排队中",
            "progress": 0.0,
            "bytes": 0,
            "total": 0,
            "message": "",
            "pause": False,
            "cancel": False,
            "created_at": time.time(),
        }
        _CACHE_JOBS[job_id] = job
    threading.Thread(target=_run_cache_job, args=(job,), daemon=True).start()
    return {"started": True, "job": _public_job(job), "message": "已开始缓存"}


def _cache_job_or_404(job_id: str) -> Dict[str, Any]:
    with _CACHE_LOCK:
        job = _CACHE_JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="找不到这个缓存任务（可能已经结束并清理）")
    return job


@app.post("/api/cache/pause")
async def cache_pause(req: CacheJobAction):
    job = _cache_job_or_404(req.job_id)
    if job.get("status") != "downloading":
        return {"ok": False, "job": _public_job(job), "message": "当前阶段不能暂停"}
    job["pause"] = True
    job["message"] = "已暂停，点「继续」接着下载"
    return {"ok": True, "job": _public_job(job), "message": "已暂停"}


@app.post("/api/cache/resume")
async def cache_resume(req: CacheJobAction):
    job = _cache_job_or_404(req.job_id)
    job["pause"] = False
    job["message"] = ""
    return {"ok": True, "job": _public_job(job), "message": "继续下载"}


@app.post("/api/cache/cancel")
async def cache_cancel(req: CacheJobAction):
    job = _cache_job_or_404(req.job_id)
    if job.get("status") in ("done", "error", "cancelled"):
        job.update(status="cancelled", finished_at=time.time(), message="已从列表移除")
        return {"ok": True, "job": _public_job(job), "message": "已移除记录"}
    job["cancel"] = True
    job["pause"] = False
    return {"ok": True, "job": _public_job(job), "message": "正在停止并删除缓存文件"}



@app.post("/api/audio/upload")
async def upload_audio(file: UploadFile = File(...)):
    suffix = Path(file.filename or "audio.mp3").suffix.lower()
    if suffix not in (".mp3", ".wav", ".m4a", ".ogg", ".webm", ".aac"):
        raise HTTPException(status_code=400, detail="仅支持 mp3/wav/m4a/ogg/webm/aac 音频文件")
    safe_name = f"upload_{int(time.time())}_{hashlib.md5((file.filename or '').encode()).hexdigest()[:6]}{suffix}"
    dest = AUDIO_DIR / safe_name

    written = 0
    try:
        with open(dest, "wb") as f:
            while True:
                chunk = await file.read(1024 * 1024)  # 1MB per chunk, never the whole file in RAM
                if not chunk:
                    break
                written += len(chunk)
                if written > MAX_UPLOAD_BYTES:
                    raise HTTPException(
                        status_code=413,
                        detail=f"音频超过 {MAX_UPLOAD_BYTES // (1024 * 1024)}MB 上限",
                    )
                f.write(chunk)
    except HTTPException:
        dest.unlink(missing_ok=True)
        raise
    except Exception as exc:
        dest.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail=f"保存音频失败：{type(exc).__name__}: {exc}") from exc

    if written == 0:
        dest.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail="上传的音频是空文件")

    return {"audioUrl": f"/audio/{safe_name}", "filename": file.filename, "bytes": written}


def _anki_slug(text: str, idx: int) -> str:
    words = re.findall(r"[A-Za-z0-9']+", text or "")
    stem = "_".join(words[:4]).lower()[:40] or "card"
    return f"{idx:03d}_{stem}"


def _write_wav(dest: Path, samples, sr: int = 16000) -> bool:
    """float32 -1~1 的采样写成 16bit 单声道 wav。"""
    try:
        import numpy as np  # type: ignore

        arr = np.clip(np.asarray(samples, dtype="float32"), -1.0, 1.0)
        pcm = (arr * 32767.0).astype("<i2").tobytes()
        import wave

        with wave.open(str(dest), "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(sr)
            w.writeframes(pcm)
        return dest.stat().st_size > 44
    except Exception:
        dest.unlink(missing_ok=True)
        return False


def _cut_wav(src: Path, start: float, end: float, dest: Path) -> bool:
    """切一小段 16k 单声道 wav。四条路随便通一条就行：
    0) 源本来就是 16k/16bit wav —— 用标准库直接按采样切，最快，也不需要任何解码器
    1) faster_whisper.decode_audio（便携版自带，和转写同一条链）
    2) PyAV
    3) 系统 ffmpeg
    """
    start = max(0.0, float(start))
    end = max(start + 0.2, float(end))

    if src.suffix.lower() == ".wav":
        try:
            import array
            import wave

            with wave.open(str(src), "rb") as w:
                if w.getframerate() == 16000 and w.getsampwidth() == 2 and w.getnframes() > 0:
                    ch = max(1, w.getnchannels())
                    a = max(0, int(start * 16000))
                    b = min(w.getnframes(), int(end * 16000))
                    if b - a > 800:
                        w.setpos(a)
                        pcm = w.readframes(b - a)
                        if ch > 1:  # 多声道只取第一声道，保持单声道输出
                            pcm = array.array("h", pcm)[0::ch].tobytes()
                        with wave.open(str(dest), "wb") as o:
                            o.setnchannels(1)
                            o.setsampwidth(2)
                            o.setframerate(16000)
                            o.writeframes(pcm)
                        if dest.exists() and dest.stat().st_size > 44:
                            return True
        except Exception:
            dest.unlink(missing_ok=True)

    try:
        import numpy as np  # type: ignore
        from faster_whisper import decode_audio  # type: ignore

        samples = decode_audio(str(src), sampling_rate=16000)
        a, b = int(start * 16000), int(end * 16000)
        chunk = samples[a:b]
        if len(chunk) > 800 and _write_wav(dest, chunk):
            return True
    except Exception:
        pass

    try:
        import av  # type: ignore

        with av.open(str(src)) as inp:
            if not inp.streams.audio:
                return False
            in_stream = inp.streams.audio[0]
            try:
                inp.seek(int(start * 1_000_000), stream=in_stream)
            except Exception:
                inp.seek(int(start * 1_000_000))
            out = av.open(str(dest), "w")
            try:
                ostream = out.add_stream("pcm_s16le", rate=16000)
                wrote = 0
                for frame in inp.decode(in_stream):
                    t = float(frame.pts * frame.time_base) if frame.pts is not None else 0.0
                    if t < start - 0.20:
                        continue
                    if t > end + 0.25:
                        break
                    for pkt in ostream.encode(frame.reformat(format="s16", layout="mono", rate=16000)):
                        out.mux(pkt)
                        wrote += 1
                for pkt in ostream.encode(None):
                    out.mux(pkt)
            finally:
                out.close()
        if dest.exists() and dest.stat().st_size > 44 and wrote > 0:
            return True
        dest.unlink(missing_ok=True)
    except Exception:
        dest.unlink(missing_ok=True)

    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg:
        try:
            subprocess.run(
                [ffmpeg, "-y", "-loglevel", "error", "-ss", f"{start:.3f}", "-t", f"{end - start:.3f}",
                 "-i", str(src), "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", str(dest)],
                check=True, timeout=60,
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )
            return dest.exists() and dest.stat().st_size > 44
        except Exception:
            dest.unlink(missing_ok=True)
    return False


@app.post("/api/anki/export")
async def anki_export(req: AnkiExportRequest):
    """把难句本打成 Anki 媒体包：cards.tsv + media/*.wav，解压后 tsv 与 media 一起丢进 Anki。"""
    cards = [c for c in (req.cards or []) if (c.en or "").strip()]
    if not cards:
        raise HTTPException(status_code=400, detail="没有可导出的句子")

    EXPORT_DIR.mkdir(parents=True, exist_ok=True)
    # 只留最近几次导出，别把磁盘塞满
    olds = sorted(EXPORT_DIR.glob("*.zip"), key=lambda x: x.stat().st_mtime, reverse=True)
    for old in olds[4:]:
        old.unlink(missing_ok=True)

    stamp = time.strftime("%Y%m%d_%H%M%S")
    zip_path = EXPORT_DIR / f"anki_{stamp}.zip"
    audio_path = AUDIO_DIR / os.path.basename(req.audio) if req.audio else None
    has_audio = bool(audio_path and audio_path.exists())

    rows = []
    media_written = 0
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for i, card in enumerate(cards):
            slug = _anki_slug(card.en, i)
            media_name = ""
            if has_audio and card.start is not None and card.end is not None and card.end > card.start:
                tmp = EXPORT_DIR / f"{slug}.wav"
                if _cut_wav(audio_path, float(card.start), float(card.end), tmp):
                    zf.write(tmp, f"media/{slug}.wav")
                    media_name = f"{slug}.wav"
                    media_written += 1
                tmp.unlink(missing_ok=True)
            front = (f"[sound:{media_name}]<br>" if media_name else "") + card.en.strip()
            back = (card.cn or "(无中文翻译)").strip()
            if card.title:
                back = f"{back}<br><span style='color:#888'>{card.title}</span>"
            rows.append(f"{front}\t{back}")
        zf.writestr("cards.tsv", "\n".join(rows) + "\n")
        zf.writestr(
            "README.txt",
            "用法：Anki → 文件 → 导入 → 选 cards.tsv（字段分隔符 Tab，允许 HTML）。\n"
            "把 media 文件夹里的 wav 全部拷进 Anki 的 collection.media，卡片上的 [sound:] 才会响。\n"
            f"本次：{len(rows)} 张卡，{media_written} 段音频。\n",
        )

    return FileResponse(
        zip_path,
        media_type="application/zip",
        filename=f"{re.sub(r'[^A-Za-z0-9_-]+', '_', req.name or 'ielts_cards')[:40]}_{stamp}.zip",
    )


@app.get("/audio/{filename}")
async def serve_audio(filename: str):
    safe_name = os.path.basename(filename)
    path = AUDIO_DIR / safe_name
    if not path.exists():
        raise HTTPException(status_code=404, detail="音频文件不存在")
    return FileResponse(path)


@app.delete("/api/audio/{filename}")
async def delete_audio(filename: str):
    safe_name = os.path.basename(filename)
    path = AUDIO_DIR / safe_name
    if path.exists():
        path.unlink(missing_ok=True)
        return {"ok": True, "deleted": safe_name}
    return {"ok": False, "deleted": None}


# ---------------------------------------------------------------------------
# 音频缓存管理：缺文件检测、库存、清理（旧版本 / 无引用 / 手动勾选）
# ---------------------------------------------------------------------------
class AudioPruneRequest(BaseModel):
    names: List[str] = []
    orphans_only: bool = False
    older_than_days: int = 0  # >0 时只删「无引用且 mtime 早于 N 天前」的文件


def _passages_from_state() -> List[Dict[str, Any]]:
    try:
        with sqlite3.connect(DB_PATH) as conn:
            row = conn.execute("SELECT value FROM kv_store WHERE key = 'app_state'").fetchone()
        if not row:
            return []
        return json.loads(row[0]).get("customPassages") or []
    except Exception:
        return []


def _audio_ref_map() -> Dict[str, List[Dict[str, Any]]]:
    refs: Dict[str, List[Dict[str, Any]]] = {}
    for p in _passages_from_state():
        url = str(p.get("audioUrl") or "")
        if not url.startswith("/audio/"):
            continue
        name = os.path.basename(url)
        if not name:
            continue
        refs.setdefault(name, []).append({
            "pid": p.get("id"),
            "title": p.get("title") or "",
            "category": p.get("category") or "",
            "sourceUrl": p.get("audioSourceUrl") or "",
        })
    return refs


@app.get("/api/audio/inventory")
async def audio_inventory():
    """列出 data/audio 里的文件：多大、什么时候下的、谁在用、有没有人引用但其实没文件。"""
    refs = _audio_ref_map()
    files = []
    total = 0
    for path in sorted(AUDIO_DIR.glob("*")):
        if not path.is_file() or path.name.endswith(".part"):
            continue
        try:
            st = path.stat()
        except OSError:
            continue
        total += st.st_size
        files.append({
            "name": path.name,
            "bytes": st.st_size,
            "mtime": st.st_mtime,
            "refs": refs.get(path.name, []),
            "orphan": path.name not in refs,
        })
    names = {f["name"] for f in files}
    missing = [
        {"name": name, "refs": users}
        for name, users in refs.items()
        if name not in names
    ]
    return {
        "dir": str(AUDIO_DIR),
        "total_bytes": total,
        "count": len(files),
        "orphan_count": sum(1 for f in files if f["orphan"]),
        "orphan_bytes": sum(f["bytes"] for f in files if f["orphan"]),
        "files": files,
        "missing": missing,
    }


class AudioRefetchRequest(BaseModel):
    url: str
    name: Optional[str] = None


@app.post("/api/audio/refetch")
async def audio_refetch(req: AudioRefetchRequest):
    """音频丢了但有原始直链：按原文件名（或重新算一个）再下一次，覆盖同名文件。"""
    url = (req.url or "").strip()
    if not url.startswith(("http://", "https://")):
        raise HTTPException(status_code=400, detail="需要一个 http(s) 音频直链")
    name = os.path.basename((req.name or "").strip())
    if not name:
        name = f"ep_{hashlib.md5(url.encode('utf-8')).hexdigest()[:12]}{_guess_ext(url)}"
    dest = AUDIO_DIR / name
    tmp = dest.with_name(dest.name + ".part")
    try:
        await download_audio(url, tmp)
        tmp.replace(dest)
    except Exception as exc:
        tmp.unlink(missing_ok=True)
        raise HTTPException(status_code=502, detail=f"下载失败：{type(exc).__name__}: {exc}") from exc
    return {"ok": True, "name": name, "audioUrl": f"/audio/{name}", "bytes": dest.stat().st_size}


@app.post("/api/audio/prune")
async def audio_prune(req: AudioPruneRequest):
    """删除缓存文件。只删文件，不动素材库；前端删完要把对应篇目的 audioUrl 清掉。"""
    refs = _audio_ref_map()
    targets: List[str] = []
    if req.older_than_days and req.older_than_days > 0:
        cutoff = time.time() - req.older_than_days * 86400
        for path in AUDIO_DIR.glob("*"):
            if not path.is_file() or path.name.endswith(".part") or path.name in refs:
                continue
            try:
                if path.stat().st_mtime < cutoff:
                    targets.append(path.name)
            except OSError:
                continue
    if req.orphans_only and not req.older_than_days:
        for path in AUDIO_DIR.glob("*"):
            if path.is_file() and not path.name.endswith(".part") and path.name not in refs:
                targets.append(path.name)
    for raw in req.names or []:
        name = os.path.basename(str(raw))
        if name and name not in targets:
            targets.append(name)

    deleted = []
    freed = 0
    for name in targets:
        path = AUDIO_DIR / name
        if not path.is_file():
            continue
        try:
            size = path.stat().st_size
            path.unlink()
            deleted.append(name)
            freed += size
        except OSError:
            continue
    return {"ok": True, "deleted": deleted, "freed_bytes": freed, "count": len(deleted)}


# ---------------------------------------------------------------------------
# 真题库：只解析与校验用户导入的题目，不内置任何题目
# ---------------------------------------------------------------------------
@app.get("/api/exam/template")
async def exam_template():
    return exam_template_payload()


@app.post("/api/exam/parse")
async def exam_parse(req: ExamParseRequest):
    if not (req.text or "").strip():
        raise HTTPException(status_code=400, detail="内容是空的：把 JSON 或 CSV 粘进来")
    if len(req.text) > 2_000_000:
        raise HTTPException(status_code=413, detail="题库文件太大（上限 2MB 文本）")
    result = await run_in_threadpool(exam_parse_any, req.text, req.format)
    if not result["sets"]:
        return {"ok": False, **result, "detail": result["errors"][0] if result["errors"] else "没有解析出题目"}
    return {"ok": True, **result}


@app.get("/api/exam/resources")
async def exam_resources():
    """真题库的「引用 + 本地书架」：官方入口清单，以及本机四个素材目录的现状。"""
    return resources_layer.payload(DATA_DIR)


@app.post("/api/exam/resources/open")
async def exam_resources_open():
    """建好四个目录并在资源管理器里打开（只在本机跑，不会上传任何文件）。"""
    root = resources_layer.ensure_dirs(DATA_DIR)
    opened = False
    try:
        if sys.platform.startswith("win"):
            os.startfile(str(root))  # noqa: S606 - 本地应用，打开自己的数据目录
            opened = True
        elif sys.platform == "darwin":
            subprocess.Popen(["open", str(root)])  # noqa: S603,S607
            opened = True
        else:
            subprocess.Popen(["xdg-open", str(root)])  # noqa: S603,S607
            opened = True
    except Exception:  # noqa: BLE001 - 没有桌面环境就只返回路径，别让按钮报错
        opened = False
    return {"ok": True, "root": str(root), "opened": opened, **resources_layer.payload(DATA_DIR)}


@app.post("/api/exam/resources/read")
async def exam_resources_read(req: ShelfFileRequest):
    """读本地书架里的纯文本（题卡 / 字幕 / 范文）。二进制不偷偷解析。"""
    try:
        return await run_in_threadpool(resources_layer.read_text, DATA_DIR, req.folder, req.name)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/exam/resources/import-audio")
async def exam_resources_import_audio(req: ShelfFileRequest):
    """把书架里的音频复制进应用音频目录，前端据此建一篇可精听的新篇目。"""
    try:
        return await run_in_threadpool(resources_layer.import_audio, DATA_DIR, AUDIO_DIR, req.name, req.title)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/speaking/parse")
async def speaking_parse(req: SpeakingParseRequest):
    if not (req.text or "").strip():
        raise HTTPException(status_code=400, detail="内容是空的：把题卡粘进来，或从本地书架读一个 txt")
    if len(req.text) > 500_000:
        raise HTTPException(status_code=413, detail="题卡太大（上限 500KB）")
    try:
        result = await run_in_threadpool(speaking_layer.parse_any, req.text, req.format)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"ok": True, **result}



# ---------------------------------------------------------------------------
# 音素层：目标读音（词典/规则），配合录音词级对照用
# ---------------------------------------------------------------------------
@app.get("/api/phoneme")
async def phoneme_word(word: str = ""):
    if not word.strip():
        raise HTTPException(status_code=400, detail="缺少 word 参数")
    return phoneme_word_info(word[:64])


@app.post("/api/phoneme/sentence")
async def phoneme_sentence(req: PhonemeSentenceRequest):
    text = (req.text or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="缺少 text")
    return await run_in_threadpool(
        phoneme_sentence_report, text[:2000], req.focus[:80], max(1, min(80, req.limit))
    )


@app.get("/api/state")
async def get_state():
    with sqlite3.connect(DB_PATH) as conn:
        row = conn.execute("SELECT value, updated_at FROM kv_store WHERE key = 'app_state'").fetchone()
    if not row:
        return {"state": None, "updated_at": None}
    return {"state": json.loads(row[0]), "updated_at": row[1]}


@app.post("/api/state")
async def save_state(payload: StatePayload, force: bool = False):
    incoming = payload.state or {}
    incoming_passages = incoming.get("customPassages") or []
    with sqlite3.connect(DB_PATH) as conn:
        row = conn.execute("SELECT value FROM kv_store WHERE key = 'app_state'").fetchone()
        old_state: Dict[str, Any] = {}
        if row:
            try:
                old_state = json.loads(row[0])
            except Exception:
                old_state = {}
        if not force and not incoming_passages and row:
            old_passages = old_state.get("customPassages") or []
            # 空库覆盖有库 = 十有八九是另一个（没数据的）浏览器把库冲了，直接拒绝
            if old_passages:
                return {
                    "ok": False,
                    "guarded": True,
                    "detail": f"服务端已有 {len(old_passages)} 个篇目，拒绝用空状态覆盖；确实要清空请带 ?force=1",
                }
        # 译文兜底：浏览器手里可能还是没翻译的旧副本，别让它把服务端刚翻好的中文擦掉
        old_cn: Dict[str, Dict[str, str]] = {}
        for p in old_state.get("customPassages") or []:
            mp = {}
            for i, sent in enumerate(p.get("sentences") or []):
                if sent.get("cn"):
                    mp[str(i)] = sent["cn"]
            if mp:
                old_cn[str(p.get("id"))] = mp
        if old_cn:
            for p in incoming_passages:
                mp = old_cn.get(str(p.get("id"))) or {}
                if not mp:
                    continue
                for i, sent in enumerate(p.get("sentences") or []):
                    if not sent.get("cn") and str(i) in mp:
                        sent["cn"] = mp[str(i)]
        conn.execute(
            """
            INSERT INTO kv_store (key, value, updated_at)
            VALUES ('app_state', ?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
            """,
            (json.dumps(payload.state, ensure_ascii=False), time.time()),
        )
        conn.commit()
    return {"ok": True, "updated_at": time.time()}



# ---------------------------------------------------------------------------
# AI 增强（可选，本地优先；云端版预留入口）
# ---------------------------------------------------------------------------
class AIConfigPayload(BaseModel):
    mode: Optional[str] = None
    base_url: Optional[str] = None
    model: Optional[str] = None
    api_key: Optional[str] = None
    cloud_url: Optional[str] = None
    license: Optional[str] = None


class EssayReviewPayload(BaseModel):
    text: str
    task: str = "task2"


@app.get("/api/ai/status")
async def ai_status():
    return ai_layer.status()


@app.post("/api/ai/config")
async def ai_config(req: AIConfigPayload):
    payload = req.model_dump(exclude_none=True)
    return {"ok": True, **ai_layer.save_config(payload)}


@app.post("/api/ai/config/clear")
async def ai_config_clear():
    return {"ok": True, **ai_layer.clear_config()}


@app.post("/api/ai/test")
async def ai_test():
    import time as _time
    t0 = _time.time()
    try:
        reply = ai_layer.chat([{"role": "user", "content": "只回复：pong"}], temperature=0, timeout=20)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return {"ok": True, "reply": (reply or "")[:40], "ms": int((_time.time() - t0) * 1000)}


@app.get("/api/entitlement")
async def entitlement():
    return ai_layer.entitlement()


@app.post("/api/writing/review")
async def writing_review(req: EssayReviewPayload):
    text = (req.text or "").strip()
    if len(text) < 20:
        raise HTTPException(status_code=400, detail="作文太短，先写两句再批")
    if len(text) > 8000:
        raise HTTPException(status_code=400, detail="单次最多 8000 字符，长文请分段批")
    try:
        return ai_layer.review_essay(text, req.task)
    except NotImplementedError as exc:
        raise HTTPException(status_code=501, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

# ---------------------------------------------------------------------------
# 自造文章：错词本 / 生词本当关键词，拼一篇能直接练的短文
# ---------------------------------------------------------------------------


class ComposePayload(BaseModel):
    keywords: List[str] = []
    style: str = "story"
    level: str = "B1"
    sentences: int = 8
    engine: str = "auto"   # auto / template / ai
    theme: str = ""


@app.get("/api/compose/options")
async def compose_options():
    return composer_layer.options(bool(ai_layer.status().get("configured")))


@app.post("/api/compose/article")
async def compose_article(req: ComposePayload):
    try:
        return await run_in_threadpool(
            composer_layer.compose,
            req.keywords,
            req.style,
            req.level,
            req.sentences,
            req.engine,
            req.theme,
            ai_layer,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


