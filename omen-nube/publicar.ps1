# OMEN.STUDIO · Publicar la oficina en oficina.omenstu.com
# Uso (desde esta carpeta):  powershell -ExecutionPolicy Bypass -File .\publicar.ps1
# Se puede correr las veces que haga falta: conserva la clave del puente y actualiza todo lo demás.
$ErrorActionPreference = 'Continue'  # los avisos de wrangler salen por stderr; los errores se chequean con `$LASTEXITCODE
$Aqui = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Aqui
$Url = 'https://oficina.omenstu.com'

Write-Host "`n== 1/6 Dependencias (wrangler) ==" -ForegroundColor Green
npm install --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { throw 'npm install falló' }

Write-Host "`n== 2/6 Modelos 3D (se copian de tu PC, nunca van a un repo) ==" -ForegroundColor Green
$Modelos = Join-Path $env:USERPROFILE '.agent-office\premium\models'
if (-not (Test-Path (Join-Path $Modelos 'manifest.json'))) { throw "No encuentro los modelos en $Modelos" }
$Destino = Join-Path $Aqui 'public\models'
if (Test-Path $Destino) { Remove-Item -Recurse -Force $Destino }
Copy-Item -Recurse $Modelos $Destino
Write-Host ("Copiados {0} archivos" -f (Get-ChildItem -Recurse -File $Destino).Count)

Write-Host "`n== 3/6 Sesión de Cloudflare ==" -ForegroundColor Green
$quien = (npx wrangler whoami 2>&1 | Out-String)
if ($quien -match 'not authenticated|You are not') {
  Write-Host 'Se abre el navegador: tocá "Allow" para autorizar a wrangler.' -ForegroundColor Yellow
  npx wrangler login
  if ($LASTEXITCODE -ne 0) { throw 'wrangler login falló' }
}

Write-Host "`n== 4/6 Publicar el Worker ==" -ForegroundColor Green
npx wrangler deploy
if ($LASTEXITCODE -ne 0) { throw 'wrangler deploy falló' }

Write-Host "`n== 5/6 Clave del puente (se genera acá, no sale de esta PC salvo hacia Cloudflare) ==" -ForegroundColor Green
$ConfPath = Join-Path $Aqui 'puente\puente.json'
$Nueva = $false
if (Test-Path $ConfPath) {
  $Clave = (Get-Content $ConfPath -Raw | ConvertFrom-Json).clave
}
if (-not $Clave) {
  $b = New-Object byte[] 32
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  $Clave = ([Convert]::ToBase64String($b) -replace '[+/=]', '')
  $Nueva = $true
}
[IO.File]::WriteAllText($ConfPath, (@{ url = $Url; clave = $Clave } | ConvertTo-Json))
if ($Nueva -or $args -contains '-clave') {
  # PowerShell 5.1 agrega un salto de línea invisible al pasar texto por tubería; con un archivo JSON no pasa
  $Tmp = Join-Path $env:TEMP ('omen-secreto-{0}.json' -f [guid]::NewGuid())
  [IO.File]::WriteAllText($Tmp, (@{ INGEST_KEY = $Clave } | ConvertTo-Json))
  npx wrangler secret bulk $Tmp
  $ok = $LASTEXITCODE
  Remove-Item -Force $Tmp
  if ($ok -ne 0) { throw 'No se pudo guardar INGEST_KEY en Cloudflare' }
} else {
  Write-Host 'La clave ya existía; no se toca (para regenerarla: borrar puente\puente.json y volver a correr).'
}

Write-Host "`n== 6/6 Puente al iniciar Windows ==" -ForegroundColor Green
$Startup = [Environment]::GetFolderPath('Startup')
$Vbs = Join-Path $Startup 'OMEN puente oficina.vbs'
$Dir = Join-Path $Aqui 'puente'
$Lineas = @(
  'Set sh = CreateObject("WScript.Shell")',
  ('sh.CurrentDirectory = "{0}"' -f $Dir),
  'sh.Run "cmd /c node puente.mjs >> puente.log 2>&1", 0, False'
)
[IO.File]::WriteAllLines($Vbs, $Lineas)
# reinicia el puente con la versión nueva
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Where-Object { $_.CommandLine -like '*puente.mjs*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Start-Process wscript.exe -ArgumentList ('"{0}"' -f $Vbs)
Start-Sleep -Seconds 4
Write-Host "Puente corriendo. Registro: $Dir\puente.log"
Get-Content (Join-Path $Dir 'puente.log') -Tail 3 -Encoding UTF8 -ErrorAction SilentlyContinue

Write-Host "`nListo: https://oficina.omenstu.com (entra solo tu mail con Cloudflare Access)." -ForegroundColor Green
