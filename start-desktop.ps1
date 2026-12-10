$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$FrontendDir = Join-Path $RootDir "frontend"
$DesktopDir = Join-Path $RootDir "desktop"

if (-not (Test-Path (Join-Path $FrontendDir "dist\index.html"))) {
    Write-Host "Building frontend bundle..."
    Push-Location $FrontendDir
    if (-not (Test-Path ".\node_modules")) { npm install }
    npm run build
    Pop-Location
}

Push-Location $DesktopDir
if (-not (Test-Path ".\node_modules")) {
    Write-Host "Installing Electron desktop dependencies..."
    npm install
}
Write-Host "Launching ClipPulse Windows Desktop App..."
npm start
Pop-Location
