<p align="center">
  <img src="docs/images/book.svg" width="64" height="64" alt="">
</p>

<h1 align="center">KnowledgeArchive · 知识笔记库</h1>

<p align="center">
  把散落在 Google 文档里的学习问答，整理成能在手机上搜索、阅读和回看原文的笔记。
</p>

<p align="center">
  <a href="#部署准备"><strong>从零部署</strong></a> ·
  <a href="#模型配置">配置 DeepSeek</a> ·
  <a href="#第一篇笔记">试用一篇</a> ·
  <a href="https://github.com/pgandjared/KnowledgeArchive/releases/latest/download/KnowledgeArchive.apk"><strong>下载 Android APK</strong></a> ·
  <a href="#常见问题">常见问题</a> ·
  <a href="LICENSE">MIT 许可</a>
</p>

<p align="center">
  <a href="docs/images/home.png"><img src="docs/images/home.png" width="31%" alt="知识库首页，按状态、关键词和分类查找笔记"></a>
  <a href="docs/images/reading.png"><img src="docs/images/reading.png" width="31%" alt="数学笔记阅读页，显示核心结论、判断规则和排版后的极限公式"></a>
  <a href="docs/images/history-dark.png"><img src="docs/images/history-dark.png" width="31%" alt="深色模式的运行记录与设置页，可查看模型请求数和自动分类开关"></a>
</p>

<p align="center">
  <a href="docs/images/home.png">分类与搜索</a>　·　<a href="docs/images/note-full.png">完整笔记长图</a>　·　<a href="docs/images/history-dark.png">深色模式与运行记录</a><br>
  <sub>手机尺寸浏览器截图 · 使用模拟数据 · 点图可放大</sub>
</p>

如果你经常把 Gemini 对话导出到 Google Docs，过一阵子可能只记得「那道极限题」，想不起当时问了什么。归档后，搜索「主项抵消」就能找到笔记，看到推导和易错点，也能一键回到原文。

- **原文留在原处。** 脚本读取正文、清理导出标记，按清洗后的全文去重。正式归档时在你的 Drive 里新建 Google 文档。
- **先预览再归档。** 可以只预览选中的一篇，检查标题、摘要、分类、公式和对比表。已有相同内容时复用主笔记。
- **手机直接使用。** Google Apps Script 托管页面，Sheets 保存索引。无需自建服务器、购买域名或安装 APK。

> [!IMPORTANT]
> **第一次请先扫描，再选一篇无敏感信息的文档试用。** 扫描覆盖本人拥有的所有未删除的原生 Google 文档，包括与学习无关的文件。扫描不向模型发送正文。首次提炼会将原标题、清洗后的正文或节选发给所配置的模型服务，可能产生费用。批量整理还可能直接归档未预览的文档。

**Android 快速安装**　[下载通用 APK](https://github.com/pgandjared/KnowledgeArchive/releases/latest/download/KnowledgeArchive.apk) · [版本说明与校验文件](https://github.com/pgandjared/KnowledgeArchive/releases/latest) · [安装指南](android/README.md)

已有自己的 Web App？安装后粘贴以 `/exec` 结尾的完整网址，点「保存并打开」。没有网址就先完成下方第 1–7 步。通用 APK 不含共享后端、账号或模型密钥，无需自己编译。

**进阶使用**　[发布手机网页](#发布手机网页) · [批量整理与分类](#批量整理与分类) · [参数与定时任务](#参数与定时任务) · [索引与维护](#索引与维护)

<!-- guide:start -->
## 部署准备

准备一个能使用 Drive、Docs、Sheets 和 Apps Script 的 Google 账号。建议先用电脑配置，再在手机上打开。**初始化和扫描无需 API Key**，可以先确认扫描范围，再决定是否启用模型。

### 1. 创建 Apps Script 项目

1. 打开 [Google Apps Script](https://script.google.com/)，使用拥有原文档的账号登录，点击「新建项目」，命名为 `KnowledgeArchive`。
2. 打开左侧齿轮「项目设置」，勾选「在编辑器中显示 appsscript.json 清单文件」。返回「编辑器」，会看到项目自带的清单。[Google 清单说明](https://developers.google.com/apps-script/concepts/manifests)
3. 打开本仓库的 [gas 目录](gas/)。网页方式可以逐个点开下表中的文件，用 GitHub 的复制原始文件按钮复制全文。也可以从仓库首页选择 **Code → Download ZIP**，解压后用文本编辑器打开文件。

### 2. 复制 9 个文件

把默认的 `Code.gs` 重命名为 `Config`，其余文件通过「文件」旁的加号创建。编辑器会补扩展名，只输入下表中间一列的名称。粘贴前清空模板，保留大小写和 HTML 文件中的完整标签。

| 仓库源码 | 编辑器中的操作 | 用途 |
| --- | --- | --- |
| [Config.gs](gas/Config.gs) | 脚本 · `Config` | 初始化、属性和分类 |
| [Storage.gs](gas/Storage.gs) | 脚本 · `Storage` | 表格、正文分块和搜索 |
| [Documents.gs](gas/Documents.gs) | 脚本 · `Documents` | 读取、清洗和新文档排版 |
| [AI.gs](gas/AI.gs) | 脚本 · `AI` | 提示词、模型接口和结果校验 |
| [Main.gs](gas/Main.gs) | 脚本 · `Main` | 扫描、去重、批处理和定时任务 |
| [Web.gs](gas/Web.gs) | 脚本 · `Web` | `doGet` 和网页调用接口 |
| [Index.html](gas/Index.html) | HTML · `Index` | 手机页面、样式和图标 |
| [Client.html](gas/Client.html) | HTML · `Client` | 筛选、阅读和公式渲染 |
| [appsscript.json](gas/appsscript.json) | 替换现有清单 | V8、权限范围和 Web App 设置 |

保存项目，确认共有 **6 个脚本、2 个 HTML 文件、1 个清单**。无需启用高级 Drive 服务，也无需把整个仓库上传到 Apps Script。

**可选的离线复制助手**　如果电脑装有 Node.js 20 或更高版本，在解压后的仓库根目录运行 `node tools/build-copy.cjs`。双击生成的 `Copy.html`，依次点「复制完整源码」，回到对应文件粘贴。页面上的勾表示内容已复制，仍需在 Google 编辑器里保存。

### 3. 只填写初始属性

打开「项目设置 → 脚本属性 → 添加脚本属性」。每个属性占一行，左边填名称，右边填值，不加引号，也不用输入等号。最后点「保存脚本属性」。[Google 脚本属性说明](https://developers.google.com/apps-script/guides/properties)

- `ARCHIVE_FOLDER_NAME` 填 `知识笔记库`。这是初始化唯一必填的属性。
- `BATCH_SIZE` 建议先填 `1`，试用后可以调高。它限制每批处理的篇数，不能指定处理哪一篇。
- `AUTO_RUN_MODE` 建议先填 `off`。整个手动流程都不需要创建触发器。

## 初始化与扫描

### 4. 运行 setupLibrary 并授权

1. 回到「编辑器」，打开 `Config.gs`，从顶部函数下拉框选择 `setupLibrary`，点击「运行」。
2. 看到「查看权限」时选择本人账号。核对项目和代码，确认后再授予所用功能的权限。Drive、Docs 和 Sheets 的授权范围包含读写，代码只读来源文档，写入新笔记、目录和索引。其他权限用于核对本人邮箱、连接模型服务和管理触发器。授予自动运行权限本身不会创建每日任务。[Google 授权说明](https://developers.google.com/apps-script/guides/services/authorization)
3. 展开下方「执行日志」，找到「初始化完成」以及索引表和归档目录两个链接。打开后，应看到 **知识笔记总索引** 和分类文件夹。

首次初始化会新建专属目录，即使 Drive 里已有同名文件夹也不会接管。后续通过自动保存的 `ARCHIVE_FOLDER_ID` 和 `INDEX_SHEET_ID` 复用。**请保留这些自动生成的属性。**

### 5. 运行 scanSources 核对范围

切换到 `Main.gs`，选择 `scanSources` 并运行。脚本仅登记文档 ID、标题、链接、时间等元数据。它不会读取正文、调用模型或生成归档文档。

- 在总索引的 `Index` 工作表中查找一篇自己的文档，首次登记的状态应为 `pending`。
- 在 `RunLogs` 查看最新一行。`llm_calls` 应为 `0`。同时检查 `added_count`、`scan_errors`、`stop_reason` 和 `message`，不要只看编辑器的「执行完毕」。
- 搜索范围包括 Drive 根目录和普通子文件夹，排除回收站、他人拥有的文档、归档目录及其下级目录、归档输出与草稿。PDF、Word 文件和只共享给你的文档不会自动转成来源。
- 默认每轮最多检查 100 个候选文件，扫描阶段另有约 30 秒的时间限制。文档较多时可再次运行，脚本会接着扫描，按 `doc_id` 避免重复登记。

如果你只想先列出来源，到这里就可以停下。后续步骤会用到模型和个人网页。

## 模型配置

### 6. 在脚本属性里选择一家服务

**第一次提炼前，请确认选中的文档可以发给模型服务商。** 请求会带上原标题、清洗后的正文或节选，可能包含原文中的链接和个人信息。即使只预览，也可能产生费用。

回到「项目设置 → 脚本属性」，保留已有属性，添加下表中的 5 项。下面以 DeepSeek 为例，按账号实际情况填写模型名和密钥。

| 属性名 | DeepSeek 示例 | 填写说明 |
| --- | --- | --- |
| `LLM_PROVIDER` | `openai` | 接口协议，注意这里填小写的 `openai` |
| `LLM_BASE_URL` | `https://api.deepseek.com` | 服务商的 HTTPS 基础地址 |
| `LLM_MODEL` | `deepseek-flash` | 服务商列出的模型 ID |
| `LLM_FORMAT` | `json` | 让脚本使用 JSON 对象模式 |
| `LLM_API_KEY` | 自己创建的 API Key | 仅填密钥本身，无需 `Bearer` 前缀 |

DeepSeek 使用 OpenAI 兼容协议。这里的 `json` 由脚本转换为请求参数 `json_object`。模型 ID 可能更新，可在 [DeepSeek 接入说明](https://api-docs.deepseek.com/zh-cn/) 和 [JSON 输出示例](https://api-docs.deepseek.com/zh-cn/guides/json_mode) 核对。密钥可在 [DeepSeek 开放平台](https://platform.deepseek.com/) 创建。

点「保存脚本属性」后即可关闭设置页。**请勿把真实密钥写进 URL、源码、表格、截图或 GitHub Issue。** 脚本属性由同一项目共用，有编辑权限的人可以通过代码读取。请保持个人脚本、总索引和归档文件夹私有。

### 使用 OpenAI 或 Gemini

如果已按上表配置 DeepSeek，请直接进入第 7 步。换用其他服务时，同时更换对应账号的模型 ID 和 API Key。

- **OpenAI**　`LLM_PROVIDER` 填 `openai`，`LLM_BASE_URL` 填 `https://api.openai.com/v1`，`LLM_FORMAT` 填 `schema`。选择支持结构化输出的 [Chat Completions 模型](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create)。使用兼容网关时按服务商要求替换基础地址，脚本会自动补齐 `/chat/completions`。
- **Gemini**　`LLM_PROVIDER` 填 `gemini`，`LLM_BASE_URL` 填 `https://generativelanguage.googleapis.com/v1beta`，`LLM_FORMAT` 填 `schema`。选择支持 [generateContent](https://ai.google.dev/api/generate-content) 的模型。脚本会追加模型名和 `:generateContent`。
- **模型不支持结构化输出时**，先将默认的 `schema` 改为 `json`，仍不兼容再试 `prompt`。三种模式都会校验返回结果的字段和类型。[OpenAI 结构化输出](https://platform.openai.com/docs/guides/structured-outputs) · [Gemini 结构化输出](https://ai.google.dev/gemini-api/docs/structured-output)

## 发布手机网页

### 7. 新建仅自己可用的 Web App

1. 在 Apps Script 右上角点「部署 → 新建部署」。点击「选择类型」旁的齿轮，选择「Web 应用」。
2. 说明可以填「知识笔记库第一版」。执行身份选 **我**，访问权限选 **仅限我自己**。如果组织账号没有此选项，先联系管理员核实。公开 GitHub 源码不需要公开个人网页。[部署说明](https://developers.google.com/apps-script/guides/web) · [访问权限](https://developers.google.com/apps-script/manifest/web-app-api-executable)
3. 点「部署」，按提示授权，复制「Web 应用」下以 `/exec` 结尾的网址。请保存完整网址。部署 ID 只是一段标识，`/dev` 是编辑者测试入口。
4. 在手机浏览器登录同一 Google 账号并打开网址。能看到「知识笔记库」首页，点「待处理」能看到刚才扫描的标题，就可以试用。直接双击 `Index.html` 无法连接 Apps Script。

### 添加到主屏幕

- **iPhone** 用 Safari 打开网页，点「分享 → 添加到主屏幕」。[Apple 操作说明](https://support.apple.com/zh-cn/guide/iphone/iphea86e5236/ios)
- **Android** 用 Chrome 打开网页，点右上角菜单，选「添加到主屏幕」或「创建快捷方式」。[Chrome 操作说明](https://support.google.com/chrome/answer/15085120?co=GENIE.Platform%3DAndroid&hl=zh-Hans)

### 安装 Android 通用版

1. 在 Android 6.0 或更高版本的手机上[下载 KnowledgeArchive.apk](https://github.com/pgandjared/KnowledgeArchive/releases/latest/download/KnowledgeArchive.apk)，核对[发布页与校验文件](https://github.com/pgandjared/KnowledgeArchive/releases/latest)后安装。请勿下载成 Source code 压缩包。
2. 首次打开时粘贴第 7 步的完整 Web App 网址，点 **保存并打开**。应用只接受正式的 `https://script.google.com` 部署链接。请使用自己部署的地址，不要输入密码、API Key 或单独的部署 ID。
3. 在浏览器中登录部署者账号。以后从桌面重新启动会使用已保存的地址。从浏览器返回应用，可以「更换地址」或「清除地址」。支持桌面快捷方式的手机也可以长按图标更换地址。
4. 清除地址只移除本机配置，云端笔记和浏览器登录状态保持不变。换用其他浏览器、从旧版升级、校验安装包和自行构建请看 [Android 指南](android/README.md)。

## 第一篇笔记

### 8. 只预览一篇

在 Drive 里找一篇无敏感信息的 Google 文档。如果还没有，可以新建一篇短文，标题写「为什么不能直接替换」，正文写「求 x 趋近于 0 时 (sin x − x) / x³ 的极限。一次项抵消后，需要保留 sin x 的三次项。」然后点网页右上角的时钟，选择「仅扫描来源 → 开始扫描」。

1. 回首页，点 **待处理**，搜索原标题，点开目标文档。
2. 点 **仅预览这篇文档 → 开始预览**。首次提炼会使用你的模型额度，完成后只保存预览，不会创建归档文档。
3. 在 **待确认** 打开结果。检查新标题、分类、结论、公式和易错点。示例题的极限应为 `−1/6`。如果正文已经存在，记录可能出现在「重复跳过」。
4. 点右上角时钟，查看本次的「预览」「归档」「失败」「模型请求」统计。若只想看效果，在这里停下即可。

### 9. 确认后再归档

回到「待确认」，打开同一篇笔记，点 **确认并归档这篇笔记 → 确认归档**。原文清洗后的正文没变且缓存完整时，会复用已保存的模型结果。若正文改变，系统会重新生成预览或关联已有主笔记，可能再次请求模型。

**如何判断成功**　首页「已归档笔记」中能找到新标题，详情底部的「查看原文档」和「查看归档文档」分别指向原件与新文档。总索引中该行的 `status` 应为 `done`，`archived_url` 应有值。上面的数学示例通常会保存到 `知识笔记库 / 03_数学 / 高等数学_极限与微积分`。

## 批量整理与分类

### 选对按钮

| 操作 | 处理范围 | 是否请求模型 | 是否新建归档文档 |
| --- | --- | --- | --- |
| 仅扫描来源 | 登记来源元数据 | 否 | 否 |
| 仅预览这篇文档 | 一篇待处理原文 | 缺少缓存时 | 否 |
| 确认并归档这篇笔记 | 一篇待确认笔记 | 通常复用缓存，变更时可能请求 | 核对通过后创建 |
| 预览新文档 | 扫描后预览一批 | 缺少缓存时 | 否 |
| 立即增量整理 | 优先归档待确认项，再处理到期的失败项和新文档 | 可能 | 是 |
| 重试失败项 | 按原任务模式批量重试 | 可能 | 原任务为正式归档时可能创建 |

**只想归档已审阅的一篇时，请用详情页的确认按钮。** 首页「立即增量整理」还有剩余名额时，会直接整理新文档。若 Drive 中混有其他私人材料，请使用单篇操作，避免批量处理或开启定时任务。

在编辑器里，`Main.gs` 的 `runPreviewBatch` 和无参数的 `runBatch` 都会预览一批，`runArchiveBatch` 会正式整理一批。预览模式（Dry Run）也会写入索引并可能产生费用。

### 搜索、分类与阅读

- 搜索限定在**当前状态和分类**内，匹配原标题、新标题、标签、摘要和提炼后的正文。默认展示已归档笔记，找不到时先切换状态，再清除分类筛选。单次最多输入 80 个字符，每页 20 条。
- 内置英语、考研备考、数学、计算机、运动健身和待分类。点一级分类后可选二级目录。运动健身可以直接归入 `05_运动健身`。
- 「运行记录与设置 → 自动扩展分类」默认开启。模型在同一次提炼中提供建议，脚本检查名称和别名。例如，数学下可新增「线性代数」。预览仅登记分类，正式归档才创建新目录。最多自动增加 40 项，一级和二级分别计数。
- 关闭自动扩展会保留已有目录。建议不合规或达到上限时，笔记留在 `99_待分类`，详情中可查看建议。分类开关与每日任务彼此独立。
- 右上角主题按钮可切换浅色、深色和跟随系统。阅读含公式的笔记时，浏览器按需从 jsDelivr 加载 KaTeX，校验脚本和样式后在本地渲染。资源不可用时保留 LaTeX 文本，归档 Google 文档也保留公式源码。

## 参数与定时任务

以下属性均可选。修改后点「保存脚本属性」，下次运行时生效。之前手动填入的值优先于默认值。

| 属性 | 默认值 | 何时调整 |
| --- | --- | --- |
| `BATCH_SIZE` | `5` | 每批 1–10 篇。先试 1 篇，再根据耗时增加 |
| `SCAN_LIMIT` | `100` | 每轮检查 1–500 个候选文件，包含已登记项 |
| `MAX_RUNTIME_SECONDS` | `270` | 软时间预算，范围 90–300 秒 |
| `MAX_INPUT_CHARS` | `24000` | 模型输入正文上限，范围 1000–200000 字符 |
| `AUTO_CATEGORY` | `on` | `off` 关闭自动扩展，也能在网页切换 |
| `AUTO_RUN_MODE` | `preview` | `preview`、`archive` 或 `off`，需另行安装触发器 |
| `AUTO_RUN_HOUR` | `3` | 当地时段的起始小时，范围 0–23 |
| `TIMEZONE` | `Asia/Shanghai` | 定时任务使用的时区，初始化时也会设置表格时区 |

### 可选的每日任务

只想手动使用时可以跳过本节。默认没有触发器。若希望每天生成一批待确认笔记，先确认扫描范围和预算，再做以下设置。

1. 把 `AUTO_RUN_MODE` 从 `off` 改为 `preview`，设置 `AUTO_RUN_HOUR` 和 `TIMEZONE`。例如 `3` 对应当地时间凌晨 3 点到 4 点之间，不保证整点执行。
2. 在 `Main.gs` 中手动运行一次 `installDailyTrigger`。打开左侧「触发器」，确认只有一条 `dailyJob`。以后修改小时或时区，需再次运行安装函数。[Google 定时触发器说明](https://developers.google.com/apps-script/guides/triggers/installable)
3. 每天只跑一批。若改为 `archive`，每日任务会直接整理符合条件的新文档，保留已经处于「待确认」的预览。请先评估内容外发和费用。
4. 暂停时设 `AUTO_RUN_MODE` 为 `off`。要移除计划，运行 `removeDailyTrigger`，再到触发器列表确认 `dailyJob` 已消失。

## 索引与维护

### 在哪里查看进度

点首页右上角的时钟可查看最近 12 批记录，并打开总索引表。想追踪某一篇时先查 `Index`，想知道本批发了几次请求时查 `RunLogs`。

- **Index** 每个来源一行。`status` 可能是 `pending`（待处理）、`preview`（待确认）、`done`（已归档）、`duplicate`（重复）或 `error`（失败）。`cleaned_content` 仅保留前 260 个字符的预览。
- **Notes** 每个内容哈希对应一份主笔记，保存标题、分类、提炼结果引用和归档进度。重复原文通过 `master_note_id` 关联，主笔记完成后再同步归档链接。
- **Content** 分块保存完整清洗正文、模型结果和搜索文本。单块最多 24,000 个字符。索引含完整文档内容，请勿共享。
- **RunLogs** 保存扫描、登记、预览、归档、重复、失败和模型调用次数，以及停止原因。

### 什么时候会复用已有结果

- 脚本清理导出残留和多余转义，尽量保留列表、表格和数学公式，再对完整清洗正文计算 SHA-256。正文完全相同才合并，标题不同也可命中。相似内容不会自动合并。
- 超长文档仅把开头、中间、结尾的节选发给模型，索引的 `is_truncated` 会标记节选。图像不会自动做 OCR。若无法读取多标签页，脚本会尝试默认正文并写入 `read_warning`。
- 已归档和重复项默认跳过。修改原文不会自动覆盖旧归档。对于符合条件的旧版预览，详情页会显示「用新版提示词重新预览」。这会只重做所选主笔记，可能再次计费，成功后切换到新结果。
- 模型会核对前提、例句和易错点，仍可能出错。脚本能验证结构和标题格式，重要结论还需自行查证。

### 更新与恢复

1. 更新前备份索引和项目配置，安全保管，切勿把备份提交到 GitHub。使用原 Apps Script 项目更新 `gas/` 中对应文件，保留原属性和目录 ID。
2. 保存后选择「部署 → 管理部署 → 编辑 → 新版本 → 部署」，这样手机可以继续使用原来的 `/exec` 网址。只改脚本属性通常无需重新部署。[管理部署](https://developers.google.com/apps-script/concepts/deployments)
3. 脚本逐篇保存进度并阻止并发批次。若运行中断，先查运行记录，再按原模式继续。请勿直接改状态、表头、归档 ID，或在运行时排序和删除行。筛选时优先使用筛选视图。
4. 遇到 `KA-DRAFT-` 开头的临时文档，先核对 `Notes` 中的 `archive_marker`、`archived_doc_id` 和 Drive 描述。脚本仅恢复身份校验通过的草稿，请勿直接改名或删除。

## 常见问题

### 运行按钮旁边没有要找的函数

先保存全部文件，选择正确的脚本。`setupLibrary` 在 `Config.gs`，`scanSources` 和批处理函数在 `Main.gs`。网页由部署入口调用 `doGet`，无需在编辑器里手动运行它。

### 没有授权窗口，或扫描能用、预览却提示权限不足

确认浏览器允许当前 Apps Script 页面打开登录弹窗。只保留部署账号登录，回编辑器运行对应函数。扫描成功不代表已经授予 Docs 或外部服务权限。若曾漏选，可在 [Google 账号的第三方连接](https://myaccount.google.com/connections) 中仅移除自己创建的这个项目的授权，再回编辑器重新运行并核对权限。组织账号被管理员拦截时，请联系管理员。[Google 授权与撤销](https://developers.google.com/apps-script/guides/services/authorization) · [常见故障](https://developers.google.com/apps-script/guides/support/troubleshooting)

### 手机无权访问，或首页一篇笔记都没有

核对打开的是 `/exec` 正式网址，登录的是发布者账号。多账号冲突时可用无痕窗口只登录这个账号。能进首页但已归档数为 0 时，先看「待处理」和「待确认」，再到时钟菜单点「仅扫描来源」。检查文件是否属于自己，是否在排除目录中。

### 模型报错，或预览超时

- `401 / 403` 检查密钥、模型访问权限和服务区域。`404` 检查基础地址、模型 ID 与接口类型。`400` 检查 `LLM_FORMAT`、输入长度和模型支持的参数。
- `429` 或 `5xx` 先核对额度、限流和服务状态。符合条件的临时错误会在后续批次自动重试，最多累计 3 次尝试，包含首次。手动「重试失败项」可能包含正式归档任务。
- Apps Script 单次运行通常限 6 分钟。时间预算只能阻止启动下一步，无法中断已发出的同步请求。可降低 `BATCH_SIZE` 或 `MAX_INPUT_CHARS`。若请求已发送而结果未能保存，再次尝试可能重复计费。[Google 配额说明](https://developers.google.com/apps-script/guides/services/quotas)
- 先看 `RunLogs` 的 `message`，再看 `Index` 的 `error_stage` 和 `error_msg`。排错截图请遮盖密钥、邮箱、网址、文档 ID 和正文。

### 目录重名、表头不匹配，或提示索引不可用

先暂停批处理，核对归档根目录、分类路径、总索引的位置、所有权及回收站。动态分类遇到未登记的同名目录会停止写入。请先从备份恢复正确的 ID 或表头，不要清空脚本属性后反复初始化。

### 如何在本地验证

使用 Node.js 20 或更高版本，在仓库根目录运行 `node --test tests/workflow.test.cjs`。测试使用模拟 Google 服务和虚构文档，不需要个人密钥。可选网页测试需要 Playwright 与 Chrome。运行 `node tests/mobile.cjs` 检查手机端交互，追加 `--offline` 检查公式加载失败时的回退。先执行 `node tools/build-copy.cjs`，再运行 `node tests/copy.cjs`，可检查离线向导的 9 个文件和复制流程。
