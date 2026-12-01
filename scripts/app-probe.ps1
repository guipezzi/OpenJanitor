<#
.SYNOPSIS
    Finds out where an app keeps its caches, on a disposable machine (D40).

.DESCRIPTION
    Installs one app with winget, opens it for a while, and reports the
    folders it made: names, sizes, and file counts, never file names or
    contents. A cleaning rule for an app ships only after its folders were
    seen this way.

    It installs software and accepts its license terms, so it only runs on
    GitHub Actions. No account is signed in to, so folders that only appear
    after signing in aren't seen.

.PARAMETER Id
    The app's winget id, such as Obsidian.Obsidian.

.PARAMETER Seconds
    How long to leave the app open.
#>
#Requires -Version 7
param(
    [Parameter(Mandatory)] [string] $Id,
    [int] $Seconds = 60
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

if ($env:GITHUB_ACTIONS -ne 'true') {
    throw 'This installs software, so it only runs on GitHub Actions.'
}

# Deep enough for "User Data\Default\Cache\Cache_Data", and an app's own
# folder around it.
$depth = 6
$places = [ordered]@{
    '%LOCALAPPDATA%' = $env:LOCALAPPDATA
    '%APPDATA%'      = $env:APPDATA
    '%PROGRAMDATA%'  = $env:ProgramData
}

# The folders right inside each place.
function Get-TopFolders {
    $found = @{}
    foreach ($place in $places.GetEnumerator()) {
        foreach ($folder in Get-ChildItem -LiteralPath $place.Value -Directory -Force -ErrorAction SilentlyContinue) {
            $found["$($place.Key)\$($folder.Name)"] = $folder.FullName
        }
    }
    $found
}

# Every folder under $root down to $depth levels, with the size and number of
# the files inside it (subfolders included), as 'name | MB | files' lines.
function Measure-Folders([string] $root, [string] $label, [int] $depth) {
    $base = $root.TrimEnd('\')
    $totals = @{}
    $files = Get-ChildItem -LiteralPath $base -File -Recurse -Force -ErrorAction SilentlyContinue
    foreach ($file in $files) {
        $relative = $file.DirectoryName.Substring([Math]::Min($base.Length, $file.DirectoryName.Length)).Trim('\')
        $parts = @(if ($relative) { $relative -split '\\' })
        for ($level = 0; $level -le [Math]::Min($parts.Count, $depth); $level++) {
            $key = if ($level -eq 0) { '' } else { '\' + ($parts[0..($level - 1)] -join '\') }
            if (-not $totals.ContainsKey($key)) { $totals[$key] = @{ Size = [long] 0; Files = 0 } }
            $totals[$key].Size += $file.Length
            $totals[$key].Files += 1
        }
    }
    foreach ($key in ($totals.Keys | Sort-Object)) {
        $total = $totals[$key]
        '{0}{1} | {2:0.0} MB | {3} files' -f $label, $key, ($total.Size / 1MB), $total.Files
    }
}

function Write-Section([string] $title, [string[]] $lines, [int] $limit = 400) {
    Write-Host "--- $title"
    $shown = @($lines | Select-Object -First $limit)
    $shown | ForEach-Object { Write-Host $_ }
    if ($lines.Count -gt $limit) { Write-Host "... and $($lines.Count - $limit) more" }
    if ($env:GITHUB_STEP_SUMMARY) {
        $fence = '```'
        "### $title", '', $fence, ($shown -join "`n"), $fence, '' | Add-Content $env:GITHUB_STEP_SUMMARY -Encoding utf8
    }
}

# Programs started from the Start menu, as shortcut path -> target.
function Get-StartMenu {
    $shell = New-Object -ComObject WScript.Shell
    $found = @{}
    foreach ($menu in (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu'), (Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu')) {
        foreach ($link in Get-ChildItem $menu -Recurse -Filter '*.lnk' -ErrorAction SilentlyContinue) {
            $shortcut = $shell.CreateShortcut($link.FullName)
            $found[$link.FullName] = @{ Target = $shortcut.TargetPath; Arguments = $shortcut.Arguments }
        }
    }
    $found
}

if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { throw "This machine doesn't have winget." }

$foldersBefore = Get-TopFolders
$menuBefore = Get-StartMenu
$processesBefore = @(Get-Process | ForEach-Object Id)

Write-Host "Installing $Id"
& winget install --id $Id --exact --source winget --silent --disable-interactivity --accept-package-agreements --accept-source-agreements
if ($LASTEXITCODE -ne 0) { throw "winget couldn't install $Id (exit code $LASTEXITCODE)." }

# Installers that go on in the background (or start the app) get a moment.
Start-Sleep -Seconds 20

$menuAfter = Get-StartMenu
$new = @($menuAfter.Keys | Where-Object { -not $menuBefore.ContainsKey($_) -and $_ -notmatch 'uninstall|support|help' -and $menuAfter[$_].Target -like '*.exe' })
Write-Section "$Id`: new Start menu shortcuts" @($new | ForEach-Object { "$(Split-Path -Leaf $_) -> $($menuAfter[$_].Target) $($menuAfter[$_].Arguments)" })
if ($new.Count -gt 0) {
    $shortcut = $menuAfter[$new[0]]
    $arguments = @{ FilePath = $shortcut.Target }
    if ($shortcut.Arguments) { $arguments.ArgumentList = $shortcut.Arguments }
    Start-Process @arguments
    Write-Host "Opened $($shortcut.Target)"
} else {
    Write-Host '::warning::No new Start menu shortcut; only what the installer started is open.'
}
Start-Sleep -Seconds $Seconds

# The programs the app runs as, for the rule's `app.processes`.
$started = @(Get-Process | Where-Object { $processesBefore -notcontains $_.Id -and $_.Path })
$programs = @($started | Group-Object Path | ForEach-Object { "$($_.Count) x $($_.Name)" } | Where-Object { $_ -notmatch '\\Windows\\(System32|SystemApps|SysWOW64)\\|\\PowerShell\\|\\actions-runner\\|\\WindowsApps\\Microsoft\.DesktopAppInstaller' })
Write-Section "$Id`: programs running" $programs

$foldersAfter = Get-TopFolders
$made = @($foldersAfter.Keys | Where-Object { -not $foldersBefore.ContainsKey($_) } | Sort-Object)
Write-Section "$Id`: new folders" $made
if ($made.Count -eq 0) { Write-Host '::warning::The app made no new top-level folder.' }
foreach ($label in $made) {
    Write-Section "$Id`: $label" @(Measure-Folders $foldersAfter[$label] $label $depth)
}
