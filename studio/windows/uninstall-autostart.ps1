# Verwijdert de geplande taak die de studio bij het inloggen start.
$ErrorActionPreference = 'Stop'
Unregister-ScheduledTask -TaskName 'MapjesmakerStudio' -Confirm:$false
Write-Host "Taak 'MapjesmakerStudio' verwijderd."
