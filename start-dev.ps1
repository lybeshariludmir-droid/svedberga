# start-dev.ps1 — installs dependencies and starts Vite dev server
Write-Host "Running: npm install"
npm install
if ($LASTEXITCODE -ne 0) {
  Write-Error "npm install failed with exit code $LASTEXITCODE"
  exit $LASTEXITCODE
}

Write-Host "Starting dev server: npm run dev"
npm run dev
