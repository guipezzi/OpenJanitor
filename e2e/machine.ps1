<#
.SYNOPSIS
    The machine side of OpenJanitor's end-to-end test (D38): installs the
    app, creates files for it to clean, and checks the disk afterward.

.DESCRIPTION
    Made for a disposable GitHub Actions runner. It installs software for all
    users, lets administrators elevate without a UAC prompt, empties the
    Recycle Bin (through the app), and deletes files. Don't run it on your
    own computer.

    e2e/run.mjs calls it between the steps it takes in the app's window.
    What it creates is noted in e2e-output/state.json, so later commands can
    check it.
#>
#Requires -Version 7
param(
    [Parameter(Mandatory)]
    [ValidateSet('prepare', 'install', 'installed', 'start-app', 'seed', 'check-cleanup', 'seed-quarantine',
        'check-quarantined', 'check-restored', 'check-quarantine-empty', 'stop-app', 'uninstall', 'diagnose')]
    [string] $Command,
    [string] $Installer
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$root = Split-Path -Parent $PSScriptRoot
$out = if ($env:E2E_OUTPUT) { $env:E2E_OUTPUT } else { Join-Path $root 'e2e-output' }
New-Item -ItemType Directory -Force $out | Out-Null
$statePath = Join-Path $out 'state.json'

# Everything the test creates has "oj-e2e" in its name. The user's temporary
# folder is the one the app scans, by its full name: the runner's own %TEMP%
# names the same folder in short 8.3 form (C:\Users\RUNNER~1\...).
$userTemp = Join-Path $env:LOCALAPPDATA 'Temp'
$userDir = Join-Path $userTemp 'oj-e2e-user'
$systemDir = Join-Path $env:WINDIR 'Temp\oj-e2e-system'
$quarantineDir = Join-Path $userTemp 'oj-e2e-quarantine'
$appData = Join-Path $env:LOCALAPPDATA 'OpenJanitor'
$store = Join-Path $appData 'Quarantine'

function Stop-WithError([string] $message) {
    Write-Host "::error::$message"
    throw $message
}

function Assert-That([bool] $ok, [string] $what) {
    if ($ok) { Write-Host "ok    $what" } else { Stop-WithError "FAILED: $what" }
}

function Get-AppVersion {
    $line = Select-String -Path (Join-Path $root 'Cargo.toml') -Pattern '^version\s*=\s*"(.+)"' | Select-Object -First 1
    $line.Matches[0].Groups[1].Value
}

function Read-State {
    if (Test-Path $statePath) { Get-Content $statePath -Raw | ConvertFrom-Json -AsHashtable } else { @{} }
}

function Save-State([hashtable] $state) {
    $state | ConvertTo-Json -Depth 5 | Set-Content $statePath -Encoding utf8
}

# A file last changed 40 days ago, older than every rule's minimum age.
# Returns its SHA-256.
function New-OldFile([string] $path, [int] $kilobytes) {
    New-Item -ItemType Directory -Force (Split-Path $path) | Out-Null
    $bytes = [byte[]]::new($kilobytes * 1KB)
    [System.Random]::Shared.NextBytes($bytes)
    [System.IO.File]::WriteAllBytes($path, $bytes)
    (Get-Item $path).LastWriteTime = (Get-Date).AddDays(-40)
    (Get-FileHash $path -Algorithm SHA256).Hash
}

function Get-RecycleBinCount {
    # 10 is the Recycle Bin's shell folder (ssfBITBUCKET).
    (New-Object -ComObject Shell.Application).Namespace(10).Items().Count
}

function Get-UninstallEntry {
    $keys = @(
        'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'
        'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
    )
    Get-ItemProperty $keys -ErrorAction SilentlyContinue |
        Where-Object { $_.PSObject.Properties['DisplayName'] -and $_.DisplayName -eq 'OpenJanitor' } |
        Select-Object -First 1
}

# The files the quarantine holds, as their SHA-256 hashes.
function Get-QuarantinedHashes {
    if (-not (Test-Path $store)) { return @() }
    @(Get-ChildItem $store -Recurse -File |
            Where-Object { $_.Directory.Name -eq 'items' } |
            ForEach-Object { (Get-FileHash $_.FullName -Algorithm SHA256).Hash })
}

function Stop-App {
    $running = @(Get-Process openjanitor, openjanitor-helper -ErrorAction SilentlyContinue)
    $running | Stop-Process -Force
    $running | Wait-Process -Timeout 30 -ErrorAction SilentlyContinue
}

switch ($Command) {
    'prepare' {
        $os = Get-CimInstance Win32_OperatingSystem
        $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
        $elevated = ([Security.Principal.WindowsPrincipal] $identity).IsInRole(
            [Security.Principal.WindowsBuiltInRole]::Administrator)
        $policies = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System'
        $uac = Get-ItemProperty $policies
        Write-Host "Windows: $($os.Caption) $($os.Version); culture $((Get-Culture).Name), display language $((Get-UICulture).Name)"
        Write-Host "User: $($identity.Name); elevated: $elevated; session $((Get-Process -Id $PID).SessionId)"
        Write-Host "UAC: EnableLUA=$($uac.EnableLUA), ConsentPromptBehaviorAdmin=$($uac.ConsentPromptBehaviorAdmin)"
        Assert-That $elevated 'the runner can install for all users (administrator rights)'
        if ($uac.EnableLUA -eq 1 -and $uac.ConsentPromptBehaviorAdmin -ne 0) {
            # No one is here to answer Windows' prompt for the helper, so on
            # this disposable runner administrators elevate without one.
            Set-ItemProperty $policies -Name ConsentPromptBehaviorAdmin -Value 0
            Write-Host 'UAC: administrators now elevate without a prompt (this runner only).'
        }

        # The test drives the window through WebView2's DevTools port, which
        # WebView2's policy for extra browser arguments opens, for
        # openjanitor.exe only. (An elevated app took neither this per-user
        # policy nor the WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS variable, so
        # the app starts unelevated, and the machine-wide policy is a backup.)
        foreach ($hive in 'HKCU', 'HKLM') {
            $webview = "${hive}:\Software\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments"
            New-Item -Path $webview -Force | Out-Null
            Set-ItemProperty $webview -Name 'openjanitor.exe' -Value '--remote-debugging-port=9222'
        }
        Write-Host 'WebView2: openjanitor.exe starts with --remote-debugging-port=9222 (this runner only).'
    }

    'start-app' {
        # The way a person starts it: not elevated, even though this script
        # is. The app asks for administrator rights itself, through the
        # helper, when it needs them (D34, D35). A scheduled task with a
        # limited run level starts it in the signed-in session that way.
        $state = Read-State
        $task = 'OpenJanitor e2e'
        $action = New-ScheduledTaskAction -Execute $state.exe
        $user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
        $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
        $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 1)
        Register-ScheduledTask -TaskName $task -Action $action -Principal $principal -Settings $settings -Force | Out-Null
        Start-ScheduledTask -TaskName $task
        $until = (Get-Date).AddSeconds(30)
        while (-not (Get-Process openjanitor -ErrorAction SilentlyContinue) -and (Get-Date) -lt $until) {
            Start-Sleep -Milliseconds 500
        }
        $process = Get-Process openjanitor -ErrorAction SilentlyContinue | Select-Object -First 1
        Assert-That ($null -ne $process) "the app started (process $($process.Id))"
    }

    'install' {
        if (-not $Installer) {
            $Installer = (Get-ChildItem (Join-Path $root 'installer') -Filter '*.exe' | Select-Object -First 1).FullName
        }
        Assert-That (Test-Path $Installer) "the installer is here ($Installer)"
        $process = Start-Process -FilePath $Installer -ArgumentList '/S' -Wait -PassThru
        Assert-That ($process.ExitCode -eq 0) "the installer finishes without errors (exit code $($process.ExitCode))"

        $entry = Get-UninstallEntry
        Assert-That ($null -ne $entry) 'Windows lists OpenJanitor among the installed apps'
        $version = Get-AppVersion
        Assert-That ($entry.DisplayVersion -eq $version) "it's version $version (listed as $($entry.DisplayVersion))"
        $uninstaller = $entry.UninstallString.Trim().Trim('"')
        $dir = Split-Path $uninstaller
        Assert-That ($dir.StartsWith($env:ProgramFiles, [StringComparison]::OrdinalIgnoreCase)) "it's in Program Files ($dir)"
        foreach ($file in 'openjanitor.exe', 'openjanitor-helper.exe', 'THIRD-PARTY-NOTICES.txt', (Split-Path -Leaf $uninstaller)) {
            Assert-That (Test-Path (Join-Path $dir $file)) "$file is installed next to the app"
        }
        $shortcuts = Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs'
        $shortcut = Get-ChildItem $shortcuts -Recurse -Filter 'OpenJanitor*.lnk' -ErrorAction SilentlyContinue | Select-Object -First 1
        Assert-That ($null -ne $shortcut) 'the Start menu has a shortcut for all users'
        Assert-That (-not (Test-Path $appData)) "there's no OpenJanitor data yet (a first run)"

        $state = Read-State
        $state.dir = $dir
        $state.exe = Join-Path $dir 'openjanitor.exe'
        $state.uninstaller = $uninstaller
        $state.version = $version
        Save-State $state
    }

    'installed' {
        Read-State | ConvertTo-Json -Compress
    }

    'seed' {
        $state = Read-State
        $state.user = @{}
        $state.user[(Join-Path $userDir 'big.bin')] = New-OldFile (Join-Path $userDir 'big.bin') (48 * 1024)
        $state.user[(Join-Path $userDir 'notes.log')] = New-OldFile (Join-Path $userDir 'notes.log') 4
        Write-Host "made 2 old files in $userDir"

        # Windows\Temp only lists for administrators: the app cleans it
        # through the elevated helper (D34), after checking it with
        # administrator rights if its own scan couldn't look (D35).
        $state.system = @{}
        $state.system[(Join-Path $systemDir 'big.bin')] = New-OldFile (Join-Path $systemDir 'big.bin') (32 * 1024)
        Write-Host "made 1 old file in $systemDir"

        $before = Get-RecycleBinCount
        $recycled = Join-Path $userTemp 'oj-e2e-recycled.txt'
        New-OldFile $recycled 1024 | Out-Null
        Add-Type -AssemblyName Microsoft.VisualBasic
        [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($recycled,
            [Microsoft.VisualBasic.FileIO.UIOption]::OnlyErrorDialogs,
            [Microsoft.VisualBasic.FileIO.RecycleOption]::SendToRecycleBin)
        $after = Get-RecycleBinCount
        Assert-That ($after -eq $before + 1) "a file went to the Recycle Bin ($before item(s) before, $after now)"
        Save-State $state
    }

    'check-cleanup' {
        $state = Read-State
        $history = Join-Path $appData 'history.jsonl'
        Assert-That (Test-Path $history) 'the history file exists'
        foreach ($group in 'user', 'system') {
            foreach ($path in $state[$group].Keys) {
                Assert-That (-not (Test-Path $path)) "$path is deleted"
                # Its folder and name, as JSON writes them: unique to the
                # test, whichever form of the path the app recorded.
                $tail = "$(Split-Path -Leaf (Split-Path $path))\\$(Split-Path -Leaf $path)"
                $logged = Select-String -Path $history -SimpleMatch $tail -Quiet
                Assert-That $logged "the history lists $tail"
            }
        }
        Assert-That ((Get-RecycleBinCount) -eq 0) 'the Recycle Bin is empty'
    }

    'seed-quarantine' {
        $state = Read-State
        $state.quarantine = @{}
        foreach ($name in 'keep.txt', 'drop.txt') {
            $path = Join-Path $quarantineDir $name
            $state.quarantine[$path] = New-OldFile $path (8 * 1024)
        }
        Write-Host "made 2 old files in $quarantineDir"
        Save-State $state
    }

    'check-quarantined' {
        $state = Read-State
        foreach ($path in $state.quarantine.Keys) {
            Assert-That (-not (Test-Path $path)) "$path left its folder"
        }
        $held = @(Get-QuarantinedHashes)
        foreach ($entry in $state.quarantine.GetEnumerator()) {
            Assert-That ($held -contains $entry.Value) "the quarantine holds $($entry.Key), unchanged"
        }
    }

    'check-restored' {
        $state = Read-State
        $keep = Join-Path $quarantineDir 'keep.txt'
        Assert-That (Test-Path $keep) "$keep is back"
        Assert-That ((Get-FileHash $keep -Algorithm SHA256).Hash -eq $state.quarantine[$keep]) "$keep is unchanged"
        Assert-That (-not (Test-Path (Join-Path $quarantineDir 'drop.txt'))) 'drop.txt is still away'
    }

    'check-quarantine-empty' {
        # @(...): PowerShell hands back nothing at all for an empty list.
        $held = @(Get-QuarantinedHashes)
        Assert-That ($held.Count -eq 0) "the quarantine holds no files ($($held.Count) left)"
    }

    'stop-app' {
        Stop-App
    }

    'diagnose' {
        # After a failure: what was running, what the DevTools port answered,
        # which WebView2 is installed, recent application errors, and the
        # screen (this runner's, for a dialog the window may have shown).
        $ErrorActionPreference = 'Continue'
        Write-Host '--- Processes'
        Get-Process openjanitor*, msedgewebview2 -ErrorAction SilentlyContinue |
            Format-Table Id, ProcessName, SessionId, StartTime, Responding -AutoSize | Out-String | Write-Host
        Write-Host '--- DevTools'
        Get-NetTCPConnection -LocalPort 9222 -State Listen -ErrorAction SilentlyContinue |
            Format-Table LocalAddress, OwningProcess -AutoSize | Out-String | Write-Host
        try {
            Invoke-RestMethod 'http://127.0.0.1:9222/json' -TimeoutSec 5 | ConvertTo-Json -Depth 3 | Write-Host
        } catch {
            Write-Host "No answer: $($_.Exception.Message)"
        }
        Write-Host '--- WebView2'
        $client = 'Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
        foreach ($key in "HKLM:\SOFTWARE\WOW6432Node\$client", "HKLM:\SOFTWARE\$client", "HKCU:\SOFTWARE\$client") {
            if (Test-Path $key) { Write-Host "$key pv=$((Get-ItemProperty $key).pv)" }
        }
        Get-ChildItem "${env:ProgramFiles(x86)}\Microsoft\EdgeWebView\Application" -Directory -ErrorAction SilentlyContinue |
            ForEach-Object { Write-Host "EdgeWebView folder: $($_.Name)" }
        # The browser process is the one without --type; its arguments show
        # whether the DevTools port reached it.
        Get-CimInstance Win32_Process -Filter "Name = 'msedgewebview2.exe' OR Name = 'openjanitor.exe'" -ErrorAction SilentlyContinue |
            Where-Object { $_.CommandLine -notmatch '--type=' } |
            ForEach-Object { Write-Host "$($_.Name) $($_.ProcessId): $($_.CommandLine)" }
        foreach ($key in 'HKLM:\SOFTWARE\Policies\Microsoft\Edge', 'HKCU:\SOFTWARE\Policies\Microsoft\Edge') {
            if (Test-Path $key) {
                Get-ChildItem $key -Recurse -ErrorAction SilentlyContinue | ForEach-Object {
                    $values = Get-ItemProperty $_.PSPath
                    $_.Property | ForEach-Object { Write-Host "policy $($key)\...\$_ = $($values.$_)" }
                }
                $top = Get-Item $key
                $top.Property | ForEach-Object { Write-Host "policy $key\$_ = $($top.GetValue($_))" }
            }
        }
        Write-Host '--- Application errors in the last 30 minutes'
        Get-WinEvent -FilterHashtable @{ LogName = 'Application'; Level = 1, 2; StartTime = (Get-Date).AddMinutes(-30) } -MaxEvents 10 -ErrorAction SilentlyContinue |
            ForEach-Object { Write-Host "$($_.TimeCreated) $($_.ProviderName): $($_.Message)" }
        Write-Host '--- Screen'
        try {
            Add-Type -AssemblyName System.Windows.Forms, System.Drawing
            $bounds = [System.Windows.Forms.SystemInformation]::VirtualScreen
            $bitmap = [System.Drawing.Bitmap]::new($bounds.Width, $bounds.Height)
            $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
            $graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
            $bitmap.Save((Join-Path $out 'screen.png'))
            $graphics.Dispose()
            $bitmap.Dispose()
            Write-Host "saved screen.png ($($bounds.Width)x$($bounds.Height))"
        } catch {
            Write-Host "No screen capture: $($_.Exception.Message)"
        }
    }

    'uninstall' {
        $state = Read-State
        Stop-App
        Start-Process -FilePath $state.uninstaller -ArgumentList '/S' -Wait
        # NSIS's uninstaller copies itself to a temporary folder and returns
        # right away, so wait for it to finish.
        $until = (Get-Date).AddMinutes(2)
        while (((Test-Path $state.exe) -or $null -ne (Get-UninstallEntry)) -and (Get-Date) -lt $until) {
            Start-Sleep -Seconds 1
        }
        Assert-That (-not (Test-Path $state.exe)) 'the app is removed'
        Assert-That (-not (Test-Path (Join-Path $state.dir 'openjanitor-helper.exe'))) 'the helper is removed'
        Assert-That ($null -eq (Get-UninstallEntry)) 'Windows no longer lists OpenJanitor'
        Assert-That (Test-Path (Join-Path $appData 'settings.json')) "the user's settings are kept"
        Assert-That (Test-Path (Join-Path $appData 'history.jsonl')) "the user's history is kept"
    }
}
