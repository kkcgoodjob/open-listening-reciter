# -*- mode: python ; coding: utf-8 -*-
from PyInstaller.utils.hooks import collect_data_files
from PyInstaller.utils.hooks import collect_submodules

datas = [('static', 'static'), ('backend', 'backend')]
hiddenimports = ['focus_guard', 'uvicorn.logging', 'uvicorn.loops.auto', 'uvicorn.loops.asyncio', 'uvicorn.protocols.http.auto', 'uvicorn.protocols.http.h11_impl', 'uvicorn.protocols.websockets.auto', 'uvicorn.lifespan.on']
datas += collect_data_files('pip')
try:
    datas += collect_data_files('cmudict')
    hiddenimports += ['cmudict']
except Exception:
    pass  # 没装 cmudict 时退回规则 G2P，不阻塞打包
hiddenimports += collect_submodules('pip')
# PDF 学习笔记：reportlab 在函数里才 import，PyInstaller 静态分析看不见，这里显式带上
try:
    hiddenimports += collect_submodules('reportlab')
    datas += collect_data_files('reportlab')
except Exception:
    pass  # 没装 reportlab 时「导出 PDF 笔记」会报缺组件，不影响其它功能


a = Analysis(
    ['desktop_launcher.py'],
    pathex=[],
    binaries=[],
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=['faster_whisper', 'ctranslate2', 'av', 'matplotlib', 'tkinter'],
    noarchive=False,
    optimize=0,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='IELTSRecite',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)
coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=True,
    upx_exclude=[],
    name='IELTSRecite',
)
