$ErrorActionPreference = "Stop"
$BackendDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $BackendDir

if (-not (Test-Path ".\.venv\Scripts\python.exe")) {
    Write-Host "Creating Python virtual environment..."
    python -m venv .venv
    .\.venv\Scripts\pip.exe install -r requirements.txt
}

Write-Host "Starting ClipPulse backend on http://127.0.0.1:8095 ..."
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8095 --reload
