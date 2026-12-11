# Zet de studio zo dat hij automatisch start zodra jij inlogt op Windows. Voer dit zelf uit (PowerShell), de studio doet dit nooit uit zichzelf.
# Ongedaan maken: .\uninstall-autostart.ps1
$ErrorActionPreference = 'Stop'
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$cmd = Join-Path $dir 'start-studio.cmd'
$action = New-ScheduledTaskAction -Execute $cmd -WorkingDirectory (Split-Path -Parent $dir)
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero)
Register-ScheduledTask -TaskName 'MapjesmakerStudio' -Action $action -Trigger $trigger -Settings $settings `
  -Description 'Mapjesmaker Studio (alleen lokaal; bereikbaar via je eigen tunnel)' -Force | Out-Null
Write-Host "Taak 'MapjesmakerStudio' aangemaakt. De studio start bij je volgende inlog."
