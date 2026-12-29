param([Parameter(Mandatory = $true)][string]$m)
Set-Location $PSScriptRoot
& "$PSScriptRoot\scripts\linux-sharp.ps1"; if ($LASTEXITCODE -ne 0) { "Linux sharp files missing - NOT deploying"; exit 1 }
git add -A
if (git status --porcelain) { git commit -m $m } else { "Nothing new to commit" }
git push
if ($LASTEXITCODE -ne 0) { "Push failed - NOT deploying"; exit 1 }
$left = git status --porcelain
if ($left) { "Uncommitted changes left - NOT deploying:"; $left; exit 1 }
$h = git rev-parse --short HEAD
netlify deploy --build --prod --message "$h $m"
if ($LASTEXITCODE -eq 0) { "LIVE: $h  $m" } else { "Deploy failed - commit $h is pushed but not live" }
