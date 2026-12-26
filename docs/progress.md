# BestMe 项目进展

## 2026-12-25 · [1.2.1](releases/v1.2.1.md) · 手动深度评估与职位导入

- 手动导入默认使用 URL。支持公开招聘 API、JSON-LD、职位 HTML 和受限的 Chromium 动态渲染；可打开原文、编辑为独立副本或切换到手动粘贴。已验证四家默认企业的公开 ATS 导入、模拟动态页面和桌面编辑匹配流程。尚未验证所有第三方动态站点。见[导入范围](job-monitor.md)。
- 已实现：对照目标岗位画像与简历画像，独立报告硬性门槛、ATS 文本诊断，按六级证据分析核心能力。按界面语言生成建议与确认问题，再按需单独生成英文简历草稿。手动保存的历史匹配包含回答及当前草稿。见[提示词](../src/main/ai/resume-match.txt)与[使用说明](ai-setup.md)。
- 应用计算五项加权匹配度：相关年限 10%、技术栈与专业技能 30%、履职与成果 40%、英文表达 10%、招聘者印象与画像一致性 10%。不改变归档证据分和后台提醒。
- 已验证：类型检查、自动化测试、长简历和长职位正文传递、手动请求 503 重试与草稿保留、Windows Electron 本地模拟模型端到端报告显示。
- 后续待办：用真实模型和虚构履历验证多岗位画像、评分稳定性、长文本与草稿事实一致性，检查超时体验。后续阶段再实现版本对比与申请管理。

## 1.2.0 · AI 连接与 Job Monitor

[1.2.0 版本说明](releases/v1.2.0.md)

- AI 设置支持按服务保存配置、切换模型和独立密钥。Copilot 使用随应用附带的 CLI 进行设备授权；[连接指南](ai-setup.md)包含手动登录方法。
- Copilot SDK 与 CLI 按兼容版本锁定。桌面运行测试增加了无账号的 CLI 协议握手和设备登录参数检查。
- Job Monitor 可按搜索选择跨公司公开网页加已启用公司源，或仅搜索已监测公司。Brave Search 扩展职位和学习资源发现，设置可检查已保存的密钥；LinkedIn 和 Indeed 提供浏览器搜索入口及手动粘贴流程。见[职位来源与搜索范围](job-monitor.md)。
- 默认监测 Stripe、Airbnb、Hermeus 和 Glossier；四个公开 ATS 源均已实测读取职位描述和导入单条职位。Google、Chase、Walmart 和 Boeing 保留为官方网站快捷入口。
- 确定 [Deep Green](../resources/icon.png) 为正式应用图标。侧栏使用单独的[界面变体](../resources/BestMe-interface.png)，原图标和 [Renew](../resources/BestMe-renew-variants.png)、[Gold Green](../resources/BestMe-gold-green-variants.png) 候选均保留。
- Windows x64 单文件免安装预览已生成于 `release/dev-1.0.0/`，验证独立启动、退出、Copilot CLI 握手和桌面主要流程。本机构建时 EXE 资源写入失败，预览包跳过了该步骤并采用不压缩打包，正式发布配置未改动。

## 2026-12-12 · 1.0

- 桌面首版功能已实现：简历创建、导入和模板导出；可解释的 AI 职位匹配；北美定时搜职、归档和提醒；趋势报告及疑似 ghost 职位提示。
- Windows x64 默认交付单文件免安装 `.exe`，已实测可独立启动和退出，并验证匹配、PDF 导入导出及重启后数据保留。NSIS 安装包另行构建。
- 聊天快捷指令已写入项目规则：`pc` 编译 Windows 免安装版；`push` 提交并推送项目改动。
- [1.0 版本说明](releases/v1.0.md)记录功能、构建方式和已知限制。

## 待完成

- 在 Intel Mac 和 Apple Silicon 环境分别生成 DMG，并验证安装和启动。原生构建配置已就绪。
- 公开分发前配置 Windows 签名及 macOS 签名、公证。
