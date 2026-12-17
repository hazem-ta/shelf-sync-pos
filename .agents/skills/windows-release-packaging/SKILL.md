---
name: windows-release-packaging
description: >-
  Use this skill whenever building, updating, verifying, or troubleshooting the
  standalone Windows client installer (ShopManager-Setup.exe), VBS launchers,
  or Inno Setup configuration for this repository.
---

# Windows Release Packaging Workflow

Follow this workflow whenever preparing `dist\ShopManager-Setup.exe` for client delivery or modifying launcher/packaging files (`packaging/`, `start.vbs`, `stop.vbs`, `src/lib/browser.js`).

Detailed runbook: [my_docs/RELEASE-AND-SHIPPING.md](../../../my_docs/RELEASE-AND-SHIPPING.md).

## 1. Critical File Encoding Rules

- **`.vbs` files with Arabic text** (`start.vbs`, `stop.vbs`, `packaging/app-launcher.vbs`, `packaging/app-stop.vbs`) **MUST** be saved as **UTF-16LE with BOM (`FF FE`)**.
  - Never write `.vbs` files with UTF-8 tools without re-encoding via PowerShell:
    `[System.IO.File]::WriteAllText($path, $content, [System.Text.UnicodeEncoding]::new($false, $true))`
- **`packaging/installer.iss`** **MUST** be saved as **UTF-8 with BOM (`EF BB BF`)** so Inno Setup parses Arabic strings cleanly:
  - `[System.Text.UTF8Encoding]::new($true)`

## 2. Browser Launch Behavior

- Both `src/lib/browser.js` and the `.vbs` launchers open `http://127.0.0.1:3000/` in a **normal browser tab** using whatever default browser is configured on the client laptop (never `--app=` mode).

## 3. Build & Verify Release

1. Ensure dependencies and tests pass:
   ```powershell
   npm install
   npm test
   ```
2. Build the staged folder and compile `dist\ShopManager-Setup.exe` (auto-detects Inno Setup 7 or 6, prunes `devDependencies` offline via `npm prune --omit=dev`, bundles `runtime\node.exe`):
   ```powershell
   npm run build:release
   ```
3. Verify encodings, staged contents, and `better-sqlite3` prebuild:
   ```powershell
   foreach ($f in @('start.vbs','stop.vbs','packaging\app-launcher.vbs','packaging\app-stop.vbs')) {
     $b = [System.IO.File]::ReadAllBytes($f)
     Write-Output "$f : UTF16LE-BOM=$($b[0] -eq 0xFF -and $b[1] -eq 0xFE)"
   }
   $iss = [System.IO.File]::ReadAllBytes('packaging\installer.iss')
   Write-Output "installer.iss : UTF8-BOM=$($iss[0] -eq 0xEF -and $iss[1] -eq 0xBB -and $iss[2] -eq 0xBF)"
   Write-Output "nodemon_absent=$(-not (Test-Path 'dist\ShopManager\node_modules\nodemon'))"
   Write-Output "sqlite_prebuild=$(Test-Path 'dist\ShopManager\node_modules\better-sqlite3\prebuilds\win32-x64.node')"
   Write-Output "setup_exe=$(Test-Path 'dist\ShopManager-Setup.exe')"
   ```
4. Smoke-test the staged `runtime\node.exe` against an isolated temp directory (never touch `data\shop.db`):
   ```powershell
   $tmp = Join-Path $env:TEMP ('shelf-sync-smoke-' + [guid]::NewGuid().ToString('N'))
   New-Item -ItemType Directory -Path $tmp | Out-Null
   try {
     $env:SHOP_DATA_DIR = $tmp
     $env:SHOP_BACKUP_DIR = $tmp
     & 'dist\ShopManager\runtime\node.exe' -e "require('./dist/ShopManager/src/app'); const db = require('./dist/ShopManager/src/db'); console.log('STAGED_OK', db.prepare('SELECT COUNT(*) AS c FROM units').get().c); db.close();"
   } finally {
     Remove-Item Env:SHOP_DATA_DIR -ErrorAction SilentlyContinue
     Remove-Item Env:SHOP_BACKUP_DIR -ErrorAction SilentlyContinue
     Remove-Item -Path $tmp -Recurse -Force -ErrorAction SilentlyContinue
   }
   ```

## 4. Client Delivery Notes

- Ship **only** `dist\ShopManager-Setup.exe` (do **not** send `dist\ShopManager\`).
- Client data lives in `%LOCALAPPDATA%\ShopManager\data\shop.db` so updates preserve data; Windows Uninstall prompts (defaulting to **No**) to wipe data if starting fresh.
