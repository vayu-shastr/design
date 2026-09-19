$ErrorActionPreference = "Stop"
Write-Host "VELOXIS Rev 5.3.9 E-K75 Workbench local setup"
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw "Node.js is required." }
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw "npm is required." }
Write-Host "Node:" (node --version)
Write-Host "Installing local open-source dependencies..."
npm install
Write-Host "Running engine tests..."
npm test
Write-Host ""
Write-Host "Start with: npm run dev"
Write-Host "Open: http://127.0.0.1:8793"
Write-Host "Fusion/VAYU bridge expected at 127.0.0.1:8792 when CAD regeneration is required."
