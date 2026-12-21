@echo off
rem Starts the checking service and the website, then opens the site.
rem Close the two new windows to stop them.
cd /d "%~dp0"
start "Checking service" /min "D:\conda-envs\agents\python.exe" -m uvicorn api.main:app --port 8000
start "Website" /min "D:\conda-envs\node\node.exe" web\node_modules\next\dist\bin\next dev web -H 127.0.0.1 -p 3000
timeout /t 6 /nobreak >nul
start "" http://127.0.0.1:3000
