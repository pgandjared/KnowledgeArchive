# KnowledgeArchive · 知识笔记库

用独立的 Apps Script 项目扫描本人拥有的 Google 文档，按清洗后的全文去重，在 Google Sheets 和手机网页中预览，最后将确认的知识笔记写入新 Google 文档。原文只读。

## 快速开始

1. 将 `gas/` 下的 9 个文件复制到 Google Apps Script。可选用 Node.js 在仓库根目录执行 `node tools/build-copy.cjs`，双击生成的 `Copy.html` 逐个复制源码。
2. 按下方步骤设置脚本属性，执行 `setupLibrary` 和 `scanSources`，确认数据范围后再预览。
3. 将 Web App 部署为仅限自己访问。手机可以直接打开网页，也可以按 [Android 构建指南](android/README.md)制作私人安装包。

仓库只包含程序、测试与说明。请将密钥保存在脚本属性中，避免提交个人部署地址、索引、笔记和签名文件。

## 1. 先确认数据范围

- 扫描全盘本人拥有、未删除的原生 Google Docs，包含根目录和普通子目录，不限于 Gemini 对话。排除他人所有的文档、目标目录及所有下级目录、归档输出和草稿。共享给你的文档不一定属于你。
- `scanSources` 仅登记来源元数据，不打开原文正文，不调用模型，也不会创建归档文档。首次试用建议从这里开始。
- 预览和直接归档时，首次提炼会通过 HTTPS 把原标题、清洗后的正文或节选发送到你配置的模型服务，可能产生费用。原文中已有的链接和个人信息也可能随正文发送。仅在接受该服务商的数据处理方式时使用。若 Drive 里有无关私密材料，请仅扫描并逐篇预览，避免批量整理和每日任务。
- 完整清洗正文和模型结果保存在个人索引表中。不要共享项目、索引或归档目录。Apps Script 脚本属性为项目共用配置，项目编辑者可通过代码读取密钥。[Google 脚本属性说明](https://developers.google.com/apps-script/guides/properties)

## 2. 建项目，粘贴 9 个文件

1. 用拥有这些文档的账号登录 [Google Apps Script](https://script.google.com/)，点击「新建项目」，重命名为 `KnowledgeArchive`。
2. 将默认的 `Code.gs` 改名为 `Config`，清空示例代码，粘贴 `Config.gs` 的全部内容。左侧「文件」旁的加号可新建其余文件。网页编辑器会补全扩展名，输入文件名时通常只填下表的名称。
3. 按下表创建 6 个脚本和 2 个 HTML 文件。新建 HTML 后先全选清空模板，再粘贴完整内容，包括 `Client.html` 最外层的 script 标签。
4. 打开左侧「项目设置」，勾选「在编辑器中显示 appsscript.json 清单文件」。回到编辑器，替换现有 `appsscript.json` 的全部内容并保存。无需新建同名脚本。[显示项目清单](https://developers.google.com/apps-script/concepts/manifests)

| 顺序 | 要粘贴的文件 | 编辑器类型和名称 | 职责 |
| --- | --- | --- | --- |
| 1 | Config.gs | 脚本 · Config | 分类、属性、权限检查、初始化 |
| 2 | Storage.gs | 脚本 · Storage | 表头、分块、哈希、搜索 |
| 3 | Documents.gs | 脚本 · Documents | 只读提取、清洗、归档排版 |
| 4 | AI.gs | 脚本 · AI | 提示词、JSON Schema、两个接口 |
| 5 | Main.gs | 脚本 · Main | 扫描、去重、批次、续传与每日任务 |
| 6 | Web.gs | 脚本 · Web | doGet 和查询接口 |
| 7 | Index.html | HTML · Index | 页面、样式、图标 |
| 8 | Client.html | HTML · Client | 交互、阅读、公式 |
| 9 | appsscript.json | 项目自带清单 | V8、授权范围、仅本人可用的 Web App |

不需要开启高级 Drive API、安装 npm 包或向 GAS 上传测试、截图和复制页。请保留大小写和全部文件内容。脚本文件处于同一项目即可。

## 3. 填写脚本属性

进入「项目设置 → 脚本属性 → 添加脚本属性」，逐行填写，保存时不要带引号。首次仅初始化、扫描时只需要 `ARCHIVE_FOLDER_NAME`。模型请求前填完对应列的其余四项。两种接口任选其一。

| 属性 | OpenAI 或兼容 Chat Completions | Gemini 原生 generateContent |
| --- | --- | --- |
| ARCHIVE_FOLDER_NAME | 知识笔记库 | 知识笔记库 |
| LLM_PROVIDER | openai | gemini |
| LLM_BASE_URL | https://api.openai.com/v1 | https://generativelanguage.googleapis.com/v1beta |
| LLM_API_KEY | 你的 OpenAI 或兼容服务密钥 | 你的 Gemini API 密钥 |
| LLM_MODEL | 该账号可用的模型 ID | 该账号可用的模型 ID |

- 模型名称填写服务商当前列出的准确 ID。表中演示的是官方基础地址。兼容站按服务商要求填 HTTPS 根路径，OpenAI 模式自动补上 `/chat/completions`，也能识别完整端点。Gemini 模式补上 `/models/模型名:generateContent`。不要把 Key 放在网址里。
- 获取密钥可访问 [OpenAI API Keys](https://platform.openai.com/api-keys) 或 [Google AI Studio](https://aistudio.google.com/apikey)。只填入脚本属性，无需在聊天中提供。
- 输出模式默认 `schema`，分别使用 [OpenAI 结构化输出](https://developers.openai.com/api/docs/guides/structured-outputs) 和 [Gemini JSON Schema](https://ai.google.dev/gemini-api/docs/structured-output)。如果兼容网关拒绝 Schema，尝试改为 `json`，仍不支持时改为 `prompt`。三种模式均在本地校验 JSON。

使用 DeepSeek 时可选择 `LLM_PROVIDER=openai` 和 `LLM_FORMAT=json`，将 `LLM_BASE_URL` 设为 `https://api.deepseek.com`，并按自己的账号填写 `LLM_MODEL` 和 `LLM_API_KEY`。

### 可选参数

| 属性 | 默认值 | 含义 |
| --- | --- | --- |
| LLM_FORMAT | schema | schema、json、prompt |
| BATCH_SIZE | 5 | 每批处理 1 至 10 篇，初次建议填 1 |
| SCAN_LIMIT | 100 | 一次最多检查 1 至 500 个 Drive 候选文件，含已登记项 |
| MAX_RUNTIME_SECONDS | 270 | 90 至 300 秒，在发起下一步前检查剩余时间 |
| MAX_INPUT_CHARS | 24000 | 1000 至 200000 字符，按模型上下文与费用调整 |
| AUTO_CATEGORY | on | 自动扩展分类，推荐在网页「运行记录与设置」中开关。off 只使用已有分类 |
| AUTO_RUN_MODE | preview | preview、archive、off，需另外安装触发器 |
| AUTO_RUN_HOUR | 3 | 每日运行时段的起始小时，0 至 23 |
| TIMEZONE | Asia/Shanghai | IANA 时区名称，用于显示和每日任务 |

脚本自动维护 `ARCHIVE_FOLDER_ID`、`INDEX_SHEET_ID`、`CATEGORY_FOLDER_IDS`、`AUTO_CATEGORY_PATHS`、`AUTO_CATEGORY_FOLDER_IDS`、`INITIALIZED`、`SCHEMA_VERSION`、扫描令牌和运行状态。请不要手填、复制到其他项目或清空这些内部属性，也不要设置请求 timeout 参数。

## 4. 初始化并检查索引

1. 在编辑器顶栏的函数下拉框选择 `setupLibrary`，点击「运行」。首次运行需用自己的账号完成 Google 授权。程序需要读取 Drive 和 Docs、创建归档文档和索引、验证本人邮箱、访问模型接口以及管理项目触发器的权限。请核对项目和权限范围后再授权。
2. 打开「执行日志」里的索引表与归档根目录链接。脚本首次会创建独立目录；若 Drive 已有同名目录，也不会自动接管它。之后按保存的 ID 复用。重复运行初始化不会清空索引。
3. 选择 `scanSources` 运行一次。在 `Index` 中核对标题、来源链接与 `pending` 状态。发现范围与预期不一致时先检查账号和所有权。一次最多扫描 SCAN_LIMIT 个候选文件，再次运行继续扫描。
4. 需要在编辑器中试运行时，把 `BATCH_SIZE` 设为 `1`，运行 `runPreviewBatch` 或 `runBatch`。若想自己选择第一篇，直接执行下一节的部署，再从手机或电脑网页选择「待处理 → 目标标题 → 仅预览这篇文档」。
5. 在 `Index` 检查 `new_title`、分类、标签、摘要和 `preview` 状态。预览会保存提炼结果，暂不创建归档 Docs。不要把手改索引当作审批，确认以网页按钮为准。

### 提示词 2.0 与知识校对

新版标题优先控制在 12 至 20 个字符。新生成的标题含标点及空格最多 28 个字符，只用一个全角冒号。旧预览仍可阅读。模型在一次提炼中核对前提、反例、易错点、例句、表格和口诀，纠正明确错误，对影响结论且依据不足的内容标记「待核实」。脚本验证数据结构与标题格式。模型的自检无法保证事实完全正确，重要结论仍应核对可靠来源。

### 索引表怎么读

| 工作表 | 内容 |
| --- | --- |
| Index | 每个 doc_id 一行。cleaned_content 只显示前 260 个字符，master_note_id 关联主笔记，archived_doc_id 是新文档 ID |
| Notes | 每个 content_hash 一份主笔记，含标题、分类、JSON 引用、搜索引用和归档进度 |
| Content | 完整清洗正文、验证后的 JSON、搜索文本。按 content_id 和 chunk_index 分块，单块上限 24000 字符 |
| RunLogs | 每批扫描、处理、重复、失败、模型请求次数和停止原因 |

建议使用筛选视图查看数据，避免在运行期间排序、改表头、删行、删列、直接改状态或移动目标目录。所有权、列名或归档文件身份校验失败时会停止相应操作。

## 5. 发布仅自己可用的 Web App

1. 在编辑器右上角选择「部署 → 新建部署」，在类型设置中选择「Web 应用」。
2. 执行身份选「我」，访问权限选「仅限我自己」。保存部署并完成授权。如果账号策略没有仅本人选项，请先向账号管理员核对，不要改为公开访问。[部署 Web App](https://developers.google.com/apps-script/guides/web) · [访问权限](https://developers.google.com/apps-script/manifest/web-app-api-executable)
3. 复制以 `/exec` 结尾的正式网址，在手机浏览器用同一 Google 账号打开。以 `/dev` 结尾的地址用于编辑测试。直接打开磁盘上的 Index.html 无法调用 GAS。
4. iPhone 用 Safari 打开，点共享菜单里的「添加到主屏幕」。Android 用 Chrome 打开，点右上角菜单中的「添加到主屏幕」或「创建快捷方式」。手机入口需要联网。[Apple 操作说明](https://support.apple.com/zh-cn/guide/iphone/iphea86e5236/ios) · [Chrome 操作说明](https://support.google.com/chrome/answer/15085120?co=GENIE.Platform%3DAndroid&hl=zh-Hans)
5. 修改源码后，到「部署 → 管理部署 → 编辑」，选择新版本并重新部署，原网址可继续使用。修改脚本属性后下一次运行即可读取新值。[管理部署](https://developers.google.com/apps-script/concepts/deployments)

## 6. 手机上怎么用

- 首次可以点「仅扫描来源」。之后也可以点右上角时钟，在运行记录页继续扫描。点首页统计数字切换已归档、待确认、待处理、重复和失败列表。
- 仅试一篇时，在「待处理」打开目标条目，点「仅预览这篇文档」。在「待确认」打开生成的笔记，点「确认并归档这篇笔记」。该按钮只处理选中的笔记。
- 旧版待确认笔记可点「用新版提示词重新预览 → 重新预览这篇」。只会重新提炼所选主笔记，可能产生一次模型费用。若原始标题或清洗后的正文有变化，系统会在发送前停止。新版校验成功后，列表、正文、关联副本和全文搜索一起切换，旧版分块保留在 Content。生成失败可从运行记录查原因，原有预览仍可查阅。切换成功后本版不再显示重做按钮。
- 「预览新文档」先扫描，再按批次提炼。「立即增量整理」优先批量归档待确认项，剩余名额会直接整理未预览的新文档。若只确认一篇，请用详情页按钮。
- 如预览后正文改变，原来的确认不会直接发布新内容，将重新产生预览或关联已存在的主笔记。已完成的 `done` 和 `duplicate` 默认跳过，编辑原文不会覆盖既有归档。
- 搜索作用于当前状态及分类，支持原标题、新标题、摘要、标签和提炼后的正文。可选择一级分类及二级分类。每页 20 条。点击条目阅读全文或打开原文和归档文档。
- 「运动健身」对应一级目录 `05_运动健身`，可直接归类，无需选择二级分类。请在「待确认」下查看尚未归档的运动笔记。
- 右上角主题按钮切换深色、浅色与跟随系统。阅读页按需从 jsDelivr 取固定版本的 KaTeX 资源并校验脚本和样式完整性，浏览器本地渲染公式。资源无法加载时显示 LaTeX 源码。Google Docs 中保留 LaTeX 文本。
- 失败条目会记录错误阶段和提示。临时错误会在后续符合模式的批次自动重试，最多累计 3 次尝试，包含首次。修复后也可手动点「重试失败项」，会按原模式重试，包括原来选择的正式归档。

### 自动扩展分类

- 默认开启。点右上角时钟进入「运行记录与设置」即可开关和查看最近新增的分类。分类开关与每天运行的触发器相互独立。
- 直接预览新文档即可。每篇沿用一次提炼请求，优先复用已有路径。模型找不到合适的分类时通过 `suggested_category` 提建议，脚本核对格式、已有名称和常见别名。比如「数学/线性代数」会补到「03_数学」下，全新学科「物理」可获得「06_物理」。同批后续文档即可使用新增分类。分类名称会出现在后续提炼请求的可选列表中。
- 仅允许一级或两级，每级用 2 至 14 个字符。为控制提示词长度和分类数量，默认最多自动新增 40 项，一级和二级分别计数。名称含糊、路径不合规、开关关闭或剩余额度不足时保留在「待分类」，详情会显示建议。模型判断可能有误，重要笔记请先检查预览。
- 预览只登记分类和笔记，不创建归档文档或新分类文件夹。正式归档时才为新增分类建相应目录。若出现未登记的同名目录会停止该篇写入，请先核对目录归属。重新初始化会保留扩展目录映射。
- 关闭开关不删除已有分类。历史预览、已归档笔记和重复副本沿用已保存的分类。一级分类超过 8 项时，页面还会显示快速选择菜单。

## 7. 每日触发器

1. 先检查前几篇预览效果和调用费用。默认不会自动安装任何触发器。
2. 在脚本属性选择 `AUTO_RUN_MODE=preview` 让系统每天预览一批。改为 `archive` 会自动处理新文档，保留已处于待确认状态的预览。仅需手动运行时选择 `off`。
3. 设置 `AUTO_RUN_HOUR` 和 `TIMEZONE`。在编辑器中手动运行一次 `installDailyTrigger`。它只替换调用 `dailyJob` 的触发器。到左侧「触发器」核对只有一条该任务。修改小时或时区后重新运行安装函数。
4. 每天只跑一个批次，设为 3 表示当地时间 03 时至 04 时之间，不保证整点。要停用时执行 `removeDailyTrigger`。不要再重复配置同名的手工触发器。[Google 安装式触发器](https://developers.google.com/apps-script/guides/triggers/installable)

## 8. 边界与故障排查

- 时间预算属于软截止，GAS 单次执行通常上限 6 分钟。程序逐篇保存进度，发请求前检查时间，无法中止已经发出的同步请求。若单篇频繁超时，减小 BATCH_SIZE、MAX_INPUT_CHARS 或更换响应更快的模型。强制中断后再次运行同一模式即可恢复。外部服务收到请求但返回结果尚未持久化时，无法保证绝对只计费一次。[Apps Script 配额](https://developers.google.com/apps-script/guides/services/quotas)
- 清洗后的完整正文按 UTF-8 计算 SHA-256，完全一致才合并。超长文档只将头、中、尾节选送入模型，索引及页面会标注。图片不做 OCR，原生复杂公式可能无法提取。标签页 API 缺失或出错时回退到默认正文并显示提示。
- 已提炼结果按内容哈希复用。改变模型或提示词不会强制重做历史笔记。发布新版提示词时同步递增 Config.gs 中的数字版本 `KA_PROMPT`，再更新原部署。Notes 的 `note_json` 和 `search_text` 指向当前使用的分块。副本即使原题不同也只关联主笔记，主笔记正式完成前副本归档链接可以为空。
- HTTP 401/403 检查密钥和权限，404 检查模型名、地址和路径，400 检查 JSON 模式与上下文长度，429 检查额度及速率限制。服务异常时先看首页时钟和 RunLogs，再看 Index 的 error_stage、error_msg。
- 扫描统计只覆盖已登记来源。扫描令牌过期会从头重扫，已登记 doc_id 不会重复添加。若扫描时无法确认文件归属或所在目录，会跳过该候选项，计入 scan_errors。
- 若在草稿创建过程中中断，系统只恢复身份标识和来源检查均通过的文件。临时文件名以 KA-DRAFT- 开头。身份校验失败时请核对 Notes 的 archive_marker、archived_doc_id 与 Drive 描述，避免把原文档 ID 填入归档字段。不要未经核实删除或改名。
- 若发现目录 ID 丢失或表头不匹配，先从备份恢复对应属性或索引。保留索引及项目属性有助于防止误建第二套归档。相同项目的并发运行会由脚本锁拦截。

## 9. 本地验证

`tests/` 中的测试使用模拟 Google 服务和虚构内容，不会连接你的 Google 账号。用 Node.js 20 或更新版本运行 `node --test tests/workflow.test.cjs`。可选的浏览器测试需要 Playwright 与 Chrome，运行 `node tests/mobile.cjs`，或附加 `--offline` 验证公式降级。生成复制页后还可运行 `node tests/copy.cjs`。首次真实授权、模型可用性、Google 配额和正式发布仍需在个人账号环境中确认。
