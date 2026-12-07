param(
    [ValidateRange(1, 65535)]
    [int]$Port = 8093,
    [switch]$OpenBrowser
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$root = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
$rootPrefix = $root.TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
$mimeTypes = @{
    '.html' = 'text/html; charset=utf-8'; '.htm' = 'text/html; charset=utf-8'
    '.js' = 'text/javascript; charset=utf-8'; '.mjs' = 'text/javascript; charset=utf-8'
    '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json; charset=utf-8'
    '.map' = 'application/json; charset=utf-8'; '.txt' = 'text/plain; charset=utf-8'
    '.md' = 'text/plain; charset=utf-8'; '.csv' = 'text/csv; charset=utf-8'
    '.svg' = 'image/svg+xml'; '.png' = 'image/png'; '.jpg' = 'image/jpeg'
    '.jpeg' = 'image/jpeg'; '.gif' = 'image/gif'; '.webp' = 'image/webp'
    '.ico' = 'image/x-icon'; '.pdf' = 'application/pdf'; '.zip' = 'application/zip'
    '.woff' = 'font/woff'; '.woff2' = 'font/woff2'; '.ttf' = 'font/ttf'; '.otf' = 'font/otf'
    '.xlsx' = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    '.eml' = 'message/rfc822'; '.mp4' = 'video/mp4'; '.wasm' = 'application/wasm'
}

function Send-HttpResponse {
    param($Client, [string]$Method, [string]$Status,
        [string]$ContentType = 'text/plain; charset=utf-8',
        [string]$Text = '', [string]$FilePath = '')

    $file = $null
    try {
        if ($FilePath) {
            $file = [IO.File]::OpenRead($FilePath)
            $length = $file.Length
        } else {
            $body = [Text.Encoding]::UTF8.GetBytes($Text)
            $length = $body.Length
        }
        $headers = "HTTP/1.1 $Status`r`nContent-Type: $ContentType`r`nContent-Length: $length`r`nCache-Control: no-store`r`nConnection: close`r`nX-Content-Type-Options: nosniff`r`n"
        if ($Status -eq '405 Method Not Allowed') { $headers += "Allow: GET, HEAD`r`n" }
        $headerBytes = [Text.Encoding]::ASCII.GetBytes($headers + "`r`n")
        $stream = $Client.GetStream()
        $stream.Write($headerBytes, 0, $headerBytes.Length)
        if ($Method -ne 'HEAD') {
            if ($file) { $file.CopyTo($stream) }
            elseif ($body.Length -gt 0) { $stream.Write($body, 0, $body.Length) }
        }
    } finally {
        if ($file) { $file.Dispose() }
    }
}

function Invoke-HttpRequest {
    param($Client, [string]$Request)

    $firstLine = ($Request -split "`r`n", 2)[0]
    if ($firstLine -notmatch '^([A-Z]+) (\S+) HTTP/1\.[01]$') {
        Send-HttpResponse $Client 'GET' '400 Bad Request' -Text 'Invalid HTTP request.'
        return
    }
    $method = $Matches[1]
    $target = $Matches[2]
    if ($method -ne 'GET' -and $method -ne 'HEAD') {
        Send-HttpResponse $Client $method '405 Method Not Allowed' -Text 'Use GET or HEAD.'
        return
    }
    try {
        $urlPath = [Uri]::UnescapeDataString(($target -split '\?', 2)[0])
        if (-not $urlPath.StartsWith('/') -or $urlPath.Contains('\') -or $urlPath.Contains(':') -or $urlPath.Contains([char]0)) {
            throw 'Invalid request path.'
        }
        $relativePath = $urlPath.Substring(1).Replace('/', [IO.Path]::DirectorySeparatorChar)
        $path = [IO.Path]::GetFullPath([IO.Path]::Combine($root, $relativePath))
    } catch {
        Send-HttpResponse $Client $method '400 Bad Request' -Text 'Invalid request path.'
        return
    }
    if ($path -ne $root -and -not $path.StartsWith($rootPrefix, [StringComparison]::OrdinalIgnoreCase)) {
        Send-HttpResponse $Client $method '403 Forbidden' -Text 'Path is outside the demo folder.'
        return
    }
    if ([IO.Directory]::Exists($path)) { $path = [IO.Path]::Combine($path, 'index.html') }
    if (-not [IO.File]::Exists($path)) {
        Send-HttpResponse $Client $method '404 Not Found' -Text 'File not found.'
        return
    }
    # Do not follow a junction or symbolic link outside the served folder.
    $entry = Get-Item -LiteralPath $path -Force
    while ($entry.FullName -ne $root) {
        if (($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
            Send-HttpResponse $Client $method '403 Forbidden' -Text 'Linked paths are not served.'
            return
        }
        if ($entry -is [IO.FileInfo]) { $entry = $entry.Directory }
        else { $entry = $entry.Parent }
    }
    $extension = [IO.Path]::GetExtension($path).ToLowerInvariant()
    $contentType = $mimeTypes[$extension]
    if (-not $contentType) { $contentType = 'application/octet-stream' }
    Send-HttpResponse $Client $method '200 OK' -ContentType $contentType -FilePath $path
}

$listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $Port)
$listener.Server.ExclusiveAddressUse = $true
try {
    $listener.Start()
} catch {
    $listener.Stop()
    Write-Host "无法启动服务：端口 $Port 可能已被占用。请先关闭另一份 Demo 窗口后重试。" -ForegroundColor Red
    Write-Host $_.Exception.Message
    exit 1
}

$url = "http://127.0.0.1:$Port/"
Write-Host "服务目录：$root"
Write-Host "访问地址：$url"
Write-Host '请保持此窗口打开。关闭窗口或按 Ctrl+C 可停止服务。'
$pending = [Collections.Generic.List[object]]::new()
$buffer = New-Object byte[] 8192
try {
    if ($OpenBrowser) {
        try { Start-Process $url }
        catch { Write-Host "浏览器未能自动打开，请手动访问：$url" }
    }
    while ($true) {
        while ($listener.Pending()) {
            $client = $listener.AcceptTcpClient()
            $client.SendTimeout = 5000
            $client.ReceiveTimeout = 5000
            if ($pending.Count -ge 64) { $client.Close(); continue }
            $pending.Add([pscustomobject]@{
                Client = $client
                Bytes = [Collections.Generic.List[byte]]::new()
                Started = [DateTime]::UtcNow
            })
        }
        # Browsers may open idle connections in advance. Read only when data is ready.
        for ($i = $pending.Count - 1; $i -ge 0; $i--) {
            $state = $pending[$i]
            $remove = $false
            try {
                if (([DateTime]::UtcNow - $state.Started).TotalSeconds -gt 10) {
                    $remove = $true
                } elseif ($state.Client.Available -gt 0) {
                    $read = $state.Client.GetStream().Read($buffer, 0, [Math]::Min($buffer.Length, $state.Client.Available))
                    if ($read -eq 0) { $remove = $true }
                    else {
                        $state.Bytes.AddRange([byte[]]$buffer[0..($read - 1)])
                        if ($state.Bytes.Count -gt 32768) {
                            Send-HttpResponse $state.Client 'GET' '431 Request Header Fields Too Large' -Text 'Request headers are too large.'
                            $remove = $true
                        } else {
                            $request = [Text.Encoding]::ASCII.GetString($state.Bytes.ToArray())
                            if ($request.Contains("`r`n`r`n")) {
                                Invoke-HttpRequest $state.Client $request
                                $remove = $true
                            }
                        }
                    }
                }
            } catch {
                $remove = $true
            } finally {
                if ($remove) { $state.Client.Close(); $pending.RemoveAt($i) }
            }
        }
        Start-Sleep -Milliseconds 10
    }
} finally {
    foreach ($state in $pending) { $state.Client.Close() }
    $listener.Stop()
}
