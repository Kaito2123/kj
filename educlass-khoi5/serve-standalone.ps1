param(
  [int]$Port = 5173,
  [switch]$OpenBrowser
)

$root = Split-Path -Parent $MyInvocation.MyCommand.Path

# Kiểm tra nếu cổng đã đang chạy EduClass thì mở thẳng trình duyệt
$tcpTest = New-Object System.Net.Sockets.TcpClient
try {
  $async = $tcpTest.BeginConnect("127.0.0.1", $Port, $null, $null)
  if ($async.AsyncWaitHandle.WaitOne(250, $false) -and $tcpTest.Connected) {
    $tcpTest.Close()
    $existingUrl = "http://localhost:$Port/"
    Write-Host "EduClass da dang chay tai $existingUrl"
    if ($OpenBrowser) { Start-Process $existingUrl }
    exit 0
  }
} catch {} finally {
  $tcpTest.Close()
}

$listener = New-Object System.Net.HttpListener
$prefix = "http://localhost:$Port/"
$listener.Prefixes.Add($prefix)
$listener.Start()
Write-Host "======================================================" -ForegroundColor Cyan
Write-Host " EduClass dang chay tai: $prefix" -ForegroundColor Green
Write-Host " Nhan Ctrl + C hoac dong cua so nay khi ngung su dung." -ForegroundColor Yellow
Write-Host "======================================================" -ForegroundColor Cyan

if ($OpenBrowser) {
  Start-Process $prefix
}

$mimeTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".jsx"  = "text/jsx; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".svg"  = "image/svg+xml"
  ".png"  = "image/png"
  ".ico"  = "image/x-icon"
}

try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $reqPath = $ctx.Request.Url.AbsolutePath.TrimStart('/')
    if ([string]::IsNullOrEmpty($reqPath) -or $reqPath -eq "index.html") {
      $reqPath = "standalone.html"
    }
    $relWin = $reqPath -replace '/', '\'
    $filePath = Join-Path $root $relWin
    if (-not (Test-Path $filePath -PathType Leaf)) {
      $publicCandidate = Join-Path (Join-Path $root "public") $relWin
      if (Test-Path $publicCandidate -PathType Leaf) {
        $filePath = $publicCandidate
      }
    }

    if (Test-Path $filePath -PathType Leaf) {
      $ext = [System.IO.Path]::GetExtension($filePath).ToLower()
      $ctx.Response.ContentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { "application/octet-stream" }
      $bytes = [System.IO.File]::ReadAllBytes($filePath)
      $ctx.Response.ContentLength64 = $bytes.Length
      $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } else {
      $ctx.Response.StatusCode = 404
    }
    $ctx.Response.OutputStream.Close()
  }
} finally {
  $listener.Stop()
}
