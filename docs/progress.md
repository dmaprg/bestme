# BestMe 项目进展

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
