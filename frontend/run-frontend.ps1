$ErrorActionPreference = "Stop"
$FrontendDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $FrontendDir

if (-not (Test-Path ".\node_modules")) {
    Write-Host "Installing frontend dependencies..."
    npm install
}

Write-Host "Starting ClipPulse frontend on http://127.0.0.1:5175 ..."
npm run dev
