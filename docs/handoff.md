# BestMe 项目交接与换机指南

快照日期：2026-12-15。先读本文件，再按需要进入对应模块。它记录当前桌面项目的接续状态，不依赖旧电脑上的聊天记录或工作区设置。

## 1. 从哪里继续

- 仓库：[dmaprg/bestme](https://github.com/dmaprg/bestme)。日常开发在 `dev`，上游为 `origin/dev`；不要为接续工作改动 `main`、`dev_copilot` 或移动旧标签。
- 本次交接的代码基线是 [`ec1c04d`](https://github.com/dmaprg/bestme/commit/ec1c04d4eeb23f11e9027eabce2ec022ec253974)。写交接前已直接核对远端：本地 `dev` 与 `origin/dev` 相同，工作区干净。后续交接文件提交应在该基线之后。
- 已有 [`v1.0`](https://github.com/dmaprg/bestme/tree/v1.0) 和 [`v1.2.0`](https://github.com/dmaprg/bestme/tree/v1.2.0) 两个远端标签。[1.0](releases/v1.0.md) 和 [1.2.0](releases/v1.2.0.md) 的说明描述各自标签；`dev` 的 `package.json` 仍为 `1.2.0`，但包含标签之后的改进。仅凭窗口版本号不能判断是否运行了最新构建。
- 当前没有已指定的下一项产品改动。新 Agent 应先确认新电脑能运行旧数据与当前构建，再从下方待办继续。仓库里的 `.copilot-project-tasks` 记录早期 `resume-match-generate` Webapp 规划，不是当前 BestMe 桌面实施清单。

## 2. 产品规划与当前完成状态

BestMe 是本机优先的桌面简历和求职工作台。目标流程是：创建或导入简历 → 与具体职位对比 → 解释差距并给出学习方向 → 定期搜职及提醒 → 从历史观察得出市场趋势与可核查的疑似 ghost 线索。首版覆盖美国和加拿大；界面是英文。桌面目标是 Windows x64、macOS Intel 和 Apple Silicon。手机 App 留待以后，当前只维持核心规则与桌面适配层分离。

### 已实现

- **Resume Studio**：分步骤编辑，支持文字版 PDF、DOCX 和粘贴导入；保留导入文本供核对，保存独立版本，导出可选中文本的 PDF。简历语言为英、中、日、阿、法、德，阿拉伯语版式从右向左。摘要草稿和技能建议由用户明确触发，依据标题和语言生成，审核后再应用，不自动把建议当成用户已有技能。
- **模板**：右栏默认 12 套原创设计、7 种布局，首步可用，可拖宽、滚动、切换半页／整页预览。右栏 `Add template` 从本地 PDF 或 DOCX 推断版式、颜色和字体风格；用户命名后自动加入。它不是原文件的精确复制，也不是扫描件 OCR；不保留源文或源文件。内置与导入模板均可从栏中删除，旧版本仍保留原版式或自定义样式快照。旧十套样式和样本保留供历史版本使用。新样例见 [模板目录](../resources/templates/README.md)；未复制或分发 Resume.io 原文件。
- **AI 连接**：以 ImageKey 的使用方式为参考，但运行无需 ImageKey。支持有名称的 Ollama／兼容本地连接、OpenAI 兼容 API、Anthropic API 和 GitHub Copilot CLI；底部状态栏显示当前连接名、状态并切换模型。手动云端生成与后台云端匹配分别授权，未配置不会自动切到云端。Ollama 管理器可一键下载运行 `qwen3-vl:4b-instruct`、`qwen3-vl:2b-instruct`、`gemma3:4b`、`qwen3-vl:4b`。Copilot 支持复用该操作系统用户的 CLI 登录或 BestMe 独立设备登录；网页／VS Code 登录或 `gh auth login` 不等同于 Copilot CLI 登录。详见 [AI 与 Brave 配置](ai-setup.md)。
- **职位匹配及学习建议**：允许输入公开职位 URL 或粘贴描述。AI 抽取必备项／加分项并引用职位与简历证据；评分规则在本地计算，区分未找到证据与证据冲突。手动和定时匹配共用规则；按职位内容、简历版本、模型及规则版本缓存。建议包括突出已有证据、补充真实经历和学习资源；有 Brave 密钥可扩展搜索及校验部分视频或本地培训，结果不保证课程质量或一定有可用的线下班次。
- **Job Monitor**：保存关键词或语义搜索、市场／地点、频率、简历版本与通知阈值。默认范围为任意公司：已启用公司 ATS 加 Brave 发现的公开招聘页；无 Brave 密钥即回落为公司源。也可明确选“仅监测公司”。可用默认 ATS 为 Stripe、Airbnb、Hermeus、Glossier；Google、Chase、Walmart、Boeing 是官网入口，不是四条自动抓取源。LinkedIn、Indeed 目前只通过浏览器搜索入口和手动粘贴使用，没有自动抓取或合作 API。Brave 提供候选链接，归档字段由原站或受支持 ATS 独立获取；遇到登录、限制或无法可靠提取时跳过。详见 [Job Monitor 指南](job-monitor.md)。
- **后台与报告**：应用或托盘运行时定期搜索和去重，符合搜索条件且能读取详情的岗位可归档，不因低分或暂未评分而丢弃；达阈值才提醒，避免重复通知。完全退出即暂停，下次启动继续检查。市场报告用本地抓到的样本，默认比较 30 天窗口、每周自动生成，并展示职位数量、公开薪资与技能趋势。样本量和数据来源影响可比较性。Ghost 功能展示重复发布、官网／ATS 证据、观察历史等线索；不是对雇主或职位真伪的判定。
- **桌面交互与 Windows 交付**：右上方控制左右面板，View 菜单同步，隐藏状态跨重启；File → About 有版本、图标与中文鼓励语。正式图标为 `resources/icon.png`（Deep Green），侧栏用 `resources/BestMe-interface.png`；历史候选保留。Windows x64 快捷方式和独立单文件已实际验证可启动。非首屏页面与部分 AI、网页处理依赖按需加载；本机应使用快捷方式避免每次解包。

### 尚未完成或不能当作已验收

1. **优先：macOS 双架构原生验收。** [Desktop builds](../.github/workflows/desktop.yml) 已配置 Windows、Intel Mac 和 Apple Silicon 的 GitHub Actions 矩阵，可以在 `dev` 手动触发或走 PR。尚未确认两种 Mac 的有效发布产物及真机安装／启动。分别构建 `.dmg`，挂载并复制 `.app`，用 `BESTME_EXECUTABLE` 跑 `npm run smoke`；检查打包后的 Copilot CLI 架构与握手、简历导出、托盘／菜单、Ollama 连接。记录每个平台的构建和运行证据；不要把“配置已写好”记成“验收通过”。
2. **换机后的真实连接与后台回归。** 按第 3 节恢复本地数据，选择一个可用文本模型，实际跑一次摘要／匹配。按使用者需要检查现有或独立 Copilot 登录、Brave 密钥、Ollama，以及一次 `Run now` 的实际归档和高分通知。用真实数据检查低分和待评分岗位仍可查看、重启后状态仍在；不要用真实简历运行云端测试，除非使用者选择授权。自动化使用隔离数据、假模型等验证主流程，不能代替所有账号／网络环境的实测。
3. **公开分发前：签名与公证。** 当前 Windows 免安装版是本机验证的构建。需要正式对外分发时，配置 Windows 代码签名、macOS Developer ID 签名及公证，并在干净机器重测启动。正式发布才另做版本更新、说明与新标签；本次交接不制作 NSIS 安装包。
4. **后续产品工作，按用户优先级决定。** 逐步扩大有权限且稳定的职位源；如要自动集成 LinkedIn／Indeed，先确认有授权 API 和可接受覆盖范围，不把手动入口误当现成集成。随真实数据累积验证薪资／技能报告与 ghost 线索的误判率和来源偏差。OCR、任意文档的精确模板复刻、后台在应用退出后常驻，以及手机 App，均不是当前已实现功能；手机端目前不做。

## 3. 换电脑：代码与个人数据要分开迁移

### 旧电脑上保留

1. **代码和历史**从 GitHub 获取。`node_modules/`、`out/`、`release/`、`.env` 不在 Git 中。不要复制旧电脑的 `BestMe-Latest.lnk`，它指向旧机绝对路径；可单独带走免安装 EXE，或者到新机重新构建。
2. **个人数据**不在 GitHub。使用 **File → Quit**（Windows）或托盘 **Quit BestMe**／macOS 应用菜单彻底退出，不要只关闭窗口。再用私下的备份方式复制 Electron 数据目录内的 `bestme.sqlite`；若退出后仍有 `bestme.sqlite-wal` 或 `bestme.sqlite-shm`，与主文件一起备份同一次快照，不混用两次备份。Windows 默认 `%APPDATA%\BestMe`，macOS 通常为 `~/Library/Application Support/BestMe`；如果使用 `--user-data-dir`，以自定义目录为准。
3. SQLite 包含简历版本、模板、监测搜索、职位档案、评分、报告和应用设置，可能含个人信息。导出的 PDF／原始 Word 在文件系统里，需要另备份。`local-ai/` 是 BestMe 管理的 Ollama 数据，会占用多 GB；新机可重新下载，已有的独立 Ollama 安装按自身方式迁移。不要把 SQLite、原始简历、密钥或 Copilot 登录目录提交到仓库。
4. 不依赖跨机复制凭据：BestMe 的 API／Brave 密钥由 Electron `safeStorage` 使用当前系统凭据保护，换电脑后重新输入；Copilot CLI／BestMe 独立登录也按新电脑的账号重新授权。

### 新电脑上恢复

1. 安装 Git、Node.js 24 和 npm，配置有该仓库权限的 GitHub 登录／SSH。把项目放在自己的开发目录，不必复用旧绝对路径。

   ```sh
   git clone --branch dev git@github.com:dmaprg/bestme.git
   cd bestme
   npm ci
   npm run build
   ```

2. Windows 使用 `npm run package:win`，双击 `release/BestMe-Latest.lnk`。macOS 可先 `npm run dev` 做开发调试；打包执行 `npm run package:mac:x64` 或 `npm run package:mac:arm64`，在目标架构上验证。`npm run dev` 要在 Electron 中打开，不能代替为仅运行浏览器中的 Vite。
3. 先启动一次以创建数据目录，然后完全退出。在新机保留已存在的数据备份，再把旧 SQLite 快照恢复到同名应用目录。重启后检查 **Saved resume versions**、模板栏、Job Monitor 和归档是否齐全，并在 Settings 重新填密钥或登录、选择模型。备份确认可用前不要清空旧机。

## 4. 开发入口、构建约定与验证

- [核心规则](../src/core)：`resume.ts` 和 `resume-designs.ts` 管简历结构、模板和渲染；`matching/` 管证据、权重与版本；`insights/` 管报告与 ghost 线索。不要把 Electron、桌面路径或凭据依赖放入核心规则。
- [桌面主进程](../src/main)：`index.ts` 初始化窗口、菜单与 IPC；`database.ts` 持有 SQLite；`preferences.ts` 管配置和密钥；`workflows.ts` 管后台任务；`ai/`、`jobs/`、`resume/` 分别管模型、职位及文档操作；自定义模板提取和列表存储在 `resume/template-import.ts` 与 `resume/template-catalog.ts`。
- [IPC 契约](../src/shared/api.ts)、[preload](../src/preload/index.ts)、[React 界面](../src/renderer/src)：界面通过受限的 `window.bestme` 调用主进程。新增功能保持参数校验与隔离，不给渲染器开放任意文件、网络或进程能力。
- `npm run typecheck`、`npm test`、`npm run build` 是基础检查。交接当天用 Windows、Node `24.11.0` 重跑，类型检查通过，113 项测试通过、4 项按默认配置跳过（公开职位源实测可设置 `BESTME_LIVE_CHECKS=1`）。`npm run smoke` 启动实际 Electron，用临时数据目录和本地测试模型验证主流程；可设置 `BESTME_EXECUTABLE` 来测试真实打包程序。GitHub Actions 使用 `npm ci` 后分别构建和验证三个平台。
- **Windows 只默认交付单文件免安装 EXE。** [项目规则](../.cursor/rules/bestme-chat-shortcuts.mdc)：消息精确为 `pc` 则编译，精确为 `push` 则提交并推送；每次软件实现或修复完也自动编译。`npm run package:win` 编译前关闭本仓库 `release` 中的旧版，成功后覆盖唯一的 `release/pc-vLatest` 构建目录，快捷方式始终指向其 `win-unpacked/BestMe.exe`。本机快捷启动需保留完整 `win-unpacked`；复制或分享用 `release/pc-vLatest/BestMe-<版本>-Windows-x64-portable.exe`。不额外制作安装包，除非明确要求。
- Windows 应验证实际快捷方式启动，并执行 `node scripts/windows-portable-smoke.mjs`；需要测量可运行 `.\scripts\windows-launch-timing.ps1 .\release\BestMe-Latest.lnk`。再将 `BESTME_EXECUTABLE` 指到 `release/pc-vLatest/win-unpacked/BestMe.exe` 运行 `npm run smoke`。上一轮 Windows 验收通过了快捷方式、单文件独立启动、实际 PDF／DOCX 模板导入和删除、重启持久化、多页 PDF 导出等。
- 补充资料：[README](../README.md) · [项目进展](progress.md) · [AI 与 Brave](ai-setup.md) · [Job Monitor](job-monitor.md) · [模板样本和生成方式](../resources/templates/README.md)。
