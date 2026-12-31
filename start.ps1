# Afterglow launcher (Windows PowerShell). It checks sign-ins, keeps the PC awake and starts Claude Code.
$ErrorActionPreference = 'Continue'
Set-Location -LiteralPath $PSScriptRoot
$bad = 0
function Check($name, $ok, $fix) {
  if ($ok) { Write-Host "[ok]   $name" -ForegroundColor Green }
  else { Write-Host "[FIX]  $name  ->  $fix" -ForegroundColor Yellow; $script:bad++ }
}
function Has($cmd) { return [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }

$nodeOk = $false
if (Has 'node') {
  $v = (& node -v).TrimStart('v').Split('.')
  $nodeOk = ([int]$v[0] -gt 22) -or (([int]$v[0] -eq 22) -and ([int]$v[1] -ge 18))
}
Check 'Node.js 22.18 or newer' $nodeOk 'winget install OpenJS.NodeJS.LTS'
Check 'Git' (Has 'git') 'winget install Git.Git'
Check 'Claude Code' (Has 'claude') 'install Claude Code, then reopen PowerShell'

$ghOk = $false
if (Has 'gh') { & gh auth status *> $null; $ghOk = ($LASTEXITCODE -eq 0) }
Check 'GitHub sign-in' $ghOk 'gh auth login'

$vercelOk = $false
if (Has 'npx') { & npx --yes vercel whoami --non-interactive *> $null; $vercelOk = ($LASTEXITCODE -eq 0) }
Check 'Vercel sign-in' $vercelOk 'npx vercel login'

$mcpOk = $false
if (Has 'claude') {
  $line = (& claude mcp list 2>&1 | Out-String) -split "`n" | Where-Object { $_ -match 'devfolio' }
  $mcpOk = [bool]($line -match '(?<!not )(?<!dis)connected')
}
Check 'Devfolio MCP connected' $mcpOk 'see step 1 in START_HERE.md, authorize it with /mcp'

Write-Host 'Getting the fireworks videos (about 120 MB, only the first time)...'
if ($nodeOk) { & node get-footage.mjs }
$clips = @(Get-ChildItem -Path .\footage -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -match '^\.(mp4|mov|webm|m4v)$' })
Check "Real fireworks videos in footage ($($clips.Count) found)" ($clips.Count -ge 1) 'check the internet, then run: node get-footage.mjs'

if ($bad -gt 0) {
  Write-Host ''
  Write-Host "$bad thing(s) need fixing. Claude can still build, but those parts will wait for you." -ForegroundColor Yellow
  $a = Read-Host 'Start anyway? (y/n)'
  if ($a -ne 'y') { exit 1 }
}

# Keep Windows awake while this window is open. Nothing is changed permanently.
Add-Type -Namespace Afterglow -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'
[void][Afterglow.Power]::SetThreadExecutionState([uint32]2147483649)

$goal = (Get-Content -Raw -LiteralPath .\GOAL.txt).Trim()
Set-Clipboard -Value $goal
Write-Host ''
Write-Host 'Starting Claude Code. Watch the first 5 minutes.' -ForegroundColor Cyan
& claude --permission-mode auto --settings .\run-settings.json $goal
[void][Afterglow.Power]::SetThreadExecutionState([uint32]2147483648)
