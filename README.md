# BestMe

BestMe 是一个本机优先的桌面简历和求职工作台。首版覆盖美国和加拿大；应用界面使用英文，简历模板支持英文和中文内容。

[1.0 版本说明](docs/releases/v1.0.md) · [项目进展](docs/progress.md)

## 开始使用

1. 在 **Resumes** 按步骤建立简历，或导入有文字层的 PDF／DOCX。核对导入后的字段，再保存版本或导出 PDF。扫描版请粘贴可用文本。
2. 在 **Settings** 选择 AI，测试连接并填写模型 ID。支持本地 Ollama／OpenAI 兼容端点、自带密钥的 OpenAI 兼容／Anthropic API，以及已有的 GitHub Copilot 订阅。
3. 在 **Match a role** 导入公开职位 URL，或粘贴职位描述。匹配详情列出必备项与加分项、原文依据和改进建议。学习资源可按技能搜索，也可填城市查找可核验的线下培训。
4. 在 **Job watch** 选择简历版本、搜索范围、频率和提醒阈值。默认提供可编辑的 Greenhouse 和 Lever 公司源；配置 Brave Search API 密钥可以扩大搜索范围。定时任务在应用或托盘运行期间执行，完全退出后暂停，下次启动时补跑。
5. 在 **Market insights** 查看定期快照和职位证据时间线。职位归档包含低分和待评分数据。报表只描述实际采集的样本；没有足够样本时不会给出趋势结论。疑似 ghost 信号用于提醒核实，不判断雇主的真实意图。

### 数据与 AI

- 简历版本、搜索条件、职位观察记录、模型／评分规则和报告存于 Electron 用户数据目录下的 `bestme.sqlite`；密钥由操作系统加密。
- 云端 AI 手动匹配和后台匹配分别授权。匹配不发送独立姓名和联系方式字段；请勿把不必要的敏感信息写入经历或摘要等自由文本。Brave 接收的是搜索条件／技能（以及主动输入的培训城市），不会收到简历全文。
- Web 搜索结果不归档。可归档记录来自独立读取的公开职位原站或受支持的 ATS。需要登录、反爬或无法可靠提取的职位，可改为粘贴描述。
- GitHub Copilot 使用本机 CLI 登录。可运行 `npx --no @github/copilot` 使用项目已安装的 CLI；安装版也可从应用资源目录中的 `app.asar.unpacked/node_modules/@github/copilot-<platform>-<arch>/` 启动对应的二进制，按 CLI 指示登录。网页聊天订阅不等同于第三方 API 密钥。

## 开发与打包

使用 Node.js 24 和 npm。UI 在 Electron 中运行，不支持仅打开 Vite 网页。

```sh
npm ci
npm run dev
npm run build
npm run smoke
```

`npm run build` 运行类型检查和测试，再打包主进程、preload 和界面。`npm run smoke` 启动实际 Electron、使用独立临时数据目录及本地假模型，验证匹配、PDF 导入导出和重启持久化。可用 `BESTME_EXECUTABLE` 指向编译后的 BestMe 可执行文件再运行测试。

- Windows x64：默认在 Windows 上执行 `npm run package:win`，生成 `BestMe-<版本>-Windows-x64-portable.exe`。双击即可运行，不需要安装。简历和设置仍保存在当前用户的数据目录。可运行 `node scripts/windows-portable-smoke.mjs` 验证该文件能独立启动。
- Windows NSIS 安装包：明确需要安装包时执行 `npm run package:win:installer`。
- Intel Mac：在 x64 Mac 上执行 `npm run package:mac:x64`，生成对应 DMG。
- Apple Silicon Mac：在 arm64 Mac 上执行 `npm run package:mac:arm64`，生成对应 DMG。

产物输出到 `release/`。仓库配置了 Windows 免安装版和两个 macOS 架构的原生打包与运行验证。开发产物用于测试；公开分发前需配置签名证书，macOS 另需 Apple 公证凭据。

`src/core` 包含不依赖 Electron 的数据契约、匹配和报告规则。`src/main` 持有 SQLite、密钥、网络、定时任务及文件操作，`src/preload` 只公开受限的 IPC 接口，便于未来在移动端重新实现平台适配。
