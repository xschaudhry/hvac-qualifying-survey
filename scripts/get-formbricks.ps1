# Re-downloads the MIT Formbricks survey engine into pb_public/vendor and checks the npm integrity hash.
$ErrorActionPreference = 'Stop'
$Version = '1.99.0'
$Expected = 'sha512-5RL7c4Qwtu532SwCwLTw7L/SK6MyeZZS1E50/mKhh0riyl8BU79xT31vmAgJpo3apXXphNZl0yeExvZmKVlyCQ=='
$Root = Split-Path -Parent $PSScriptRoot
$Dest = Join-Path $Root 'pb_public\vendor\formbricks-surveys'
$Tmp = Join-Path ([IO.Path]::GetTempPath()) "formbricks-surveys-$Version"
New-Item -ItemType Directory -Force $Tmp, $Dest | Out-Null
Push-Location $Tmp
try {
  $info = npm pack "@formbricks/surveys@$Version" --json | ConvertFrom-Json
  if ($info[0].integrity -ne $Expected) { throw "Integrity mismatch for @formbricks/surveys@$Version" }
  tar xzf $info[0].filename
  Copy-Item 'package\dist\index.umd.js' $Dest -Force
  Copy-Item 'package\LICENSE' (Join-Path $Dest 'LICENSE') -Force
} finally { Pop-Location; Remove-Item $Tmp -Recurse -Force }
Write-Host "Formbricks survey engine $Version ready in $Dest"
