# GitHub CI only: prove the positive lifecycle under a real non-admin account.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_OS -ne 'Windows') {
    throw 'Disposable Windows CI only'
}
$account = 'Atlas' + [guid]::NewGuid().ToString('N').Substring(0, 10)
$fixture = Join-Path $env:ProgramData ('atlas-desktop-test.' + [guid]::NewGuid())
$runtimeRoot = Join-Path $env:ProgramFiles ('atlas-runtime-admission-test.' + [guid]::NewGuid())
$destination = Join-Path $env:RUNNER_TEMP ('atlas-desktop-ledger.' + [guid]::NewGuid())
$python = (Get-Command python.exe).Source
$password = ConvertTo-SecureString ('Atlas!7a' + [guid]::NewGuid().ToString('N')) -AsPlainText -Force
$user = $null
$process = $null
function Invoke-Acl([string[]]$Arguments) {
    & icacls.exe @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Fixture ACL setup failed" }
}
try {
    $user = New-LocalUser -Name $account -Password $password -AccountNeverExpires -Description 'Disposable Atlas host test'
    $credential = [pscredential]::new("$env:COMPUTERNAME\$account", $password)
    $users = Get-LocalGroup -SID 'S-1-5-32-545'
    if (-not (Get-LocalGroupMember -Group $users.Name | Where-Object { $_.SID -eq $user.SID })) {
        Add-LocalGroupMember -Group $users.Name -Member $user
    }
    New-Item -ItemType Directory -Path $fixture | Out-Null
    Invoke-Acl @($fixture, '/inheritance:r', '/grant:r', '*S-1-5-32-544:(OI)(CI)F', '*S-1-5-18:(OI)(CI)F', "*$($user.SID):(OI)(CI)RX")
    # Only the test data directory is writable by the ordinary user.
    New-Item -ItemType Directory -Path (Join-Path $fixture 'atlas_core'), (Join-Path $fixture 'scripts'), (Join-Path $fixture 'tests'), (Join-Path $fixture 'data') | Out-Null
    Copy-Item -Path 'atlas_core/*.py' -Destination (Join-Path $fixture 'atlas_core')
    Copy-Item -LiteralPath 'scripts/run_windows_desktop_fixture.py', 'scripts/prepare_desktop_ledger_fixture.py' -Destination (Join-Path $fixture 'scripts')
    Copy-Item -LiteralPath 'tests/test_desktop_host.py', 'tests/test_runtime_admission.py' -Destination (Join-Path $fixture 'tests')
    $data = Join-Path $fixture 'data'
    Invoke-Acl @($data, '/grant:r', "*$($user.SID):(OI)(CI)F")
    # A separate immutable, synthetic runtime. Nothing here is executed.
    New-Item -ItemType Directory -Path $runtimeRoot | Out-Null
    Invoke-Acl @($runtimeRoot, '/inheritance:r', '/grant:r', '*S-1-5-32-544:(OI)(CI)F', '*S-1-5-18:(OI)(CI)F', "*$($user.SID):(OI)(CI)RX")
    New-Item -ItemType Directory -Path (Join-Path $runtimeRoot 'runtime') | Out-Null
    foreach ($name in @('python.exe', 'python312.dll', 'python312.zip', 'vcruntime140.dll')) {
        [IO.File]::WriteAllBytes((Join-Path $runtimeRoot ("runtime/" + $name)), [Text.Encoding]::ASCII.GetBytes('synthetic runtime'))
    }
    [IO.File]::WriteAllBytes((Join-Path $runtimeRoot 'runtime/python312._pth'), [Text.Encoding]::ASCII.GetBytes(("python312.zip" + [char]10 + "." + [char]10)))
    [IO.File]::WriteAllBytes((Join-Path $runtimeRoot 'worker.pyz'), [Text.Encoding]::ASCII.GetBytes('synthetic worker'))
    Invoke-Acl @($runtimeRoot, '/setowner', '*S-1-5-32-544', '/T')
    $runner = Join-Path $fixture 'scripts/run_windows_desktop_fixture.py'
    $process = Start-Process -FilePath $python -ArgumentList @('-I', '-B', ('"' + $runner + '"'), ('"' + $runtimeRoot + '"')) -WorkingDirectory $fixture -Credential $credential -PassThru
    if (-not $process.WaitForExit(120000)) {
        $process.Kill()
        throw 'Ordinary host fixture timed out'
    }
    if (Test-Path -LiteralPath (Join-Path $data 'fixture.log')) {
        Get-Content -LiteralPath (Join-Path $data 'fixture.log')
    }
    if ($process.ExitCode -ne 0 -or -not (Test-Path -LiteralPath (Join-Path $data 'success'))) {
        throw "Ordinary host fixture failed (exit $($process.ExitCode))"
    }
    $ledgerFolder = Join-Path $destination 'mission-host'
    New-Item -ItemType Directory -Path $ledgerFolder -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $data 'interop/mission-host/health-host.sqlite3') -Destination $ledgerFolder
    "ATLAS_DESKTOP_LEDGER_FIXTURE=$destination" | Out-File -FilePath $env:GITHUB_ENV -Encoding utf8 -Append
    Write-Host 'Ordinary-user desktop lifecycle and receipt fixture verified.'
} finally {
    if ($process -and -not $process.HasExited) { $process.Kill(); $process.WaitForExit() }
    if ($user) { Remove-LocalUser -SID $user.SID }
    if (Test-Path -LiteralPath $runtimeRoot) { Remove-Item -LiteralPath $runtimeRoot -Recurse -Force }
    if (Test-Path -LiteralPath $fixture) { Remove-Item -LiteralPath $fixture -Recurse -Force }
}
