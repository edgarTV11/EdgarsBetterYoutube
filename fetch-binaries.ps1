$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$bin = Join-Path $PSScriptRoot 'bin'
$tmp = Join-Path $env:TEMP 'ebyt-fetch'
Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $bin | Out-Null
New-Item -ItemType Directory -Force $tmp | Out-Null

Write-Host 'Lade yt-dlp (immer die neueste Version) ...'
Invoke-WebRequest 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe' -OutFile "$bin\yt-dlp.exe"

if (-not (Test-Path "$bin\deno.exe")) {
  Write-Host 'Lade deno (JS-Runtime fuer yt-dlp) ...'
  Invoke-WebRequest 'https://github.com/denoland/deno/releases/latest/download/deno-x86_64-pc-windows-msvc.zip' -OutFile "$tmp\deno.zip"
  Expand-Archive "$tmp\deno.zip" -DestinationPath $bin -Force
}

# ffmpeg: zuerst die kleine LGPL-Version, wenn sie nicht erreichbar ist die normale Version.
# Es wird nur ffmpeg.exe gebraucht (ffprobe nicht), zum Zusammenfuegen von Bild und Ton.
if (-not (Test-Path "$bin\.ffmpeg-ok")) {
  $urls = @(
    'https://github.com/BtbN/FFmpeg-Builds/releases/latest/download/ffmpeg-master-latest-win64-lgpl.zip',
    'https://github.com/yt-dlp/FFmpeg-Builds/releases/latest/download/ffmpeg-master-latest-win64-gpl.zip'
  )
  $ok = $false
  foreach ($u in $urls) {
    try {
      Write-Host "Lade ffmpeg: $u"
      Invoke-WebRequest $u -OutFile "$tmp\ff.zip"
      $ok = $true
      break
    } catch {
      Write-Host '  nicht erreichbar, versuche die naechste Quelle ...'
    }
  }
  if (-not $ok) { throw 'ffmpeg konnte von keiner Quelle geladen werden.' }
  Expand-Archive "$tmp\ff.zip" -DestinationPath "$tmp\ff" -Force
  $f = Get-ChildItem "$tmp\ff" -Recurse -Filter ffmpeg.exe | Select-Object -First 1
  Copy-Item $f.FullName $bin -Force
  Set-Content "$bin\.ffmpeg-ok" 'ok'
}
Remove-Item "$bin\ffprobe.exe" -Force -ErrorAction SilentlyContinue
Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue

Write-Host 'Fertig. Inhalt von bin:'
Get-ChildItem $bin | Select-Object Name, @{n='MB';e={[math]::Round($_.Length/1MB,1)}}
