param(
    [string]$Sdk,
    [switch]$UnsignedOnly,
    [string]$DeploymentId = $env:KA_DEPLOYMENT_ID
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if ($DeploymentId -cnotmatch '\A[A-Za-z0-9_-]{20,256}\z') {
    throw 'Provide the Apps Script Web App deployment ID via -DeploymentId or KA_DEPLOYMENT_ID.'
}
if (!$Sdk) { $Sdk = $env:ANDROID_HOME }
if (!$Sdk) { $Sdk = $env:ANDROID_SDK_ROOT }
if (!$Sdk) { throw 'Set ANDROID_HOME or provide -Sdk with the path of your Android SDK.' }
$bt = Join-Path $Sdk 'build-tools\35.0.0'
$api = Join-Path $Sdk 'platforms\android-35\android.jar'
$aapt = Join-Path $bt 'aapt2.exe'
$align = Join-Path $bt 'zipalign.exe'
$d8 = Join-Path $bt 'lib\d8.jar'
$stubs = Join-Path $bt 'core-lambda-stubs.jar'
$signer = Join-Path $bt 'lib\apksigner.jar'
foreach ($file in @($aapt,$align,$d8,$stubs,$api,$signer)) {
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing SDK tool: $file" }
}
function Invoke-AndroidBuildStep([string]$Program, [string[]]$Parameters) {
    & $Program @Parameters
    if ($LASTEXITCODE -ne 0) { throw "$Program failed ($LASTEXITCODE)" }
}
$out = Join-Path $PSScriptRoot 'build'
$work = Join-Path $out ([Guid]::NewGuid().ToString('N'))
$gen = Join-Path $work 'gen'
$classes = Join-Path $work 'classes'
$dex = Join-Path $work 'dex'
foreach ($folder in @($gen,$classes,$dex)) { [IO.Directory]::CreateDirectory($folder) | Out-Null }
$res = Join-Path $work 'resources.zip'
$base = Join-Path $work 'base.apk'
$unsigned = Join-Path $out 'aligned-unsigned.apk'
Invoke-AndroidBuildStep $aapt @('compile','--dir', (Join-Path $PSScriptRoot 'res'),'-o',$res)
Invoke-AndroidBuildStep $aapt @('link','-o',$base,'-I',$api,'--manifest',(Join-Path $PSScriptRoot 'AndroidManifest.xml'),'--java',$gen,'--no-auto-version',$res)
if (!(Test-Path -LiteralPath $base)) { throw 'Resource linking failed' }
# Keep the personal deployment address out of versioned source files.
$deploymentSource = 'package app.knowledgearchive.personal; final class Deployment { static final String ID = "' + $DeploymentId + '"; }'
[IO.File]::WriteAllText((Join-Path $gen 'Deployment.java'), $deploymentSource)
$sources = @(Get-ChildItem -LiteralPath @($gen,(Join-Path $PSScriptRoot 'src')) -Recurse -File -Filter '*.java' | Select-Object -ExpandProperty FullName)
Invoke-AndroidBuildStep 'javac.exe' (@('-encoding','UTF-8','-Xlint:-options','-source','8','-target','8','-bootclasspath',"$api;$stubs",'-g:none','-d',$classes) + $sources)
$bytecode = @(Get-ChildItem -LiteralPath $classes -Recurse -File -Filter '*.class' | Select-Object -ExpandProperty FullName)
Invoke-AndroidBuildStep 'java.exe' (@('-cp',$d8,'com.android.tools.r8.D8','--release','--lib',$api,'--min-api','23','--output',$dex) + $bytecode)
$archive = [IO.Compression.ZipFile]::Open($base,[IO.Compression.ZipArchiveMode]::Update)
try {
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,(Join-Path $dex 'classes.dex'),'classes.dex',[IO.Compression.CompressionLevel]::Optimal) | Out-Null
} finally { $archive.Dispose() }
Invoke-AndroidBuildStep $align @('-f','4',$base,$unsigned)
Invoke-AndroidBuildStep $align @('-c','4',$unsigned)
$digest = (Get-FileHash -LiteralPath $unsigned -Algorithm SHA256).Hash
Write-Output "Unsigned SHA256 $digest"
if (!$UnsignedOnly) { & (Join-Path $PSScriptRoot 'Sign.ps1') -Sdk $Sdk -ExpectedHash $digest }
