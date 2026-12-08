# 一键发版（在 Windows 主机上跑）：拉代码 → PyInstaller → 打包两个 zip → 建/补 GitHub Release
# 用法：pwsh -NoProfile -File scripts\release_windows.ps1 -Tag v0.8.0 -Stamp 20261206i -Name "v0.8.0 — 提示脚手架 / 自动留白 / 多 take / 生词本"
# 仓库目录默认取脚本所在目录的上一级，换机器/换盘符不用改脚本。
param(
  [Parameter(Mandatory = $true)][string]$Tag,
  [Parameter(Mandatory = $true)][string]$Stamp,
  [Parameter(Mandatory = $true)][string]$Name,
  [string]$RepoDir = (Split-Path -Parent $PSScriptRoot),
  [string]$OutDir = 'D:\111\视频剪辑',
  [string]$NotesFile = ''
)
$ErrorActionPreference = 'Stop'
$env:HTTP_PROXY = ''; $env:HTTPS_PROXY = ''; $env:ALL_PROXY = ''
Set-Location $RepoDir

Get-Process IELTSRecite -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 2
git -c http.proxy= -c https.proxy= pull --ff-only

& .\.venv\Scripts\python.exe -m PyInstaller --noconfirm IELTSRecite.spec
if (Test-Path 'release\IELTSRecite\libs') { Copy-Item 'release\IELTSRecite\libs' 'dist\IELTSRecite\libs' -Recurse -Force }
if (Test-Path 'D:\111\olr-demo\reseed_portable.py') { & .\.venv\Scripts\python.exe 'D:\111\olr-demo\reseed_portable.py' }

$portable = Join-Path $OutDir "IELTSRecite_${Stamp}_portable.zip"
$source = Join-Path $OutDir "IELTSRecite_${Stamp}_source.zip"
foreach ($p in @($portable, $source)) { if (Test-Path $p) { Remove-Item $p -Force } }
Compress-Archive -Path 'dist\IELTSRecite\*' -DestinationPath $portable -CompressionLevel Optimal
git archive --format=zip -o $source HEAD

$cred = "protocol=https`nhost=github.com`n`n" | git credential fill
$token = ($cred | Where-Object { $_ -like 'password=*' }) -replace '^password=', ''
if (-not $token) { throw 'no github token' }
$headers = @{ Authorization = "token $token"; 'User-Agent' = 'olr-release'; Accept = 'application/vnd.github+json' }
$api = 'https://api.github.com/repos/kkcgoodjob/open-listening-reciter/releases'
$body = if ($NotesFile -and (Test-Path $NotesFile)) { Get-Content -LiteralPath $NotesFile -Raw -Encoding UTF8 } else { "$Name`n`n见仓库 CHANGELOG。" }

$existing = $null
try { $existing = Invoke-RestMethod -Uri "$api/tags/$Tag" -Headers $headers } catch {}
if (-not $existing) {
  $payload = [ordered]@{ tag_name = $Tag; target_commitish = 'main'; name = $Name; draft = $false; prerelease = $false; body = $body } | ConvertTo-Json -Depth 4
  $release = Invoke-RestMethod -Method Post -Uri $api -Headers $headers -ContentType 'application/json; charset=utf-8' -Body ([System.Text.Encoding]::UTF8.GetBytes($payload))
} else {
  $release = $existing
}
"release: $($release.html_url)"

$upload = $release.upload_url -replace '\{.*$', ''
foreach ($file in @($portable, $source)) {
  $leaf = Split-Path -Leaf $file
  $bytes = [System.IO.File]::ReadAllBytes($file)
  for ($i = 1; $i -le 3; $i++) {
    try {
      $up = Invoke-RestMethod -Method Post -Uri ("{0}?name={1}" -f $upload, $leaf) -Headers $headers -ContentType 'application/zip' -Body $bytes
      "uploaded: $($up.name) $([math]::Round($up.size/1MB,1)) MB"
      break
    } catch {
      "retry $i $leaf : $($_.Exception.Message)"
      Start-Sleep -Seconds 3
      $rel = Invoke-RestMethod -Uri "$api/tags/$Tag" -Headers $headers
      $upload = $rel.upload_url -replace '\{.*$', ''
    }
  }
}
