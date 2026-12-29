# linux-sharp-v1: Netlify runs Linux, so pack the Linux build of sharp even when deploying from Windows
Set-Location (Split-Path $PSScriptRoot)
foreach ($pkg in 'sharp-linux-x64', 'sharp-libvips-linux-x64') {
  $dst = "node_modules\@img\$pkg"
  $want = node -p "require('./node_modules/sharp/package.json').optionalDependencies['@img/$pkg']"
  $have = if (Test-Path "$dst\package.json") { (Get-Content "$dst\package.json" -Raw | ConvertFrom-Json).version } else { "" }
  if ($want -ne $have) {
    $tmp = Join-Path $env:TEMP 'linux-sharp'; New-Item -ItemType Directory -Force $tmp, $dst | Out-Null
    $tgz = npm pack "@img/$pkg@$want" --pack-destination $tmp --silent | Select-Object -Last 1
    & "$env:SystemRoot\System32\tar.exe" -xzf "$tmp\$tgz" -C $dst --strip-components=1
    $have = if (Test-Path "$dst\package.json") { (Get-Content "$dst\package.json" -Raw | ConvertFrom-Json).version } else { "" }
  }
  if (-not $have -or $want -ne $have) { "MISSING $pkg"; exit 1 }
  "OK $pkg $have"
}
exit 0
