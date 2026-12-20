$ErrorActionPreference = "Stop"
$projectDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$appPath = Join-Path $projectDir "src\App.jsx"
$outPath = Join-Path $projectDir "standalone.html"

$appCode = Get-Content -Path $appPath -Raw -Encoding UTF8
$inlineApp = $appCode -replace 'export default function App\(', 'function App('
$inlineApp += "`r`nimport ReactDOMClient from 'react-dom/client';`r`nReactDOMClient.createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);`r`n"

$htmlHeader = @'
<!doctype html>
<html lang="vi">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64' fill='none'%3E%3Crect width='64' height='64' rx='16' fill='%23155ec4'/%3E%3Cpath d='M32 15L10 25.5L32 36L54 25.5L32 15Z' fill='%23ffffff'/%3E%3Cpath d='M18 31V41.5C18 45.5 24.3 49 32 49C39.7 49 46 45.5 46 41.5V31L32 37.8L18 31Z' fill='%23bfdbfe'/%3E%3C/svg%3E" />
    <title>EduClass — Quản lý lớp học thông minh (TH Võ Thị Sáu)</title>
    <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
    <style>
      ::-webkit-scrollbar { width: 7px; height: 7px; }
      ::-webkit-scrollbar-track { background: #f1f5f9; }
      ::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 9999px; }
      ::-webkit-scrollbar-thumb:hover { background: #94a3b8; }
    </style>
    <script type="importmap">
      {
        "imports": {
          "react": "https://esm.sh/react@18.3.1",
          "react-dom": "https://esm.sh/react-dom@18.3.1",
          "react-dom/client": "https://esm.sh/react-dom@18.3.1/client",
          "lucide-react": "https://esm.sh/lucide-react@0.479.0?deps=react@18.3.1",
          "recharts": "https://esm.sh/recharts@2.15.1?deps=react@18.3.1,react-dom@18.3.1",
          "firebase/app": "https://esm.sh/firebase@11.4.0/app",
          "firebase/auth": "https://esm.sh/firebase@11.4.0/auth",
          "firebase/firestore": "https://esm.sh/firebase@11.4.0/firestore",
          "xlsx": "https://esm.sh/xlsx@0.18.5"
        }
      }
    </script>
    <script src="https://unpkg.com/@babel/standalone@7.26.9/babel.min.js"></script>
  </head>
  <body class="bg-[#eef4fb] text-slate-800 antialiased">
    <div id="root">
      <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;color:#132a4e;font-weight:700;font-size:14px;">
        Đang khởi tạo giao diện EduClass (16 lớp · 680 học sinh)...
      </div>
    </div>
    <script type="text/babel" data-type="module" data-presets="react">
'@

$htmlFooter = @'
    </script>
  </body>
</html>
'@

$fullHtml = $htmlHeader + "`r`n" + $inlineApp + "`r`n" + $htmlFooter
[System.IO.File]::WriteAllText($outPath, $fullHtml, [System.Text.UTF8Encoding]::new($false))
Write-Host "Synced standalone.html from src/App.jsx ($(([System.IO.FileInfo]$outPath).Length) bytes)"
