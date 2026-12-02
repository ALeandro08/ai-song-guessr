param([switch]$NoBrowser)

$ErrorActionPreference = 'Stop'
$gameUrl = 'http://127.0.0.1:4173/'

function Test-Needledrop {
    try {
        $page = Invoke-WebRequest -Uri $gameUrl -UseBasicParsing -TimeoutSec 1
        return $page.Content.Contains('<title>Needledrop')
    } catch {
        return $false
    }
}

try {
    if (-not (Test-Needledrop)) {
        $node = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Source
        if (-not $node) {
            $packages = Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' |
                Sort-Object Version -Descending
            foreach ($package in $packages) {
                $candidate = Join-Path $package.InstallLocation 'dependencies\node\bin\node.exe'
                if (Test-Path -LiteralPath $candidate -PathType Leaf) {
                    $node = $candidate
                    break
                }
            }
        }
        if (-not $node) {
            throw 'Node.js was not found. Open Codex or install Node.js 22+, then try Play.cmd again.'
        }

        $server = Start-Process -FilePath $node -ArgumentList 'server.mjs' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru
        $deadline = [DateTime]::UtcNow.AddSeconds(12)
        while (-not (Test-Needledrop)) {
            if ($server.HasExited) {
                throw 'The game server stopped during startup. Check whether another app is using port 4173.'
            }
            if ([DateTime]::UtcNow -ge $deadline) {
                throw 'The game server did not answer on port 4173.'
            }
            Start-Sleep -Milliseconds 200
        }
    }

    if ($NoBrowser) {
        Write-Output "Needledrop ready at $gameUrl"
    } else {
        Start-Process $gameUrl
    }
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
