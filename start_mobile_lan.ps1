# ==============================================================================
# 宿舍局域网手机访问一键启动脚本
# 用法：直接双击 start_mobile_lan.bat
# 说明：仅在本机局域网开启静态预览服务，关闭窗口即自动停止，不修改任何系统设置。
# ==============================================================================

param(
  [int]$Port = 8000
)

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$siteDir = Join-Path $root 'site'

if (-not (Test-Path $siteDir)) {
  Write-Host "未找到 site 目录：$siteDir" -ForegroundColor Red
  exit 1
}

$ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object {
    $_.IPAddress -notlike '127.*' -and
    $_.IPAddress -notlike '169.254.*' -and
    $_.InterfaceAlias -notmatch 'vEthernet|WSL|Loopback|Virtual|VMware'
  } |
  Select-Object -ExpandProperty IPAddress -Unique

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  2027 期末复习冲刺站 · 宿舍局域网手机访问服务已启动" -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "确保手机与本电脑连在同一个 Wi-Fi 或手机热点，用手机浏览器打开：" -ForegroundColor Yellow
Write-Host ""
if ($ips) {
  foreach ($ip in $ips) {
    Write-Host ("  >>>  http://{0}:{1}  <<<" -f $ip, $Port) -ForegroundColor White -BackgroundColor DarkBlue
  }
} else {
  Write-Host ("  未自动识别到局域网 IP，可打开 ipconfig 查看本机 IPv4 后访问 http://<IP>:{0}" -f $Port) -ForegroundColor Yellow
}
Write-Host ""
Write-Host "💡 手机打开后点浏览器菜单【添加到主屏幕】，即可像原生 App 一样离线刷卡！" -ForegroundColor Cyan
Write-Host "🛑 按 Ctrl+C 或直接关闭此窗口即可停止服务。" -ForegroundColor Gray
Write-Host "------------------------------------------------------------" -ForegroundColor DarkGray

if (Get-Command python -ErrorAction SilentlyContinue) {
  python -m http.server $Port --bind 0.0.0.0 --directory $siteDir
} elseif (Get-Command py -ErrorAction SilentlyContinue) {
  py -m http.server $Port --bind 0.0.0.0 --directory $siteDir
} else {
  Write-Host "未检测到 Python，请改用离线解压方式在手机本地打开 site/index.html。" -ForegroundColor Red
}
