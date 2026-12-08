"""给 start.bat 选一个能用的端口。

输出两列：`<port> <state>`，state 是 `new`（要新起一个服务）或 `running`（这个端口上已经是本程序）。

规则和桌面版 desktop_launcher.pick_port 一致：
- 端口空着 → 直接用它；
- 端口上已经是本程序（/api/health 的 mode 是 local_fullstack）→ 直接开浏览器，不再起第二个；
- 被别的程序占着 → 顺延 8001..8010。
"""

from __future__ import annotations

import json
import socket
import sys
import urllib.request

HOST = "127.0.0.1"
SPAN = 11


def port_in_use(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.3)
        return s.connect_ex((HOST, port)) == 0


def is_our_app(port: int) -> bool:
    try:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(f"http://{HOST}:{port}/api/health", timeout=1.2) as r:
            if r.status != 200:
                return False
            data = json.loads(r.read().decode("utf-8", "replace"))
            return data.get("mode") == "local_fullstack" and "version" in data
    except Exception:
        return False


def choose(preferred: int) -> tuple[int, str]:
    if is_our_app(preferred):
        return preferred, "running"
    for p in range(preferred, preferred + SPAN):
        if not port_in_use(p):
            return p, "new"
    return preferred, "new"


def main() -> int:
    preferred = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    port, state = choose(preferred)
    print(port, state)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
