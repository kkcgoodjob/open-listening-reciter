# 发版流程（Windows 主机 / 云主机分工）

- **云主机**：改代码、跑测试、`git push`。`python3 -m pytest -q` + `node --test tests/*.test.js` 必须全绿。
- **Windows 主机**：打便携包（PyInstaller 只能在 Windows 上产物）。

一条命令：

```powershell
pwsh -NoProfile -File scripts\release_windows.ps1 -Tag v0.8.0 -Stamp 20261206i `
  -Name "v0.8.0 — 提示脚手架 / 自动留白 / 多 take / 生词本" `
  -NotesFile D:\111\olr-demo\release_body4.md
```

脚本会：杀残留进程 → 拉代码 → PyInstaller → 拷 `libs` → 重播演示片 → 打 `_portable.zip` / `_source.zip` → 建或复用 Release → 传两个资产。

## 常见坑

- 先 `Get-Process IELTSRecite | Stop-Process -Force`，否则 `dist\IELTSRecite\data\recite.db` 被占用，PyInstaller 删不掉目录。
- 代理环境变量常指向已失效的 `127.0.0.1`，脚本已清空 `HTTP_PROXY/HTTPS_PROXY/ALL_PROXY`。
- token 走 `git credential fill`，打印日志里不要输出。
- 大文件偶发「远程主机强迫关闭」，脚本自带 3 次重试并重新取 `upload_url`。
- 便携包自检：启动 exe → `GET /api/health` 看 `version` → `GET /api/phoneme?word=photograph` 看 `source` 是否为 `cmudict`。
