# 知识笔记库 Android 版 2.2.0

这是一个面向 Android 6.0 及以上设备的个人知识库入口。应用在手机浏览器的 Custom Tabs 中打开已部署的 Web App，也支持普通浏览器。使用时需要联网，并在浏览器中登录部署者的 Google 账号。

## 构建

1. 按[部署指南](../README.md)部署仅本人可用的 Web App。从 `https://script.google.com/macros/s/<部署 ID>/exec` 中复制中间的部署 ID。请勿输入项目 ID、API Key 或完整网址。
2. 在 Windows 上准备 PowerShell 7、JDK 21、Android SDK Platform 35 和 Build-Tools 35.0.0。将 `ANDROID_HOME` 指向 SDK 根目录，或给构建脚本传入 `-Sdk`。
3. 在仓库的 `android` 目录打开 PowerShell。使用下列命令输入部署 ID 并构建签名安装包。

```powershell
$env:KA_DEPLOYMENT_ID = Read-Host 'Apps Script 部署 ID'
./Build.ps1
```

也可以用 `-DeploymentId` 指定部署 ID。添加 `-UnsignedOnly` 可仅检查编译，输出 `build/aligned-unsigned.apk`。未签名的包不能直接安装。

## 安装和升级

签名后的 APK 位于仓库根目录。将其传到手机安装，或在已连接手机且允许 USB 调试时从仓库根目录执行 `adb install -r ".\知识笔记库-v2.2.0.apk"`。若遇到登录问题，长按图标选择「选择浏览器」或「登录帮助」。

签名文件保存在当前 Windows 用户的 `%LOCALAPPDATA%\KnowledgeArchive\Signing` 下，口令由 Windows DPAPI 保护。升级需沿用同一签名并提高清单中的版本号。请在换机前安全备份签名身份。应用 ID 为 `app.knowledgearchive.personal`。

部署 ID 会写入生成的 Java 文件和 APK。请勿提交或分享个人安装包、构建目录、签名文件或口令。DeepSeek 等服务的 API Key 仅保存在 Apps Script 脚本属性中。
