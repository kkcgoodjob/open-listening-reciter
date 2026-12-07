"""桌面版入口（PyInstaller 打包用）。

能力：
1. 默认：起本地 FastAPI 服务 -> 等服务就绪 -> 打开浏览器
2. `IELTSRecite.exe --pip install --target ...`：把打包进来的 pip 当成可用解释器，
   让没装 Python 的机器也能装可选组件（faster-whisper / av）。
3. 启动时把 data/libs 注入 sys.path 与 DLL 搜索路径，装完组件立刻生效。
"""

import json
import os
import socket
import sys
import threading
import time
import webbrowser
from pathlib import Path

FROZEN = getattr(sys, "frozen", False)
BUNDLE_DIR = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
APP_DIR = Path(sys.executable).resolve().parent if FROZEN else Path(__file__).resolve().parent


def _resolve_data_dir() -> Path:
    raw = os.environ.get("IELTS_DATA_DIR") or ""
    if not raw:
        try:
            raw = json.loads((APP_DIR / "config.json").read_text(encoding="utf-8")).get("data_dir") or ""
        except Exception:
            raw = ""
    if not raw:
        return APP_DIR / "data"
    p = Path(str(raw)).expanduser()
    return p if p.is_absolute() else (APP_DIR / p)


DATA_DIR = _resolve_data_dir()
LIBS_DIR = APP_DIR / "libs"  # 组件跟程序走，换缓存目录不受影响
# 不在这里设置 IELTS_DATA_DIR：后端按 env > config.json > data/ 自己解析，设置面板才能改得动

if not os.environ.get("HF_ENDPOINT"):
    os.environ["HF_ENDPOINT"] = os.environ.get("IELTS_HF_ENDPOINT", "https://hf-mirror.com")
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

HOST = "127.0.0.1"
PORT = int(os.environ.get("IELTS_PORT") or 8000)
URL = f"http://{HOST}:{PORT}"  # main() 选定端口后会改写
LOG_PATH = APP_DIR / "app.log"

# --windowed 打包后 sys.stdout / stderr 是 None，任何 print 都会抛异常
if sys.stdout is None or sys.stderr is None:
    _devnull = open(os.devnull, "w", encoding="utf-8")
    if sys.stdout is None:
        sys.stdout = _devnull
    if sys.stderr is None:
        sys.stderr = _devnull


def log(msg: str) -> None:
    try:
        print(msg, flush=True)
    except Exception:
        pass
    try:
        with open(LOG_PATH, "a", encoding="utf-8") as f:
            f.write(time.strftime("[%Y-%m-%d %H:%M:%S] ") + msg + "\n")
    except Exception:
        pass


def add_dll_dirs(root: Path) -> None:
    """把 libs 下所有含 dll 的目录注册进 DLL 搜索路径（av/ctranslate2/onnxruntime 需要）。"""
    if not root.exists():
        return
    dirs = [root]
    for p in root.rglob("*"):
        try:
            if p.is_dir() and any(p.glob("*.dll")):
                dirs.append(p)
        except Exception:
            continue
    for d in dirs:
        try:
            os.add_dll_directory(str(d))
        except Exception:
            pass


def inject_libs() -> None:
    if LIBS_DIR.exists():
        if str(LIBS_DIR) in sys.path:
            sys.path.remove(str(LIBS_DIR))
        # 追加而不是插到最前：组件自带的依赖不能盖过程序内置的版本
        sys.path.append(str(LIBS_DIR))
        add_dll_dirs(LIBS_DIR)


def _stub_distlib_scripts() -> None:
    """frozen 模式下 distlib 找不到自己的 ResourceFinder，导入即崩。

    distlib.scripts 在我们这条链路里只用于生成 Windows 的 .exe 启动器脚本，
    而 libs 目录里的包（faster-whisper/av/ctranslate2…）都没有 console_scripts，
    所以直接给一个空实现的替身，让它能导入下去。
    """
    import types

    name = "pip._vendor.distlib.scripts"
    if name in sys.modules:
        return
    mod = types.ModuleType(name)

    class ScriptMaker:  # noqa: D401
        WRAPPERS = {}

        def __init__(self, *args, **kwargs):
            self.source_dir = kwargs.get("source_dir") or (args[0] if args else None)
            self.target_dir = kwargs.get("target_dir") or (args[1] if len(args) > 1 else None)

        def make(self, specification, options=None):
            return []

        def make_multiple(self, specifications, options=None):
            return []

    mod.ScriptMaker = ScriptMaker
    mod.WRAPPERS = {}
    mod.enquote_executable = lambda path: path
    sys.modules[name] = mod


def run_pip(argv) -> int:
    """把 exe 自己当解释器跑 pip（frozen 模式下没有别的解释器可用）。"""
    inject_libs()
    _stub_distlib_scripts()
    try:
        from pip._internal.cli.main import main as pip_main
    except Exception as exc:  # pragma: no cover
        log(f"pip 不可用：{type(exc).__name__}: {exc}")
        return 3
    try:
        return int(pip_main(list(argv)) or 0)
    except SystemExit as exc:  # pip 正常退出会 raise SystemExit
        return int(exc.code or 0)


# --pip 子命令要在导入任何重活之前处理掉
if len(sys.argv) > 1 and sys.argv[1] == "--pip":
    sys.exit(run_pip(sys.argv[2:]))

if str(BUNDLE_DIR) not in sys.path:
    sys.path.insert(0, str(BUNDLE_DIR))
inject_libs()


def port_in_use(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.3)
        return s.connect_ex((HOST, port)) == 0


def is_our_app(port: int) -> bool:
    """端口上跑的是不是本程序：只看 /api/health 的 mode。"""
    import json as _json
    import urllib.request

    try:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))  # 本机检查不走系统代理
        with opener.open(f"http://{HOST}:{port}/api/health", timeout=1.2) as r:
            if r.status != 200:
                return False
            data = _json.loads(r.read().decode("utf-8", "replace"))
            return data.get("mode") == "local_fullstack" and "version" in data
    except Exception:
        return False


def pick_port(preferred: int):
    """返回 (port, already_running, error)。

    8000 被本程序占着 → 直接开；被别的程序占着 → 顺延到 8001..8010，
    避免浏览器打到一个不属于我们的端口上显示“无法访问/没联网”。
    """
    if not port_in_use(preferred):
        return preferred, False, None
    if is_our_app(preferred):
        return preferred, True, None
    for p in range(preferred + 1, preferred + 11):
        if not port_in_use(p):
            return p, False, None
    return None, False, f"端口 {preferred}–{preferred + 10} 都被占用"


def alert(text: str) -> None:
    """窗口版没有控制台，出错时至少弹一个框，并指向 app.log。"""
    log(text)
    try:
        import ctypes
        ctypes.windll.user32.MessageBoxW(0, text, "IELTS Recite", 0x10)
    except Exception:
        pass


def open_browser_when_ready(url: str, timeout: float = 60.0) -> bool:
    import urllib.request

    deadline = time.time() + timeout
    ready = False
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    while time.time() < deadline:
        try:
            with opener.open(f"{url}/api/health", timeout=1) as r:
                if r.status == 200:
                    ready = True
                    break
        except Exception:
            time.sleep(0.4)
    if ready:
        webbrowser.open(url)
    else:
        alert(f"本地服务启动超时。\n日志：{LOG_PATH}\n\n可以关掉窗口重开一次；若反复失败，把 app.log 发给我。")
        webbrowser.open(url)
    return ready


def main() -> None:
    global URL
    port, already, err = pick_port(PORT)
    if err:
        alert(f"{err}。\n请关掉占用端口的程序再打开，或在同目录 config.json 里设置 IELTS_PORT。")
        return
    URL = f"http://{HOST}:{port}"
    if already:
        log(f"已在运行 -> {URL}")
        webbrowser.open(URL)
        return

    from backend.main import app  # noqa: WPS433
    import uvicorn

    log(f"IELTS Recite -> {URL}")
    log(f"data dir -> {DATA_DIR}")
    log(f"extra libs -> {LIBS_DIR} (exists={LIBS_DIR.exists()})")

    threading.Thread(target=open_browser_when_ready, args=(URL,), daemon=True).start()
    uvicorn.run(app, host=HOST, port=port, log_level="warning", log_config=None)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        alert("启动失败：\n" + __import__("traceback").format_exc() + f"\n\n日志：{LOG_PATH}")
        raise
