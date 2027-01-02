# BestMe

BestMe 是一个本机优先的桌面简历和求职工作台，覆盖美国和加拿大。可在 **Settings → Software language** 切换中文、英文、西班牙文、日文、阿拉伯文、法文和德文。界面、生成简历和匹配分析语言可独立设置。离开设置页时可保存未提交的修改、放弃修改或取消切换。仅修改资料和语言不会触发 AI 连接重查。

[版本记录](docs/releases/) · [项目进展](docs/progress.md)

## 开始使用

1. 在 **Resumes** 按步骤建立简历，或导入有文字层的 PDF／DOCX。核对导入后的字段，再保存版本或导出 PDF。扫描版请粘贴可用文本。
   - **Profile / Experience / Education & Other** 均提供 **AI Grammar Check & Repair**（拼写、语法、标点、断行）和 **AI optimization**（按 **Settings → Resume Elements** 的勾选项优化表达）。仅发送当前步骤的标题、摘要、技能或本步骤的职位与业绩、学历、专业、说明及 Other，不发送独立联系字段、机构名称字段、照片或导入原文。云端服务需开启手动 AI 授权。原文用红色删除线标出删除内容，建议用绿色下划线标出新增内容。取消勾选不合适的修改后应用到草稿；请特别核实职责和数据，再保存版本。
   - 导入会尝试拆分学位、专业、学校及公司地点，例如 `BS in Computer Science | Example University`、`Engineer | Example Inc. | Seattle, WA`。**Special Technical Highlights** 及其正文归入 **Other**，可编辑、参与匹配并导出。不同来源的分隔符可能丢失，请对照原文核实；旧版本不会自动改写。
   - 单击右侧模板应用版式，双击放大预览，按 Esc 退出。到 **Settings → Resume Elements → Resume photo** 上传最多三张共用照片，选中一张后可点击 **Remove photo** 删除。在简历的 **4. Preview** 中单击缩略图直接切换照片，无需重排页面。带照片的模板在预览、PDF 和 Word 中使用所选照片，不会把示例照片写入简历。照片不发送给 AI。删除共用照片不会修改已保存的简历版本。
   - **Templates → Import PDF template** 从不超过 25 MB 的 PDF 首页文字层估算分栏、标题对齐和字号、字体类别及强调色。不是逐像素复制；扫描件需先做 OCR。默认名称为不含扩展名的文件名，可在保存前或放大预览后重命名。应用仅保存名称与版式参数，不存入原文或照片；卡片显示虚构履历，单击将版式用于当前简历。导出支持 PDF 和 Word。
   - 填写职位标题后，可用 **Suggest a summary draft** 和 **Suggest Skills** 生成摘要与常见技能。技能会合并去重，请删除不符合实际的建议。空格或 Enter 确认标签，Shift+空格输入词间空格，点击 × 删除。支持粘贴用逗号、分号或换行分隔的列表。
   - 在 **Settings → Resume Elements → Paper size** 选择 Letter（默认）、A4、ISO B5、A5 或 Legal，在 **Paper layout** 选择页边距并保存：Normal（默认，四边 25.4 mm）、Moderate、Compact（1.3.0 之前的边距）或 Narrow。两项同时用于预览、PDF 和 Word。**4. Preview** 按导出 PDF 的实际分页显示，拖动底部横条或聚焦后按上下键调整高度，点击 **Enlarge** 在大窗口中查看和编辑。双击已有文字编辑对应字段，点击外部或按 Ctrl+Enter 应用，Esc 取消。更改会同步到草稿并重新分页；新增条目仍在前三步操作，保存版本需点击保存。**Export PDF** 导出可选取文字的 PDF，**Export Word** 导出相同纸张尺寸的可编辑 DOCX；Word 的字体和分页可能不同。
   - 导入时会尝试合并摘要和经历条目中明显的句内断行，不自动改写事实。请在 **Review extracted text** 对照原文检查。
   - 导入在本地提取简历里的地点、完整电话和 LinkedIn，不用设置中的个人资料替换。PDF 和 Word 的默认文件名包含姓名、简历标题和模板名称，文件名中的非法字符会替换为 `_`。
   - 勾选 **AI-assisted import** 后，本地结果会再交给 AI 按含义核对字段分类（需已选择模型；云端服务需开启手动 AI 授权）。邮箱、电话和链接先替换为占位符；姓名能与邮箱或 LinkedIn 对应时也会隐藏，否则会随文本发送以便识别。AI 只返回原文片段和行号，出现原文没有的内容、重复分配或遗漏整个章节时，整份结果作废并保留本地结果。提示中的未归类行数请对照原文处理。技能只保留名称，说明文字仅留在 **Review extracted text** 中，不随版本保存。技能除来自 Skills／Tech Stack 段落外，还会加入正文和工作经历中实际提到的技术名称，请删除不想展示的项目。
   - 在匹配结果的 **Not evidenced** 下点击 **Improve with learning and practice** 打开 **Learn to Improve**。AI 按职位类型挑选可学习的技能，并把长句拆成可分别搜索的子技能；工作资格、地点、通勤等要求不列入。被拆分的要求还会以红色保留原文，标注 **[没有拆分]**，默认不选。勾选后点击 **Find Learning resources** 查找学习资源，或点击 **Comprehensive training** 查找线上、线下培训；未拆分的原文仅用于后者，按总体需求查找，课程无需覆盖每一点。链接先由程序打开核实，再由 AI 评选，最多显示三条；未经评估的结果和自行搜索链接会单独注明。有结果的条目可单独收起。
   - 在 **Saved resume versions** 选择版本后可改名或删除。删除最后一个版本会移除这份已保存的简历，不删除导入来源文件。确认框会列出一同删除的关联搜索及待匹配任务；如需保留，请取消并先将搜索改为使用其他版本。
   - Ctrl++ / Ctrl+- 缩放页面，Ctrl+0 还原。底栏显示当前 AI 服务、模型和连接状态，启动、保存配置后及每两分钟检查一次。
   - 启动时工作台随机显示一句中文鼓励语。选择 **File → About** 查看应用图标、当前版本和加粗的本次启动寄语。
2. 在 **Settings** 选择或保存 AI 配置，测试连接后选择模型。支持本地 Ollama／OpenAI 兼容端点、自带密钥的 OpenAI 兼容／Anthropic API，以及具有 CLI 访问权限的 GitHub Copilot 账号。见 [AI 配置和 Copilot 登录](docs/ai-setup.md)。
   - **Settings → Profile** 可保存姓名、后缀、邮箱、电话和区号、地址、LinkedIn 和可选申请答案。点击 **Copy profile for extension**，到[扩展](extension/README.md)的 **Application answers** 粘贴、核对并保存。同时附上最新已保存简历中的当前公司、职位、学校、专业和最高学历。所填答案也会复制到系统剪贴板，不自动同步。打开 Workday 等雇主网站的 HTTPS 申请页，核对域名后点击 **Fill current page** 或 **Fill & continue**。后者仅尝试当前页面内明确的下一步，换页或暂停后需手动继续，最终由你核对并提交。
3. 在 **Match a role** 输入企业官网的单条职位 URL，点击 **Import job**。程序自动选择公开招聘 API、结构化数据或 HTML 解析；符合条件的动态页面会尝试隔离渲染。LinkedIn、Indeed 和 Glassdoor 链接，以及其他方式无法读取的职位页，会由 BestMe 内置浏览器在后台读取，不显示窗口。网站要求登录或人机验证时，程序不会绕过，会提示您点击 **Open in BestMe browser** 自行完成，之后自动导入；也可在该窗口点击 **Import this page**（可先选中正文）。网址框下方的网站按钮可提前登录；Edge 或 Chrome 中的登录状态不能共用。招聘网站的搜索结果列表不是单个职位：点击 **Open in BestMe browser**，打开想要的职位，再点击 **Import this page**。导入的职位单独显示在 **Job posting** 中，标题下方列出公司、地点（含远程）和工资范围，页面未写明时显示 NA；正文中的小节标题按常见名称识别并加粗。各结果区域、**Supported** 与 **Not evidenced** 分组，以及其中的单条要求，都可用 **Collapse** 收起。登录后的 LinkedIn 页面只导入职位正文、公司、地点、工资，以及公司简介，不含推广内容和其他职位。登录状态仅保存在本机，可用 **Clear sign-in data** 清除。请遵守各网站的使用条款。检查职位名称和正文后选 **Evaluate match**。**Edit** 创建手动副本，不修改原职位。也可粘贴描述，或在[浏览器扩展](extension/README.md)中复制职位，在匹配页按 Ctrl+V（macOS 使用 ⌘V）。扩展可手动填写已识别的申请表，授权后也可在更多 HTTPS 招聘页面自动填写。请核对答案、补充未识别项并手动提交。
   - 地址栏不随职位变化时，可在[扩展](extension/README.md)中点击 **Extract & copy current job**，再在 **Match a role** 或 **Job Monitor → Official posting check** 点击 **Paste job**。复制不是官网验证，核对后再评估或检查。
   - 手动匹配自动请求 AI 深度评估，按 **Match analysis language** 提供画像对照、硬性门槛和 ATS 诊断、五项加权匹配度、优先修改建议及待确认问题。匹配度不是通过率。补充真实经历后，单击 **Generate resume** 按 **Generated Resume language** 独立生成草稿，不改变原分数或简历。可在 **Settings → Resume Elements** 选择一个纯文本附加提示词文件，与内置提示词叠加使用；有冲突时先由您逐项选择（见 [AI 设置](docs/ai-setup.md)）。AI 会参考匹配中已支持和未证实的要求、评分理由及 **AI optimization** 勾选项，但只用来突出已有的真实经历；草稿若出现简历和回答中都没有的技术名称，会要求 AI 重写一次，仍有则不采用。草稿下方的 **Revision notes** 说明改动、原因和待确认事项，不属于简历正文。点击 **Open in Resumes**，若匹配未保存会先询问是否保存，再将草稿和已保存的联系信息填入编辑器；可先保存旧稿为新版本、放弃或取消。新草稿需另行保存。旧版纯文本草稿将按文本解析，请检查字段。证据匹配按支持和未证实分组，冲突证据单独标注。**Evidence Score** 规则 v2 也接受推断的支持，并注明依据：简历写有实际工作任务时，通用的协作和沟通要求视为支持，但 lead／manager 职位的协作要求需有带领或协调团队的原文；具体工具可支持泛化概念（如 Terraform 支持 infrastructure as code），点名的产品和资格证书不能推断；年限按相关工作的任职日期计算；美国工作授权、签证担保、公民身份、年满 18 岁和居住在美国由 **Settings → Profile** 在本机判定，不发送给 AI。已保存的旧匹配不会重新计算。勾选历史匹配记录，单击 **Delete** 并确认即可批量删除，不影响简历或职位监控。
   - 切换页面保留当前分析。单击 **Save match** 才会把分析、回答和现有草稿保存在本机历史匹配中；退出前请保存。**New match** 清空输入及结果，未保存时会先询问。超过 10 条可按保存日期筛选。
4. 在 **Job Monitor** 选择简历版本、搜索范围、频率和提醒阈值。可选择跨公司公开网页搜索加公司源，或仅搜索已启用的公司源。跨公司搜索需配置独立的 Brave Search API 密钥；没有密钥仍可使用公开公司源。见 [职位来源与搜索范围](docs/job-monitor.md)。定时任务在应用或托盘运行期间执行，完全退出后暂停，下次启动时补跑。
   - **Official posting check** 先读取网址（与 Match a role 相同，必要时用内置浏览器）。公司自己的网站或招聘系统上有该职位，且未标明关闭或过期，即为 **Verified**。LinkedIn 等第三方网址则到公司的招聘平台（Greenhouse、Lever，以及使用 Eightfold 的公司招聘网站，如 NVIDIA）查找，正文相符且仍开放才算 **Verified**；配置 Brave 密钥后还会搜索公司官网。核实后自动填入官网上的公司、职位、地点和职位编号。其余为 **Unverified**，已关闭的显示 **Closed or expired**。判断公司网站依据域名与公司名是否相符，请核对网址。查不到不代表虚假，Verified 也不证明公司正在积极招聘。**Job ID** 是公司内部的职位编号，可不填。定期搜索支持多组关键词；后台提醒仍使用独立的证据评分。
5. 在 **Market insights** 查看定期快照和职位证据时间线。职位归档包含低分和待评分数据。报表只描述实际采集的样本；没有足够样本时不会给出趋势结论。疑似 ghost 信号用于提醒核实，不判断雇主的真实意图。

### 数据与 AI

- 简历版本、搜索条件、职位观察记录、模型／评分规则和报告存于 Electron 用户数据目录下的 `bestme.sqlite`；密钥由操作系统加密。
- 云端 AI 手动匹配和后台匹配分别授权。匹配不发送独立姓名和联系方式字段；请勿把不必要的敏感信息写入经历或摘要等自由文本。Brave 接收的是搜索条件／技能（以及主动输入的培训城市），不会收到简历全文。
- Web 搜索结果不归档。可归档记录来自独立读取的公开职位原站或受支持的 ATS。需要登录、反爬或无法可靠提取的职位，可改为粘贴描述。
- GitHub Copilot 使用应用附带的 CLI 在 Windows 上打开浏览器授权，在 macOS 上使用设备码，不需要单独安装 CLI，也不需要向 BestMe 粘贴令牌。网页聊天订阅不等同于第三方 API 密钥。

## 开发与打包

使用 Node.js 24 和 npm。UI 在 Electron 中运行，不支持仅打开 Vite 网页。

```sh
npm ci
npm run dev
npm run build
npm run smoke
```

`npm run build` 运行类型检查和测试，再打包主进程、preload 和界面。`npm run smoke` 启动实际 Electron、使用独立临时数据目录及本地假模型，验证匹配、PDF 导入导出和重启持久化。可用 `BESTME_EXECUTABLE` 指向编译后的 BestMe 可执行文件再运行测试。

- Windows 新版本交付：确认当前分支已同步，检查并仅暂存本次改动，然后执行 `npm run release:win -- "变更说明" "其他变更"`。自动递增补丁号（例如 1.2.0 → 1.2.1），将同一 UTC 时间写入应用与 `docs/releases/`（About 以本地时间显示），打包、验证后提交并推送一次。如需指定版本或标签，加上 `--set-version=1.4.0 --tag=tag_v1.4.0`，标签会随提交一起推送。失败时检查已有版本和 Git 状态，接续未完成步骤，不要重复升版。
  - 本机打包前会关闭本仓库 `release` 下正在运行的 BestMe 发行版，包括托盘进程。请提前保存草稿。打包后自动创建或更新桌面 `BestMe.lnk` 快捷方式，指向快速启动版。CI 不操作进程和桌面。
- Windows x64：只重建当前版本用 `npm run package:win`，固定输出到 `release/CurrentVersion/`，不再按版本创建目录。`BestMe.exe` 是便携版；`win-unpacked/BestMe.exe` 可快速启动，须保留整个目录。运行 `node scripts/windows-portable-smoke.mjs` 可验证独立启动。普通构建和 CI 不升版、不推送。
- Windows NSIS 安装包：明确需要安装包时执行 `npm run package:win:installer`。
- Intel Mac：在 x64 Mac 上执行 `npm run package:mac:x64`，生成对应 DMG。
- Apple Silicon Mac：在 arm64 Mac 上执行 `npm run package:mac:arm64`，生成对应 DMG。

产物输出到 `release/`。仓库配置了 Windows 免安装版和两个 macOS 架构的原生打包与运行验证。开发产物用于测试；公开分发前需配置签名证书，macOS 另需 Apple 公证凭据。

`src/core` 包含不依赖 Electron 的数据契约、匹配和报告规则。`src/main` 持有 SQLite、密钥、网络、定时任务及文件操作，`src/preload` 只公开受限的 IPC 接口，便于未来在移动端重新实现平台适配。
