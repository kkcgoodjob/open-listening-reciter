"""focus_guard.py — 专注模式的系统级执行器（Windows 生效，其他平台静默降级）

三档的分工（与 static/focus.js 的效果表一一对应）：

  1 轻 —— 关系统通知（改注册表两个 toast 开关，退出时按原值还原）
  2 中 —— 再把别的窗口收起来：进入时最小化一次，之后新冒出来的窗口也压回去；
           但不拦快捷键，你主动切走跟谁看资料不会被拽回来
  3 深 —— 再加"手被按住"：低级键盘钩子吞掉 Alt+Tab / Win / Ctrl+Esc / Alt+F4，
           前台一旦不是本应用就抢回来；新启动的程序会被立刻最小化（用户态只能做到这一步，
           拦不住进程创建，别对用户吹成驱动级封锁）

安全阀（必须有，否则会把自己关在里面）：
  - Ctrl+Alt+Shift+Q 随时退出，任何档位都放行
  - 深档最长 4 小时自动放人（与 FocusCore.MAX_DEEP_MS 同口径）
  - 单独线程里挂了异常只降级不崩进程
"""
from __future__ import annotations

import logging
import sys
import threading
import time

log = logging.getLogger("focus_guard")

IS_WIN = sys.platform == "win32"

MAX_DEEP_SECONDS = 4 * 60 * 60

# 认得出"这是本应用窗口"的标题片段：浏览器普通标签页、应用模式窗口、本地地址都算
TITLE_HINTS = ("ielts recite", "open listening reciter", "127.0.0.1:8000", "localhost:8000")


class _State:
    level = 0
    since = 0.0
    supported = IS_WIN
    note = ""
    started = False


_lock = threading.RLock()
_state = _State()
_stop = threading.Event()
_threads: list[threading.Thread] = []
_saved_toasts: list = []
_hook_thread_id = 0


# ---------------------------------------------------------------- 注册表：通知开关
_TOAST_KEYS = (
    (r"SOFTWARE\Microsoft\Windows\CurrentVersion\Notifications\Settings",
     "NOC_GLOBAL_SETTING_TOASTS_ENABLED"),
    (r"SOFTWARE\Microsoft\Windows\CurrentVersion\PushNotifications", "ToastEnabled"),
)


def _set_toasts(enabled: bool) -> None:
    """关/开系统 toast。原值记下来，退出时还原；读不到就跳过，不报错。"""
    if not IS_WIN:
        return
    try:
        import winreg
    except Exception:  # pragma: no cover
        return
    global _saved_toasts
    for path, name in _TOAST_KEYS:
        try:
            key = winreg.CreateKeyEx(winreg.HKEY_CURRENT_USER, path, 0, winreg.KEY_ALL_ACCESS)
            try:
                prev, _ = winreg.QueryValueEx(key, name)
            except FileNotFoundError:
                prev = None
            if enabled is False or prev is not None:
                _saved_toasts.append((path, name, prev))
            winreg.SetValueEx(key, name, 0, winreg.REG_DWORD, 1 if enabled else 0)
            winreg.CloseKey(key)
        except Exception as exc:  # 组策略锁了、权限不够，都只是没关成
            log.info("toast toggle skipped %s: %s", name, exc)


def _restore_toasts() -> None:
    global _saved_toasts
    if not IS_WIN or not _saved_toasts:
        _saved_toasts = []
        return
    try:
        import winreg
    except Exception:  # pragma: no cover
        return
    for path, name, prev in _saved_toasts:
        try:
            key = winreg.CreateKeyEx(winreg.HKEY_CURRENT_USER, path, 0, winreg.KEY_ALL_ACCESS)
            if prev is None:
                try:
                    winreg.DeleteValue(key, name)
                except FileNotFoundError:
                    pass
            else:
                winreg.SetValueEx(key, name, 0, winreg.REG_DWORD, int(prev))
            winreg.CloseKey(key)
        except Exception as exc:
            log.info("toast restore skipped %s: %s", name, exc)
    _saved_toasts = []


# ---------------------------------------------------------------- Windows API
if IS_WIN:  # pragma: no cover - 只在 Windows 上跑
    import ctypes
    import ctypes.wintypes as wt

    user32 = ctypes.WinDLL("user32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)

    SW_MINIMIZE = 6
    SW_RESTORE = 9
    SW_SHOW = 5
    WM_QUIT = 0x0012
    WH_KEYBOARD_LL = 13
    GA_ROOT = 2

    WNDENUMPROC = ctypes.WINFUNCTYPE(ctypes.c_bool, wt.HWND, wt.LPARAM)
    HOOKPROC = ctypes.WINFUNCTYPE(ctypes.c_ssize_t, ctypes.c_int, wt.WPARAM, wt.LPARAM)

    class KBDLLHOOKSTRUCT(ctypes.Structure):
        _fields_ = [
            ("vkCode", wt.DWORD),
            ("scanCode", wt.DWORD),
            ("flags", wt.DWORD),
            ("time", wt.DWORD),
            ("dwExtraInfo", ctypes.c_void_p),
        ]

    SHELL_CLASSES = {
        "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd",
        "Windows.UI.Core.CoreWindow", "ApplicationFrameWindow_Shell",
    }

    def _window_text(hwnd) -> str:
        n = user32.GetWindowTextLengthW(hwnd)
        if n <= 0:
            return ""
        buf = ctypes.create_unicode_buffer(n + 1)
        user32.GetWindowTextW(hwnd, buf, n + 1)
        return buf.value or ""

    def _class_name(hwnd) -> str:
        buf = ctypes.create_unicode_buffer(256)
        user32.GetClassNameW(hwnd, buf, 256)
        return buf.value or ""

    def _is_own(hwnd) -> bool:
        title = _window_text(hwnd).strip().lower()
        if not title:
            return False
        return any(hint in title for hint in TITLE_HINTS)

    def _is_shell(hwnd) -> bool:
        return _class_name(hwnd) in SHELL_CLASSES

    def _visible_windows():
        found = []

        def _cb(hwnd, _lparam):
            if user32.IsWindowVisible(hwnd):
                found.append(hwnd)
            return True

        user32.EnumWindows(WNDENUMPROC(_cb), 0)
        return found

    def _own_hwnd():
        for hwnd in _visible_windows():
            if _is_own(hwnd):
                return hwnd
        return 0

    def _minimize_others(seen: set) -> int:
        """把别人家的可见窗口最小化一次；返回这次收了几扇。"""
        n = 0
        for hwnd in _visible_windows():
            if hwnd in seen or _is_own(hwnd) or _is_shell(hwnd):
                continue
            if not _window_text(hwnd).strip():
                continue
            if user32.IsIconic(hwnd):
                seen.add(hwnd)
                continue
            user32.ShowWindow(hwnd, SW_MINIMIZE)
            seen.add(hwnd)
            n += 1
        return n

    def _pull_forward(own) -> None:
        if not own:
            return
        try:
            user32.ShowWindow(own, SW_RESTORE)
            user32.SetForegroundWindow(own)
        except Exception:
            pass

    def _worker() -> None:
        seen: set = set()
        first = True
        while not _stop.is_set():
            level = _state.level
            try:
                own = _own_hwnd()
                if level >= 2:
                    # 中档只收拾"没见过的窗口"，不动用户主动切过去的旧窗口
                    _minimize_others(seen) if first or level >= 3 else _minimize_new(seen)
                    first = False
                if level >= 3:
                    fg = user32.GetForegroundWindow()
                    if own and fg != own and not _is_shell(fg) and not user32.IsIconic(own):
                        _pull_forward(own)
                    elif own and _window_text(fg) != "" and not _is_own(fg):
                        _pull_forward(own)
                if level >= 3 and _state.since and time.time() - _state.since > MAX_DEEP_SECONDS:
                    log.info("deep focus auto release after %ss", MAX_DEEP_SECONDS)
                    stop("超时自动解除", keep_level=False)
                    return
            except Exception as exc:  # 看门狗自己不能死
                log.info("focus watchdog hiccup: %s", exc)
            _stop.wait(0.8)

    def _minimize_new(seen: set) -> int:
        """只收拾新冒出来的窗口：用户切到老窗口查资料不算违规。"""
        n = 0
        for hwnd in _visible_windows():
            if hwnd in seen or _is_own(hwnd) or _is_shell(hwnd):
                continue
            if not _window_text(hwnd).strip():
                continue
            if user32.IsIconic(hwnd):
                seen.add(hwnd)
                continue
            user32.ShowWindow(hwnd, SW_MINIMIZE)
            seen.add(hwnd)
            n += 1
        return n

    def _hook_proc(code, wparam, lparam):
        if code < 0:
            return user32.CallNextHookEx(None, code, wparam, lparam)
        try:
            info = ctypes.cast(lparam, ctypes.POINTER(KBDLLHOOKSTRUCT)).contents
            vk = int(info.vkCode)
            down = wparam in (0x0100, 0x0104)  # WM_KEYDOWN / WM_SYSKEYDOWN
            alt = user32.GetAsyncKeyState(0x12) & 0x8000
            ctrl = user32.GetAsyncKeyState(0x11) & 0x8000
            shift = user32.GetAsyncKeyState(0x10) & 0x8000
            # 安全阀：Ctrl+Alt+Shift+Q 一律放行并退出
            if down and vk == 0x51 and alt and ctrl and shift:
                threading.Thread(target=stop, kwargs={"reason": "热键退出"}, daemon=True).start()
                return user32.CallNextHookEx(None, code, wparam, lparam)
            if _state.level >= 3:
                win_key = vk in (0x5B, 0x5C)          # 开始菜单 / Win 组合键的起点
                alt_tab = vk == 0x09 and alt          # 切窗口
                alt_f4 = vk == 0x73 and alt           # 关窗口
                ctrl_esc = vk == 0x1B and ctrl        # Ctrl+Esc 等价于开始菜单
                alt_esc = vk == 0x1B and alt          # Alt+Esc 循环切换
                if win_key or alt_tab or alt_f4 or ctrl_esc or alt_esc:
                    return 1  # 吞掉
        except Exception:
            pass
        return user32.CallNextHookEx(None, code, wparam, lparam)

    def _hook_thread() -> None:
        global _hook_thread_id
        try:
            _hook_thread_id = kernel32.GetCurrentThreadId()
            proc = HOOKPROC(_hook_proc)
            hook = user32.SetWindowsHookExW(WH_KEYBOARD_LL, proc, None, 0)
            if not hook:
                log.info("keyboard hook install failed: %s", ctypes.get_last_error())
                return
            msg = wt.MSG()
            while not _stop.is_set() and user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
                user32.TranslateMessage(ctypes.byref(msg))
                user32.DispatchMessageW(ctypes.byref(msg))
            user32.UnhookWindowsHookEx(hook)
        except Exception as exc:
            log.info("keyboard hook thread died: %s", exc)
        finally:
            _hook_thread_id = 0


def _start_worker(level: int) -> None:
    if not IS_WIN:
        return
    t = threading.Thread(target=_worker, name="focus-watchdog", daemon=True)
    t.start()
    _threads.append(t)
    if level >= 3:
        h = threading.Thread(target=_hook_thread, name="focus-hook", daemon=True)
        h.start()
        _threads.append(h)


# ---------------------------------------------------------------- 对外接口
def status() -> dict:
    with _lock:
        level = _state.level
        since = _state.since
        note = _state.note
    if not IS_WIN:
        note = note or "当前系统不是 Windows：只做应用内专注，锁窗与快捷键拦截不生效"
    return {
        "level": level,
        "supported": IS_WIN,
        "active": level >= 1,
        "since": int(since * 1000) if since else 0,
        "note": note,
        "maxDeepSeconds": MAX_DEEP_SECONDS,
    }


def apply(level, title: str = "") -> dict:
    """切到某一档。level 0 等于解除。"""
    try:
        n = int(round(float(level)))
    except Exception:
        n = 0
    n = max(0, min(3, n))

    if n == 0:
        return stop("手动关闭")

    with _lock:
        prev = _state.level
        _state.level = n
        _state.note = ""
        if n >= 1 and prev < 1:
            _set_toasts(False)
        if n >= 2:
            if not IS_WIN:
                _state.note = "当前系统不是 Windows：窗口收起与快捷键拦截不生效"
        if not _state.started:
            _state.started = True
            _stop.clear()
            _start_worker(n)
        _state.since = _state.since or time.time()
        if n >= 3 and IS_WIN and not _own_hwnd():
            _state.note = "没找到应用窗口标题，深档只拦快捷键，不抢前台"
        result = {
            "level": n,
            "supported": IS_WIN,
            "active": True,
            "since": int(_state.since * 1000),
            "note": _state.note,
            "maxDeepSeconds": MAX_DEEP_SECONDS,
        }
    log.info("focus level -> %s (%s)", n, title or "-")
    return result


def stop(reason: str = "", keep_level: bool = True) -> dict:
    with _lock:
        was = _state.level
        _state.level = 0
        _state.since = 0.0
        _state.note = "已解除"
        _stop.set()
        _restore_toasts()
        tid = _hook_thread_id
    if IS_WIN and tid:  # pragma: no cover
        try:
            import ctypes.wintypes as wt
            user32.PostThreadMessageW(tid, 0x0012, 0, 0)  # WM_QUIT
        except Exception:
            pass
    for t in list(_threads):
        if t.is_alive() and t.name != "focus-hook":
            t.join(timeout=0.3)
    _threads.clear()
    log.info("focus stop (%s) was=%s", reason or "-", 0 if keep_level else was)
    return status()
