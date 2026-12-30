$ErrorActionPreference = 'SilentlyContinue'
Start-Process -FilePath 'cmd.exe' -ArgumentList '/c cd /d E:\Ai\tare\aitab && npm run dev -- --port 5188 --strictPort > vite-e2e.log 2>&1' -WindowStyle Hidden
Start-Process -FilePath 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' -ArgumentList @('--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-port=9333','--user-data-dir=E:\Ai\tare\aitab\.edge-test-profile','--window-size=1280,1080','http://127.0.0.1:5188')
Start-Sleep -Seconds 6
try { Write-Host ('VITE: ' + (Invoke-WebRequest -UseBasicParsing http://127.0.0.1:5188).StatusCode) } catch { Write-Host ('VITE ERR: ' + $_.Exception.Message) }
try { Write-Host ('CDP: ' + (Invoke-WebRequest -UseBasicParsing http://127.0.0.1:9333/json/version).StatusCode) } catch { Write-Host ('CDP ERR: ' + $_.Exception.Message) }