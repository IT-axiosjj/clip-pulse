$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$FrontendDir = Join-Path $RootDir "frontend"
$BackendDir = Join-Path $RootDir "backend"

if (-not (Test-Path (Join-Path $FrontendDir "dist\index.html"))) {
    Write-Host "Building frontend for PC Web mode..."
    Push-Location $FrontendDir
    if (-not (Test-Path ".\node_modules")) { npm install }
    npm run build
    Pop-Location
}

Push-Location $BackendDir
if (-not (Test-Path ".\.venv\Scripts\python.exe")) {
    Write-Host "Creating Python virtual environment..."
    python -m venv .venv
    .\.venv\Scripts\pip.exe install -r requirements.txt
}

Write-Host "Starting ClipPulse PC Web on http://127.0.0.1:8095 ..."
Start-Process "http://127.0.0.1:8095"
.\.venv\Scripts\uvicorn.exe app.main:app --host 0.0.0.0 --port 8095
Pop-Location
