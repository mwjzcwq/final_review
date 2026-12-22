# ==============================================================================
# 一键重新打包脚本：将 site/ 打包为当前目录下的 final_review_share.zip
# 用法：在 PowerShell 中进入 E:\AI_Workspace\final-review 运行 .\pack_share.ps1
# ==============================================================================

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$siteDir = Join-Path $root 'site'
$zipPath = Join-Path $root 'final_review_share.zip'

if (-not (Test-Path $siteDir)) {
  Write-Error "未找到 site 目录：$siteDir"
}

if (Test-Path $zipPath) {
  Remove-Item -LiteralPath $zipPath -Force
}

Compress-Archive -Path $siteDir -DestinationPath $zipPath -CompressionLevel Optimal
$sizeKB = [math]::Round((Get-Item $zipPath).Length / 1KB, 1)
Write-Host "✅ 打包完成：$zipPath ($sizeKB KB)" -ForegroundColor Green
Write-Host "💡 发给室友后，请提醒对方先【全部解压】，再双击 site/index.html 即可断网直接使用。" -ForegroundColor Cyan
