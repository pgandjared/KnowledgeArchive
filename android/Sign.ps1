param(
    [Parameter(Mandatory)][string]$Sdk,
    [Parameter(Mandatory)][ValidatePattern('^[A-Fa-f0-9]{64}$')][string]$ExpectedHash
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$bt = Join-Path $Sdk 'build-tools\35.0.0'
$signer = Join-Path $bt 'lib\apksigner.jar'
$align = Join-Path $bt 'zipalign.exe'
$unsigned = Join-Path $PSScriptRoot 'build\aligned-unsigned.apk'
if ((Get-FileHash -LiteralPath $unsigned -Algorithm SHA256).Hash -ne $ExpectedHash) { throw 'Package changed since build.' }
$manifest = [xml](Get-Content -LiteralPath (Join-Path $PSScriptRoot 'AndroidManifest.xml') -Raw -Encoding UTF8)
$version = $manifest.manifest.GetAttribute('versionName','http://schemas.android.com/apk/res/android')
if ($version -notmatch '^\d+\.\d+\.\d+$' -or $manifest.manifest.package -ne 'app.knowledgearchive.personal') { throw 'Unexpected manifest.' }
$dest = Join-Path (Split-Path -Parent $PSScriptRoot) "知识笔记库-v$version.apk"
$staged = Join-Path $PSScriptRoot ('build\signed-' + [guid]::NewGuid().ToString('N') + '.apk')
if ([Environment]::UserName -match '^CodexSandbox') { throw 'Run signing under the Windows account that owns the application.' }
$homeDir = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'KnowledgeArchive\Signing'
$keystore = Join-Path $homeDir 'personal-release.p12'
$wrapped = Join-Path $homeDir 'password.dpapi'
$aliasName = 'knowledgearchive'
if (![IO.File]::Exists($keystore) -and ![IO.File]::Exists($wrapped)) {
    if ([IO.File]::Exists($dest)) { throw 'No signing identity found for the existing APK.' }
    [IO.Directory]::CreateDirectory($homeDir) | Out-Null
    $pw = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
    $sealed = ConvertFrom-SecureString (ConvertTo-SecureString $pw -AsPlainText -Force)
    [IO.File]::WriteAllText($wrapped,$sealed)
    try {
        $env:KA_APK_STOREPASS = $pw
        & keytool.exe -genkeypair -keystore $keystore -storetype PKCS12 -alias $aliasName -keyalg RSA -keysize 3072 -sigalg SHA256withRSA -validity 12000 -storepass:env KA_APK_STOREPASS -dname 'CN=KnowledgeArchive Personal Android Release' -noprompt
        if ($LASTEXITCODE -ne 0) { throw 'Key generation failed.' }
    } finally { $env:KA_APK_STOREPASS = $null; $pw = $null }
}
if (![IO.File]::Exists($keystore) -or ![IO.File]::Exists($wrapped)) { throw 'Signing files incomplete. Restore the original pair.' }
try {
    $secret = ConvertTo-SecureString ([IO.File]::ReadAllText($wrapped))
    $env:KA_APK_STOREPASS = [System.Net.NetworkCredential]::new('', $secret).Password
    & java.exe -jar $signer sign --ks $keystore --ks-type PKCS12 --ks-key-alias $aliasName --ks-pass env:KA_APK_STOREPASS --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true --v4-signing-enabled false --out $staged $unsigned
    if ($LASTEXITCODE -ne 0) { throw 'Signing failed.' }
} finally { $env:KA_APK_STOREPASS = $null }
& java.exe -jar $signer verify --verbose --print-certs $staged
if ($LASTEXITCODE -ne 0) { throw 'Invalid package signature.' }
& $align -c 4 $staged
if ($LASTEXITCODE -ne 0) { throw 'Invalid APK alignment.' }
[IO.File]::Move($staged,$dest,$true)
Get-Item -LiteralPath $dest | Select-Object FullName,Length
