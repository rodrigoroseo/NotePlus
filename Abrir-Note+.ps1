<#
.SYNOPSIS
  Inicializador de um clique do Note+.

.DESCRIPTION
  Ordem de abertura:
    1. Binario compilado (src-tauri\target\release\*.exe ou instalacao NSIS/MSI)
    2. Tauri dev            (requer Rust/Cargo instalado)
    3. Fallback web         (npm run dev + navegador em 127.0.0.1:1420)
  Uso normal: duplo clique em Abrir-Note+.bat / Note+.lnk / Abrir-Note+.vbs
#>
[CmdletBinding()]
param(
  [switch]$Interactive,
  [switch]$DryRun,
  [switch]$WebOnly
)

$ErrorActionPreference = 'Continue'
$Root = $PSScriptRoot
if (-not $Root) { $Root = (Get-Location).Path }
$LogFile = Join-Path $Root 'inicializador.log'
$Url = 'http://127.0.0.1:1420'

function Log([string]$Msg) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Msg
  Write-Host $line
  try { Add-Content -LiteralPath $LogFile -Value $line -Encoding UTF8 } catch {}
}

function Test-Port([int]$Port = 1420) {
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $ar = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
    if (-not $ar.AsyncWaitHandle.WaitOne(600)) { return $false }
    $client.EndConnect($ar); return $true
  } catch { return $false } finally { $client.Close() }
}

function Find-BuiltExe {
  # 1) binario gerado pelo tauri build
  $release = Join-Path $Root 'src-tauri\target\release'
  if (Test-Path -LiteralPath $release) {
    $exes = Get-ChildItem -LiteralPath $release -Filter '*.exe' -File -ErrorAction SilentlyContinue |
      Where-Object { $_.Name -notlike '*uninstall*' -and $_.Name -notlike '*setup*' }
    foreach ($preferred in @('noteplus.exe', 'Note+.exe', 'app.exe')) {
      $hit = $exes | Where-Object { $_.Name -eq $preferred } | Select-Object -First 1
      if ($hit) { return $hit.FullName }
    }
    if ($exes) { return ($exes | Select-Object -First 1).FullName }
  }
  # 2) instalacao NSIS/MSI (registro de desinstalacao)
  foreach ($key in @(
    'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*')) {
    try {
      Get-ItemProperty -Path $key -ErrorAction SilentlyContinue |
        Where-Object { $_.DisplayName -like '*Note+*' -and $_.InstallLocation } |
        ForEach-Object {
          $candidate = Join-Path $_.InstallLocation 'noteplus.exe'
          if (Test-Path -LiteralPath $candidate) { return $candidate }
          $any = Get-ChildItem -LiteralPath $_.InstallLocation -Filter '*.exe' -File -ErrorAction SilentlyContinue |
            Where-Object { $_.Name -notlike '*uninstall*' } | Select-Object -First 1
          if ($any) { return $any.FullName }
        }
    } catch {}
  }
  return $null
}

try {
  Log "Inicializador Note+ iniciado em $Root"

  $exe = Find-BuiltExe
  if ($exe -and -not $WebOnly) {
    Log "Modo: aplicativo compilado -> $exe"
    if ($DryRun) { Log '[DryRun] Abriria o executavel acima. Nada foi iniciado.'; exit 0 }
    $proc = Get-Process -ErrorAction SilentlyContinue |
      Where-Object { $_.Path -eq $exe } | Select-Object -First 1
    if ($proc) { Log 'Note+ ja esta em execucao.'; exit 0 }
    Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe)
    Log 'Note+ aberto.'
    exit 0
  }

  $cargo = Get-Command cargo -ErrorAction SilentlyContinue
  if ($cargo -and -not $WebOnly) {
    Log "Modo: Tauri dev (cargo em $($cargo.Source))"
    if ($DryRun) { Log '[DryRun] Executaria: npm run tauri:dev'; exit 0 }
    Log 'Compilando/abindo a janela desktop (pode levar minutos na 1a vez)...'
    Start-Process -FilePath 'npm.cmd' -ArgumentList 'run', 'tauri:dev' `
      -WorkingDirectory $Root
    Log 'Note+ (Tauri dev) iniciado em nova janela.'
    exit 0
  }

  # Fallback web: dev server Vite + navegador
  Log 'Modo: web (fallback) -> npm run dev + navegador'
  if (Test-Port 1420) {
    Log "Servidor ja estava no ar em $Url; abrindo no navegador."
    if (-not $DryRun) { Start-Process $Url }
    else { Log '[DryRun] Nao abriu o navegador.' }
    exit 0
  }
  if ($DryRun) {
    Log '[DryRun] Nao ha executavel nem Cargo: iniciaria "npm run dev", aguardaria a porta 1420 e abriria o navegador.'
    exit 0
  }
  $npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
  if (-not $npm) { throw 'npm.cmd nao encontrado. Instale o Node.js LTS (https://nodejs.org) e tente de novo.' }
  Log 'Iniciando servidor Vite em segundo plano...'
  $server = Start-Process -FilePath $npm.Source -ArgumentList 'run', 'dev' `
    -WorkingDirectory $Root -WindowStyle Hidden -PassThru
  Log "Servidor iniciado (PID $($server.Id)); aguardando $Url ..."
  $ok = $false
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 500
    try {
      $r = Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec 2
      if ($r.StatusCode -eq 200) { $ok = $true; break }
    } catch {}
  }
  if (-not $ok) { throw "O servidor nao respondeu em $Url apos 20s. Veja inicializador.log e rode 'npm run dev' manualmente." }
  Start-Process $Url
  Log 'Note+ aberto no navegador (modo web). Feche esta janela quando terminar.'
  exit 0
}
catch {
  Log "ERRO: $($_.Exception.Message)"
  if ($Interactive) {
    Write-Host ''
    Write-Host 'Falha ao abrir o Note+. O detalhe esta em inicializador.log' -ForegroundColor Red
  }
  exit 1
}
