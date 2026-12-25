param([Parameter(Mandatory=$true)][string]$Destination)
$ErrorActionPreference = 'Stop'
$root = (Get-Item -LiteralPath $Destination).FullName
$dir = Join-Path $root 'Feedback'
if (Test-Path -LiteralPath $dir) { throw 'Choose an unused output folder.' }
$null = New-Item -ItemType Directory -Path $dir
$out = Join-Path $dir 'Review.exe'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $compiler /nologo /target:winexe /platform:x64 /optimize+ /checked+ /warnaserror+ /r:System.Windows.Forms.dll /r:System.Drawing.dll "/out:$out" (Join-Path $PSScriptRoot 'Review.cs')
if ($LASTEXITCODE) { throw 'Feedback editor build failed' }
Write-Output $out
