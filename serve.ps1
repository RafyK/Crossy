<#
.SYNOPSIS
  Crossy Crew local web server (zero dependencies — uses built-in Windows PowerShell).
  Serves the game at http://localhost:8000 and auto-loads any photos placed in ./photos/
#>
param(
  [int]$Port = 8000
)

$rootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$photosDir = Join-Path $rootDir "photos"
if (-not (Test-Path $photosDir)) {
  New-Item -ItemType Directory -Path $photosDir | Out-Null
}

$mimeTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".png"  = "image/png"
  ".jpg"  = "image/jpeg"
  ".jpeg" = "image/jpeg"
  ".webp" = "image/webp"
  ".gif"  = "image/gif"
  ".bmp"  = "image/bmp"
  ".svg"  = "image/svg+xml"
  ".ico"  = "image/x-icon"
}

$imageExts = @(".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp")

$listener = New-Object System.Net.HttpListener
$prefix = "http://127.0.0.1:$Port/"
$listener.Prefixes.Add($prefix)
$listener.Start()

Write-Host "Crossy Crew running at http://localhost:$Port/"
Write-Host "Drop photos into: $photosDir"
Write-Host "Press Ctrl+C to stop."

try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $req = $ctx.Request
    $res = $ctx.Response

    try {
      $urlPath = [System.Uri]::UnescapeDataString($req.Url.AbsolutePath)

      if ($urlPath -eq "/api/photos") {
        $items = @()
        if (Test-Path $photosDir) {
          Get-ChildItem -Path $photosDir -File | Sort-Object Name | ForEach-Object {
            $ext = $_.Extension.ToLowerInvariant()
            if ($imageExts -contains $ext) {
              $stem = [System.IO.Path]::GetFileNameWithoutExtension($_.Name)
              $clean = ($stem -replace "[_-]+", " ").Trim()
              if ([string]::IsNullOrWhiteSpace($clean)) { $clean = "Friend" }
              $niceName = (Get-Culture).TextInfo.ToTitleCase($clean.ToLowerInvariant())
              if ($niceName.Length -gt 20) { $niceName = $niceName.Substring(0, 20) }
              $items += @{
                name = $niceName
                url  = "/photos/" + [System.Uri]::EscapeDataString($_.Name)
              }
            }
          }
        }
        $json = if ($items.Count -eq 0) { "[]" } elseif ($items.Count -eq 1) { "[" + ($items[0] | ConvertTo-Json -Compress) + "]" } else { ($items | ConvertTo-Json -Compress) }
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
        $res.StatusCode = 200
        $res.ContentType = "application/json; charset=utf-8"
        $res.Headers.Add("Cache-Control", "no-store")
        $res.ContentLength64 = $bytes.Length
        $res.OutputStream.Write($bytes, 0, $bytes.Length)
      } else {
        $relPath = if ($urlPath -eq "/") { "index.html" } else { $urlPath.TrimStart("/") -replace "/", "\" }
        $fullPath = [System.IO.Path]::GetFullPath((Join-Path $rootDir $relPath))
        $normalizedRoot = [System.IO.Path]::GetFullPath($rootDir)

        if (-not $fullPath.StartsWith($normalizedRoot, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path $fullPath -PathType Leaf)) {
          $res.StatusCode = 404
          $msg = [System.Text.Encoding]::UTF8.GetBytes("Not Found")
          $res.OutputStream.Write($msg, 0, $msg.Length)
        } else {
          $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
          $res.StatusCode = 200
          $res.ContentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { "application/octet-stream" }
          $bytes = [System.IO.File]::ReadAllBytes($fullPath)
          $res.ContentLength64 = $bytes.Length
          $res.OutputStream.Write($bytes, 0, $bytes.Length)
        }
      }
    } catch {
      $res.StatusCode = 500
    } finally {
      $res.OutputStream.Close()
    }
  }
} finally {
  $listener.Stop()
  $listener.Close()
}
