"""真题库的「引用」与「本地书架」。

这个项目不分发任何受版权保护的真题原文（剑桥雅思系列是商业出版物，
扫描版 PDF 和音频的网盘/仓库镜像基本都是盗版）。所以这里只做两件事：

1. 引用：给出官方或明确开放授权的入口，让用户自己去读、去下；
2. 书架：在本机建一个固定目录，用户把自己合法拿到的 PDF / 音频放进去，
   应用负责列出来（扫描文件名、大小），不对文件做任何解析或再分发。

所有链接都在 2026-12-08 实测可访问（HEAD/GET 返回 200），
不能访问的（比如 British Council 在本机网络超时）就不写进来，宁缺勿错。
"""

from __future__ import annotations

import re
import shutil
from pathlib import Path
from typing import Any, Dict, List
from uuid import uuid4

# 本机书架里固定四个格子：真题原文、真题音频、写作范文、口语题卡
LOCAL_FOLDERS = [
    ("pdf", "真题 PDF", "把你合法持有的真题册 PDF 放这里（应用只列清单，不解析）"),
    ("audio", "真题音频", "对应 PDF 的听力音频（mp3 / m4a / wav），文件名带上卷号更好找"),
    ("essays", "写作范文", "Task 1 / Task 2 的范文、批改稿，按题目编号命名"),
    ("speaking", "口语题卡", "当季口语 Part 1/2/3 题目，txt 或 md 都行"),
]

CATEGORIES: List[Dict[str, Any]] = [
    {
        "id": "official",
        "name": "官方免费练习（在线阅读 + 样题）",
        "license": "官方站点，免费，可直接在线做",
        "items": [
            {
                "title": "IELTS 官方样题：听力 / 阅读 / 写作 / 口语全套",
                "url": "https://ielts.org/take-a-test/preparation-resources/sample-test-questions",
                "note": "官方放的样题，听说读写各一套，可在线阅读或下载 PDF（含口语示范视频）",
                "kind": "online+pdf",
            },
            {
                "title": "IELTS 官方备考资源总入口",
                "url": "https://ielts.org/take-a-test/preparation-resources",
                "note": "官方练习材料、评分说明、备考建议都在这一页",
                "kind": "online",
            },
            {
                "title": "IDP 官方 IELTS 频道",
                "url": "https://www.idp.com/ielts/",
                "note": "另一家主办方的官方入口，部分市场提供免费练习与机考模拟",
                "kind": "online",
            },
        ],
    },
    {
        "id": "scoring",
        "name": "评分标准（写作 / 口语）",
        "license": "官方公开文件",
        "items": [
            {
                "title": "IELTS 评分细则说明（含分数段描述）",
                "url": "https://www.ielts.org/for-organisations/ielts-scoring-in-detail",
                "note": "四个评分维度（TR/CC/LR/GRA、FC/LR/GRA/P）的官方描述，用来对照自己的作文和口语",
                "kind": "online",
            },
        ],
    },
    {
        "id": "essays",
        "name": "写作范文与批改语料",
        "license": "数据集自带许可，下载后自行导入",
        "items": [
            {
                "title": "IELTS Writing Task 2 评分数据集（HuggingFace）",
                "url": "https://huggingface.co/datasets/chillies/IELTS-writing-task-2-evaluation",
                "note": "带分数的范文语料，可下载 JSON/CSV 后作为「范文库」导入本应用",
                "kind": "dataset",
            },
        ],
    },
    {
        "id": "speaking",
        "name": "口语题库（当季）",
        "license": "公开仓库，自行核对授权",
        "items": [
            {
                "title": "当季口语 reported questions（JSON/CSV）",
                "url": "https://github.com/tya123233/ielts-speaking-questions-2026-sep-dec",
                "note": "按季整理的考生回忆题，JSON/CSV 结构，适合批量导入成练习卡",
                "kind": "dataset",
            },
        ],
    },
    {
        "id": "generated",
        "name": "AI 生成套题（不含原书内容）",
        "license": "开源，生成而非分发",
        "items": [
            {
                "title": "ielts-ai-dataset：AI 生成的 JSON 套题",
                "url": "https://github.com/LuchoBazz/ielts-ai-dataset",
                "note": "按剑桥题型格式生成、明确声明不含原书内容的套题，适合练流程",
                "kind": "dataset",
            },
        ],
    },
]


def local_root(data_dir: Path) -> Path:
    return Path(data_dir) / "exam"


def resolve_file(data_dir: Path, folder: str, name: str) -> Path:
    """把「书架里的某个文件名」解析成真实路径，只允许书架四个目录里的文件。"""
    keys = {k for k, _, _ in LOCAL_FOLDERS}
    if folder not in keys:
        raise ValueError("文件夹不认识：只能是 pdf / audio / essays / speaking")
    safe = Path(str(name or "")).name  # 去掉 ../ 之类，只认单个文件名
    if not safe:
        raise ValueError("没给文件名")
    path = local_root(data_dir) / folder / safe
    if not path.is_file():
        raise FileNotFoundError(f"书架里没有这个文件：{safe}")
    return path


def read_text(data_dir: Path, folder: str, name: str, limit: int = 300_000) -> Dict[str, Any]:
    """读书架里的纯文本（题卡 / 字幕 / 范文）。二进制文件直说读不了，不做偷偷解析。"""
    path = resolve_file(data_dir, folder, name)
    if path.suffix.lower() not in {".txt", ".md", ".csv", ".srt", ".vtt", ".json"}:
        raise ValueError(f"{path.suffix or '这种'} 文件不是纯文本：只支持 txt / md / csv / srt / vtt / json")
    raw = path.read_text(encoding="utf-8", errors="replace")
    clipped = len(raw) > limit
    return {"ok": True, "name": path.name, "text": raw[:limit], "truncated": clipped}


def import_audio(data_dir: Path, audio_dir: Path, name: str, title: str = "") -> Dict[str, Any]:
    """把书架里的音频复制进应用的音频目录，返回可播放的 /audio/ URL。

    复制而不是移动：书架是用户自己的目录，程序删缓存时不能把原文件带走。
    """
    src = resolve_file(data_dir, "audio", name)
    if src.suffix.lower() not in _AUDIO_EXT:
        raise ValueError(f"{src.suffix or '这种'} 不是音频：音频只支持 mp3 / m4a / wav / flac / ogg / aac")
    stem = re.sub(r"[^A-Za-z0-9_-]+", "_", src.stem)[:32] or "audio"
    filename = f"shelf_{stem}_{uuid4().hex[:8]}{src.suffix.lower()}"
    dest = Path(audio_dir) / filename
    Path(audio_dir).mkdir(parents=True, exist_ok=True)
    shutil.copyfile(src, dest)
    subtitle: Dict[str, str] | None = None
    for ext in (".srt", ".vtt", ".txt"):
        sib = src.with_suffix(ext)
        if sib.is_file():
            try:
                text = sib.read_text(encoding="utf-8", errors="replace")[:300_000]
            except OSError:
                text = ""
            if text.strip():
                subtitle = {"name": sib.name, "text": text}
                break
    return {
        "ok": True,
        "audioUrl": f"/audio/{filename}",
        "filename": filename,
        "kb": max(1, round(dest.stat().st_size / 1024)),
        "title": (title or src.stem).strip()[:80],
        "subtitle": subtitle,
    }


def ensure_dirs(data_dir: Path) -> Path:
    root = local_root(data_dir)
    for key, _, _ in LOCAL_FOLDERS:
        (root / key).mkdir(parents=True, exist_ok=True)
    return root


_AUDIO_EXT = {".mp3", ".m4a", ".wav", ".flac", ".ogg", ".aac"}
_DOC_EXT = {".pdf", ".txt", ".md", ".docx", ".epub"}


def _list_files(folder: Path, limit: int = 40) -> List[Dict[str, Any]]:
    if not folder.exists():
        return []
    items = []
    for p in sorted(folder.iterdir()):
        if not p.is_file():
            continue
        ext = p.suffix.lower()
        if ext not in _AUDIO_EXT and ext not in _DOC_EXT:
            continue
        try:
            size = p.stat().st_size
        except OSError:
            size = 0
        items.append({"name": p.name, "kb": max(1, round(size / 1024)), "kind": "audio" if ext in _AUDIO_EXT else "doc"})
        if len(items) >= limit:
            break
    return items


def payload(data_dir: Path) -> Dict[str, Any]:
    """给前端的整块数据：引用清单 + 本地书架现状。"""
    root = local_root(data_dir)
    folders = []
    for key, name, hint in LOCAL_FOLDERS:
        path = root / key
        files = _list_files(path)
        folders.append(
            {
                "key": key,
                "name": name,
                "path": str(path),
                "hint": hint,
                "count": len(files),
                "files": files,
            }
        )
    return {
        "categories": CATEGORIES,
        "local": {
            "root": str(root),
            "exists": root.exists(),
            "folders": folders,
            "how_to": [
                "官方样题或你买的正版电子版，下载后把 PDF 放「真题 PDF」文件夹，音频放「真题音频」",
                "范文（含数据集或老师批改稿）放「写作范文」，按题号命名，例如 task2-2026-03-07-环境.md",
                "口语题卡放「口语题卡」，一行一题即可，导入练习时直接复制题面",
                "应用只负责列清单和打开目录，不上传、不解析、不随包分发任何版权内容",
            ],
        },
        "note": "剑桥雅思真题册是商业出版物，本项目不提供、也不链接盗版扫描件；官方免费样题 + 你自己的正版文件，是唯一干净的组合。",
    }
