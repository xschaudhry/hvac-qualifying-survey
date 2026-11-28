# Starts the survey store (PocketBase) on port 8100. Survey: http://127.0.0.1:8100/  Admin UI: http://127.0.0.1:8100/_/
Set-Location (Split-Path -Parent $PSScriptRoot)
& .\bin\pocketbase.exe serve `
  --dir=pb_data `
  --hooksDir=pb_hooks `
  --migrationsDir=pb_migrations `
  --publicDir=pb_public `
  --http=127.0.0.1:8100
