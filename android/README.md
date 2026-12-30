# 知识笔记库 · Android 通用版

[下载最新 APK](https://github.com/pgandjared/KnowledgeArchive/releases/latest/download/KnowledgeArchive.apk) · [发布记录](https://github.com/pgandjared/KnowledgeArchive/releases) · [部署自己的知识库](../README.md#部署准备) · [MIT 许可](../LICENSE)

适用于 Android 6.0 及以上。安装包不绑定任何人的知识库。每个人都可以使用同一份 APK 打开自己的 Apps Script 网页，无需安装开发工具。

## 首次连接

1. 按[部署教程](../README.md#发布手机网页)建立自己的私有 Web App。如果已经部署，进入 Apps Script 的「部署 → 管理部署」，复制「Web 应用」下的完整网址。将访问权限保留为「仅限我自己」。
2. 在手机上从本项目的 [GitHub Releases](https://github.com/pgandjared/KnowledgeArchive/releases/latest) 下载 `KnowledgeArchive.apk`。`Source code` 是源码压缩包，`SHA256SUMS.txt` 是文件校验清单。
3. 核对文件后打开 APK，按 Android 的安装提示操作。仅在信任下载来源时允许该来源安装应用，安装后可收回该项权限。
4. 启动「知识笔记库」，粘贴网址，点「保存并打开」。请使用自己部署的网页。应用只检查网址格式，无法验证部署所有权或服务器是否在线。
5. 在浏览器中登录部署网页的 Google 账号。以后从桌面重新启动时，应用使用已保存的网址。打开网页本身不会开始整理文档或安装触发器。

### 地址应该长什么样

- 个人部署通常是 `https://script.google.com/macros/s/<部署ID>/exec`。
- 部分 Workspace 部署使用 `https://script.google.com/a/macros/<组织域名>/s/<部署ID>/exec`。
- 上面是格式示意。请直接从部署面板复制网址。`/dev`、含查询参数或片段的链接、Google 登录跳转地址、项目编辑器地址和单独的 ID 均不接受。

### 更换、清除与登录

- **更换地址**　关闭浏览器标签页或按返回键回到应用，点「更换地址」。粘贴新地址并保存。点「取消」可保留原设置。支持快捷方式的桌面也可长按图标，直接选择「更换地址」。
- **清除地址**　点「清除地址」并确认。该操作不会更改 Drive、Sheets、原文档、已归档笔记或浏览器的登录状态。
- **换浏览器**　点「登录帮助 → 选择浏览器」，或长按图标选择浏览器。多账号冲突时，可用「复制网址」后在无痕窗口中只登录部署者账号。
- **旧版升级**　v2.3.0 沿用 v2.2.0 的应用 ID 和发布签名。升级后首次打开需填写一次网址。若本机安装的是其他人自行签名的同包名版本，签名不一致时无法直接覆盖，请先妥善保存原来的网址。

## 隐私与工作方式

应用把地址保存在本机的私有设置中，关闭了 Android 应用备份。网址可能出现在浏览器历史中，主动选择「复制网址」也会写入系统剪贴板。请不要在截图或公开问题中展示私人链接。

应用没有申请 Android 权限。网页通过浏览器的 Custom Tabs 打开，必要时使用普通浏览器。网络请求和 Google 登录由浏览器处理。笔记、索引及模型配置由你自己的 Apps Script 管理。请将 API Key 仅填在脚本属性中。手机仍需联网，首次提炼可能产生模型费用。

## 核验 v2.3.0

在[对应版本](https://github.com/pgandjared/KnowledgeArchive/releases/tag/v2.3.0)下载 APK 和同一版本的 `SHA256SUMS.txt`。后续版本的 APK 校验值会改变，请始终比对同一版本。

- 应用 ID 为 `app.knowledgearchive.personal`，版本号为 `20300`。
- APK SHA-256 为 `04a87e576652dfe19952e83352f0962cd7c39f43a552f4ab647a087b4e3928b7`。
- 发布证书 SHA-256 为 `7659768a793ded895fb2b4ef9598189415afb61c952e60e046a2b86bcc5cb558`。

在下载目录打开 PowerShell，即可比对文件校验值。

```powershell
$actual = (Get-FileHash -LiteralPath .\KnowledgeArchive.apk -Algorithm SHA256).Hash
$expected = ((Get-Content -LiteralPath .\SHA256SUMS.txt -First 1) -split '\s+')[0]
$actual -eq $expected
```

结果应为 `True`。如果不一致，请勿安装。Linux 可在同一目录执行 `sha256sum -c SHA256SUMS.txt`。已装 Android Build-Tools 的开发者还可以用 `apksigner verify --verbose --print-certs KnowledgeArchive.apk` 检查签名。

## 开发者自行构建

普通用户直接使用上面的下载链接。修改源码后需要自行构建时，准备 Windows、PowerShell 7、JDK 21、Android SDK Platform 35 和 Build-Tools 35.0.0。保留仓库根目录的 `LICENSE`，脚本会将它一起打包。应用在运行时接受网址，构建过程不需要部署 ID 或 API Key。

在仓库根目录打开 PowerShell。将 SDK 路径换成本机的实际路径。也可通过 `ANDROID_HOME` 或 `ANDROID_SDK_ROOT` 设置。

```powershell
$env:ANDROID_HOME = 'C:\Android\Sdk'
./android/Build.ps1 -UnsignedOnly
```

未签名文件生成在 `android/build/aligned-unsigned.apk`。若需签名安装，运行 `./android/Build.ps1`。首次签名时如无本地签名身份，脚本会创建个人签名库，使用 Windows DPAPI 保护口令，并将文件保存在 `%LOCALAPPDATA%\KnowledgeArchive\Signing`。输出为仓库根目录下的 `知识笔记库-v2.3.0.apk`。

后续升级要沿用同一签名并提高 AndroidManifest.xml 中的版本号。请安全保管签名身份和 Windows 账号，勿将私钥、口令或构建目录提交到仓库。自行生成的密钥不能签出与官方发布证书相同的安装包。

### 离线测试网址校验

```powershell
New-Item -ItemType Directory -Force android/build/url-tests | Out-Null
javac --release 8 -encoding UTF-8 -d android/build/url-tests android/src/app/knowledgearchive/personal/WebAppUrl.java android/tests/WebAppUrlTest.java
java -cp android/build/url-tests app.knowledgearchive.personal.WebAppUrlTest
```

测试只使用虚构地址。真机验收时可依次检查首次空白状态、错误输入被拒绝、保存并打开、重启后自动进入、旋转屏幕、更换地址、清除地址、深色模式和浏览器账号切换。
