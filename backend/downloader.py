"""音频下载器：优先多连接分段并发，失败/不支持 Range 时自动退回单连接。

为什么要有这个文件：
- 播客音频托管多是 CDN，单连接限速明显（实测 NPR 单连接 0.13 MB/s、8 连接 1.06 MB/s）。
- 大部分 CDN 响应头里 `accept-ranges` 是空的，但实发一个 Range 请求仍会返回 206，
  所以判断"能不能分段"必须真发一次请求，不能只看响应头。

对外只给两个入口：
- `Downloader(proxy=..., max_bytes=...)`
- `Downloader.download(url, dest, job=None)` —— 同步函数，异步调用方用 `asyncio.to_thread` 包一层。

`job` 是可选的进度字典（缓存任务会传），约定：
- 读 `job["pause"]`（True 时挂起）、`job["cancel"]`（True 时抛 `DownloadCancelled`）；
- 写 `bytes` / `total` / `progress`（下载段占总进度 0–0.68，和原实现一致）/ `speed_bps`。
"""

from __future__ import annotations

import os
import threading
import time
from pathlib import Path
from typing import Any, Dict, Optional
from urllib.parse import urlparse

import httpx

CHUNK_SIZE = 256 * 1024
MIN_PARALLEL_BYTES = 4 * 1024 * 1024
DEFAULT_CONNECTIONS = 8
DOWNLOAD_PROGRESS_CAP = 0.68


class DownloadCancelled(Exception):
    """用户点了取消。"""


class RangeUnsupported(Exception):
    """服务端不按 Range 返回 206。"""


def connections_pref() -> int:
    try:
        n = int(os.environ.get("IELTS_DL_CONNECTIONS", DEFAULT_CONNECTIONS))
    except ValueError:
        n = DEFAULT_CONNECTIONS
    return max(1, min(16, n))


def parse_total_size(content_range: str) -> int:
    """'bytes 0-0/23123456' -> 23123456；解析不出就返回 0。"""
    try:
        return int(content_range.rsplit("/", 1)[-1].strip())
    except (AttributeError, ValueError, IndexError):
        return 0


def parse_content_range(content_range: str) -> tuple[int, int]:
    """'bytes 100-199/2000' -> (100, 199)。"""
    try:
        spec = content_range.split(" ", 1)[1].split("/", 1)[0]
        start_s, end_s = spec.split("-", 1)
        return int(start_s), int(end_s)
    except (IndexError, ValueError):
        raise ValueError(f"无法解析 Content-Range: {content_range!r}")


class _Meter:
    """把累计字节换成 job 里的 bytes/progress/speed_bps，避免每块都写锁。"""

    def __init__(self, job: Optional[Dict[str, Any]], total: int) -> None:
        self.job = job
        self.total = total
        self.bytes = 0
        self._lock = threading.Lock()
        self._t_last = time.time()
        self._b_last = 0
        self._speed = 0.0
        if job is not None:
            job["total"] = total
            job["bytes"] = 0

    def add(self, n: int) -> None:
        with self._lock:
            self.bytes += n
            now = time.time()
            gap = now - self._t_last
            if gap >= 0.5:
                inst = (self.bytes - self._b_last) / gap
                self._speed = inst if self._speed == 0 else 0.6 * self._speed + 0.4 * inst
                self._t_last, self._b_last = now, self.bytes
            if self.job is None:
                return
            self.job["bytes"] = self.bytes
            if self.total:
                self.job["progress"] = round(
                    min(DOWNLOAD_PROGRESS_CAP, self.bytes / self.total * DOWNLOAD_PROGRESS_CAP), 3
                )
            if self._speed:
                self.job["speed_bps"] = int(self._speed)


class Downloader:
    def __init__(self, proxy: str = "", max_bytes: int | None = None,
                 connections: int | None = None, timeout: float = 120.0) -> None:
        self.proxy = proxy or ""
        self.max_bytes = max_bytes
        self.connections = connections or connections_pref()
        self.timeout = timeout

    # ------------------------------------------------------------------ 对外入口
    def download(self, url: str, dest: Path, job: Optional[Dict[str, Any]] = None) -> int:
        dest = Path(dest)
        dest.parent.mkdir(parents=True, exist_ok=True)
        tmp = dest.with_name(dest.name + ".part")

        # 断点续传只在"上次留下的 .part"存在时走单连接，逻辑简单且不会错位
        if tmp.exists() and tmp.stat().st_size > 0:
            return self._single(url, dest, tmp, job, resume=True)

        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https"):
            raise ValueError(f"不支持的地址：{url}")

        total, ranged, final_url = self._probe(url)
        # 探测时已经跟完跳转链，后面直接用最终地址，省掉每个分段的 2–3 次 302
        target = final_url or url
        if not ranged or not total or total < MIN_PARALLEL_BYTES or self.connections <= 1:
            return self._single(target, dest, tmp, job, resume=False, total_hint=total)

        self._ensure_cap(total)
        try:
            return self._parallel(target, dest, tmp, job, total)
        except RangeUnsupported:
            tmp.unlink(missing_ok=True)
            return self._single(url, dest, tmp, job, resume=False, total_hint=total)

    # ------------------------------------------------------------------ 探测
    def _client(self) -> httpx.Client:
        kwargs: Dict[str, Any] = {"timeout": self.timeout, "follow_redirects": True,
                                  "trust_env": False}
        if self.proxy:
            try:
                return httpx.Client(proxy=self.proxy, **kwargs)
            except TypeError:  # httpx < 0.26
                return httpx.Client(proxies=self.proxy, **kwargs)
        return httpx.Client(**kwargs)

    def _probe(self, url: str) -> tuple[int, bool, str]:
        """真发一个 Range: bytes=0-0，返回 (总字节, 是否支持分段, 跟完跳转后的地址)。"""
        try:
            with self._client() as client:
                resp = client.get(url, headers={"Range": "bytes=0-0"})
                final = str(resp.url)
                total = parse_total_size(resp.headers.get("content-range") or "")
                if resp.status_code == 206 and total:
                    return total, True, final
                if resp.status_code == 200:
                    cl = int(resp.headers.get("content-length") or 0)
                    return cl, False, final
                return 0, False, final
        except Exception:
            return 0, False, ""

    def _ensure_cap(self, total: int) -> None:
        if self.max_bytes and total > self.max_bytes:
            raise RuntimeError(f"音频超过 {self.max_bytes // (1024 * 1024)}MB 上限，已中止下载")

    # ------------------------------------------------------------------ 单连接
    def _single(self, url: str, dest: Path, tmp: Path,
                job: Optional[Dict[str, Any]], resume: bool,
                total_hint: int = 0) -> int:
        existing = tmp.stat().st_size if (resume and tmp.exists()) else 0
        headers = {"Range": f"bytes={existing}-"} if existing else {}
        meter = _Meter(job, total_hint + existing if total_hint else 0)
        meter.bytes = existing
        if job is not None:
            job["bytes"] = existing
        with self._client() as client, client.stream("GET", url, headers=headers) as resp:
            resp.raise_for_status()
            if existing and resp.status_code == 200:
                existing = 0
                meter.bytes = 0
                if job is not None:
                    job["bytes"] = 0
            total = int(resp.headers.get("content-length") or 0) + existing
            meter.total = total
            if job is not None:
                job["total"] = total
            if total:
                self._ensure_cap(total)
            with open(tmp, "ab" if existing else "wb") as f:
                for chunk in resp.iter_bytes(CHUNK_SIZE):
                    _check_cancel(job)
                    f.write(chunk)
                    meter.add(len(chunk))
                    if self.max_bytes and meter.bytes > self.max_bytes:
                        raise RuntimeError(
                            f"音频超过 {self.max_bytes // (1024 * 1024)}MB 上限，已中止下载"
                        )
        tmp.replace(dest)
        if job is not None:
            job["progress"] = DOWNLOAD_PROGRESS_CAP
        return meter.bytes

    # ------------------------------------------------------------------ 多连接
    def _parallel(self, url: str, dest: Path, tmp: Path,
                  job: Optional[Dict[str, Any]], total: int) -> int:
        _check_cancel(job)
        n = max(1, min(self.connections, total // (1024 * 1024) + 1))
        span = total // n
        ranges = []
        for i in range(n):
            start = i * span
            end = total - 1 if i == n - 1 else (start + span - 1)
            ranges.append((start, end))

        # 预分配目标文件，各线程 seek 到自己的段写入，省掉最后再拼一遍 IO
        with open(tmp, "wb") as f:
            f.truncate(total)

        meter = _Meter(job, total)
        stop = threading.Event()
        errors: list[BaseException] = []

        def worker(idx: int, start: int, end: int) -> None:
            attempt = 0
            while attempt < 3:
                attempt += 1
                try:
                    got = 0
                    with self._client() as client:
                        with client.stream("GET", url,
                                           headers={"Range": f"bytes={start}-{end}"}) as resp:
                            if resp.status_code != 206:
                                raise RangeUnsupported()
                            cr = resp.headers.get("content-range")
                            if cr:
                                real_start, _ = parse_content_range(cr)
                                if real_start != start:
                                    raise RangeUnsupported()
                            with open(tmp, "r+b") as f:
                                f.seek(start)
                                for chunk in resp.iter_bytes(CHUNK_SIZE):
                                    if stop.is_set():
                                        return
                                    _check_cancel(job)
                                    got += len(chunk)
                                    if got > end - start + 1:
                                        # 服务端把整个文件都吐过来了，分段会互相覆盖
                                        raise RangeUnsupported()
                                    f.write(chunk)
                                    meter.add(len(chunk))
                    if got != end - start + 1:
                        raise IOError(f"分段 {start}-{end} 只收到 {got} 字节")
                    return
                except DownloadCancelled:
                    stop.set()
                    errors.append(DownloadCancelled())
                    return
                except RangeUnsupported:
                    stop.set()
                    errors.append(RangeUnsupported())
                    return
                except Exception as exc:  # 网络抖动：把这一段从头再试
                    if attempt >= 3:
                        stop.set()
                        errors.append(exc)
                        return
                    time.sleep(1.0)

        threads = [threading.Thread(target=worker, args=(i, s, e), daemon=True)
                   for i, (s, e) in enumerate(ranges)]
        for t in threads:
            t.start()
        for t in threads:
            while t.is_alive():
                t.join(0.2)
                if job and job.get("cancel"):
                    stop.set()
        for exc in errors:
            if isinstance(exc, RangeUnsupported):
                raise exc
            if isinstance(exc, DownloadCancelled):
                raise exc

        if errors:
            raise errors[0]
        if tmp.stat().st_size != total:
            raise IOError(f"文件大小不符：期望 {total}，实际 {tmp.stat().st_size}")
        tmp.replace(dest)
        if job is not None:
            job["progress"] = DOWNLOAD_PROGRESS_CAP
            job["bytes"] = total
        return total


def _check_cancel(job: Optional[Dict[str, Any]]) -> None:
    """挂起时原地等待；取消时抛异常。"""
    if job is None:
        return
    while job.get("pause") and not job.get("cancel"):
        time.sleep(0.2)
    if job.get("cancel"):
        raise DownloadCancelled()


def download(url: str, dest: Path, proxy: str = "", max_bytes: int | None = None,
             job: Optional[Dict[str, Any]] = None) -> int:
    """一行式调用，给不关心连接数配置的地方用。"""
    return Downloader(proxy=proxy, max_bytes=max_bytes).download(url, dest, job=job)
