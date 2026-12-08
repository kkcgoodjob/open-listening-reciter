"""start.bat 选端口的逻辑：8000 被别的程序占着要顺延，不能硬顶。"""

import importlib.util
import socket
from pathlib import Path

_ROOT = Path(__file__).resolve().parents[1]


def _load():
    spec = importlib.util.spec_from_file_location("pick_port", _ROOT / "pick_port.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


pick_port = _load()


def test_free_port_is_used():
    # 8123 一般没人占；真被占了就顺着往下找，但不许返回一个被占的
    port, state = pick_port.choose(8123)
    assert state == "new"
    assert 8123 <= port < 8123 + pick_port.SPAN


def test_busy_port_moves_on():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as held:
        held.bind(("127.0.0.1", 0))
        held.listen(64)  # backlog 要够：choose 会先探一次 HTTP，再探一次 TCP
        busy = held.getsockname()[1]
        port, state = pick_port.choose(busy)
        assert state == "new"
        assert port != busy
        assert busy < port < busy + pick_port.SPAN


def test_health_probe_ignores_foreign_server():
    # 不是本程序（没有 /api/health 或 mode 不对）就不能当成"已经在跑"
    assert pick_port.is_our_app(8123) is False
