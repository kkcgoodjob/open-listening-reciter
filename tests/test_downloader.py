"""下载器：分段并发、Range 不支持时回退、断点续传、上限与取消。"""

from __future__ import annotations

import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

from backend import downloader as dl

PAYLOAD = bytes((i % 251) for i in range(6 * 1024 * 1024 + 123))


class _Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def do_GET(self) -> None:  # noqa: N802
        support = self.server.support_ranges  # type: ignore[attr-defined]
        rng = self.headers.get("Range", "")
        start, end = 0, len(PAYLOAD) - 1
        if support and rng.startswith("bytes="):
            spec = rng.split("=", 1)[1].split("-", 1)
            start = int(spec[0] or 0)
            end = int(spec[1]) if (len(spec) > 1 and spec[1]) else end
            end = min(end, len(PAYLOAD) - 1)
            body = PAYLOAD[start:end + 1]
            self.send_response(206)
            self.send_header("Content-Range", f"bytes {start}-{end}/{len(PAYLOAD)}")
        else:
            body = PAYLOAD
            self.send_response(200)
        self.send_header("Content-Type", "audio/mpeg")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Accept-Ranges", "bytes" if support else "none")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args) -> None:  # noqa: D401
        pass


@pytest.fixture()
def server():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)

    def start(support_ranges: bool) -> str:
        httpd.support_ranges = support_ranges  # type: ignore[attr-defined]
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        return f"http://127.0.0.1:{httpd.server_port}/a.mp3"

    yield start
    httpd.shutdown()
    httpd.server_close()


def test_parallel_download_writes_whole_file(server, tmp_path: Path) -> None:
    url = server(True)
    dest = tmp_path / "a.mp3"
    job = {}
    got = dl.Downloader(connections=4).download(url, dest, job=job)
    assert got == len(PAYLOAD)
    assert dest.read_bytes() == PAYLOAD
    assert job["total"] == len(PAYLOAD)
    assert 0 < job["progress"] <= 0.68
    assert not (tmp_path / "a.mp3.part").exists()


def test_falls_back_to_single_when_range_unsupported(server, tmp_path: Path) -> None:
    url = server(False)
    dest = tmp_path / "b.mp3"
    got = dl.Downloader(connections=8).download(url, dest)
    assert got == len(PAYLOAD)
    assert dest.read_bytes() == PAYLOAD


def test_resume_from_part_file(server, tmp_path: Path) -> None:
    url = server(True)
    dest = tmp_path / "c.mp3"
    part = tmp_path / "c.mp3.part"
    part.write_bytes(PAYLOAD[:100000])
    dl.Downloader(connections=8).download(url, dest)
    assert dest.read_bytes() == PAYLOAD


def test_size_cap_is_enforced(server, tmp_path: Path) -> None:
    url = server(True)
    with pytest.raises(RuntimeError, match="上限"):
        dl.Downloader(connections=4, max_bytes=1024).download(url, tmp_path / "d.mp3")


def test_cancel_raises_before_starting(server, tmp_path: Path) -> None:
    url = server(True)
    job = {"cancel": True}
    with pytest.raises(dl.DownloadCancelled):
        dl.Downloader().download(url, tmp_path / "e.mp3", job=job)


def test_parse_helpers() -> None:
    assert dl.parse_total_size("bytes 0-0/23123456") == 23123456
    assert dl.parse_total_size("") == 0
    assert dl.parse_content_range("bytes 100-199/2000") == (100, 199)
    with pytest.raises(ValueError):
        dl.parse_content_range("garbage")
