@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 22 or 24 first.
  pause
  exit /b 1
)
echo Local CS2 scan. Use an IP approved in your Firepulse console.
echo The output is saved in out\index.html. Refresh the file to view each scan.
echo Press Ctrl+C to stop. No automatic uploads.
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; if(-not $env:FIREPULSE_API_KEY){$s=Read-Host 'Firepulse API key (hidden)' -AsSecureString; $env:FIREPULSE_API_KEY=[System.Net.NetworkCredential]::new('', $s).Password}; try { & node.exe ./watch.js; $code=$LASTEXITCODE } finally { Remove-Item Env:FIREPULSE_API_KEY -ErrorAction SilentlyContinue }; exit $code"
if errorlevel 1 pause
endlocal
