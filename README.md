# BestMe

BestMe 是一个本机优先的桌面简历和求职工作台。首版覆盖美国和加拿大；应用界面使用英文，简历支持英文、中文、日语、阿拉伯语、法语和德语。

[1.2.0 版本说明](docs/releases/v1.2.0.md) · [项目进展](docs/progress.md)

## 开始使用

1. 在 **Resumes** 按步骤建立简历，或导入有文字层的 PDF／DOCX。第一步即可点 **Choose template** 打开右侧模板栏，从 12 套版式中选择并拖宽预览；核对字段后保存版本或导出 PDF。要使用自己的版式，在右栏点 **Add template**，输入名称，再选 PDF／DOCX。BestMe 在本机提取可识别的样式，搭配示例文字，不保留源文件或原文，也不会原样复制布局。点击模板旁的 `×` 可从右栏移除；已保存的简历版本不受影响。
2. 在 **Settings** 选择 AI 配置。可一键下载运行 Ollama 推荐模型，也支持自定义本地端点、自带密钥的 OpenAI 兼容／Anthropic API，以及具有 CLI 访问权限的 GitHub Copilot 账号。见 [AI 配置和 Copilot 登录](docs/ai-setup.md)。
3. 在 **Match a role** 导入公开职位 URL，或粘贴职位描述。匹配详情列出必备项与加分项、原文依据和改进建议。学习资源可按技能搜索，也可填城市查找可核验的线下培训。
4. 在 **Job Monitor** 选择简历版本、搜索范围、频率和提醒阈值。可选择跨公司公开网页搜索加公司源，或仅搜索已启用的公司源。跨公司搜索需配置独立的 Brave Search API 密钥；没有密钥仍可使用公开公司源。见 [职位来源与搜索范围](docs/job-monitor.md)。定时任务在应用或托盘运行期间执行，完全退出后暂停，下次启动时补跑。

**View** 菜单可显示或隐藏左右面板和状态栏，界面按钮会同步更新。**File → About** 显示图标、版本和随机一句中文鼓励语。
5. 在 **Market insights** 查看定期快照和职位证据时间线。职位归档包含低分和待评分数据。报表只描述实际采集的样本；没有足够样本时不会给出趋势结论。疑似 ghost 信号用于提醒核实，不判断雇主的真实意图。

### 数据与 AI

- 简历版本、搜索条件、职位观察记录、模型／评分规则和报告存于 Electron 用户数据目录下的 `bestme.sqlite`；密钥由操作系统加密。
- 云端 AI 手动匹配和后台匹配分别授权。匹配不发送独立姓名和联系方式字段；请勿把不必要的敏感信息写入经历或摘要等自由文本。Brave 接收的是搜索条件／技能（以及主动输入的培训城市），不会收到简历全文。
- Web 搜索结果不归档。可归档记录来自独立读取的公开职位原站或受支持的 ATS。需要登录、反爬或无法可靠提取的职位，可改为粘贴描述。
- GitHub Copilot 使用应用附带的 CLI，可直接复用当前用户通过 `copilot login` 完成的登录，也可在 BestMe 中单独进行设备授权。不需要向 BestMe 粘贴令牌。网页聊天订阅不等同于第三方 API 密钥。

## 开发与打包

使用 Node.js 24 和 npm。UI 在 Electron 中运行，不支持仅打开 Vite 网页。

```sh
npm ci
npm run dev
npm run build
npm run smoke
```

`npm run build` 运行类型检查和测试，再打包主进程、preload 和界面。`npm run smoke` 启动实际 Electron、使用独立临时数据目录及本地假模型，验证匹配、PDF 导入导出和重启持久化。可用 `BESTME_EXECUTABLE` 指向编译后的 BestMe 可执行文件再运行测试。

- Windows x64：执行 `npm run package:win`。编译前关闭本项目 `release` 中运行的旧版；成功后替换固定目录 `release/pc-vLatest` 的内容，并让 `release/BestMe-Latest.lnk` 指向该目录中的 `win-unpacked/BestMe.exe`。本机快捷启动需保留完整的 `win-unpacked` 文件夹；复制或分享时只需 `BestMe-<版本>-Windows-x64-portable.exe`。两种方式均无需安装，使用同一份用户数据。用 `node scripts/windows-portable-smoke.mjs` 验证单文件独立启动，或用 `.\scripts\windows-launch-timing.ps1 .\release\BestMe-Latest.lnk` 测量快捷方式启动时间。
- Windows NSIS 安装包：明确需要安装包时执行 `npm run package:win:installer`。
- Intel Mac：在 x64 Mac 上执行 `npm run package:mac:x64`，生成对应 DMG。
- Apple Silicon Mac：在 arm64 Mac 上执行 `npm run package:mac:arm64`，生成对应 DMG。

产物输出到 `release/`。仓库配置了 Windows 免安装版和两个 macOS 架构的原生打包与运行验证。开发产物用于测试；公开分发前需配置签名证书，macOS 另需 Apple 公证凭据。

`src/core` 包含不依赖 Electron 的数据契约、匹配和报告规则。`src/main` 持有 SQLite、密钥、网络、定时任务及文件操作，`src/preload` 只公开受限的 IPC 接口，便于未来在移动端重新实现平台适配。
