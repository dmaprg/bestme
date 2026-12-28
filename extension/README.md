# BestMe · Chrome / Edge (Manifest V3)

**安装**：在 `chrome://extensions` 或 `edge://extensions` 开启开发者模式，选择“加载已解压的扩展程序”，选择本 `extension` 文件夹。无需构建。安装或更新后刷新已打开的职位页面。弹窗和设置页均可切换中英文。

**复制职位**：打开具体职位，点击扩展的「提取并复制当前职位」。可识别部分 HTTPS 页面中的独立详情、弹窗及与页面内容相符的职位元数据，不要求网址随职位变化。跨域嵌入页可能需要点击链接单独打开再提取。无法确定时可用下列选文导出方式。到 BestMe「职位匹配」或「职位监控 → 官网职位核验」点击「粘贴职位」，匹配页也支持 Ctrl+V。核对标题、正文和雇主后再分析或验证。复制会覆盖剪贴板，应用不会轮询。

**导入个人资料**：在 BestMe 的「设置 → 个人资料」填写并保存，点击「复制个人资料到扩展」。在扩展的「申请表答案」顶部粘贴一次，核对联系方式、地址、姓名后缀与可选答案并保存。复制包含已填的身份等敏感答案，不含简历、照片或 AI 设置。剪贴板历史中可能保留这些信息。修改后需重新复制。

**填写当前页**：在 Workday 或其他雇主的 HTTPS 招聘申请页打开扩展，核对域名，点击「填写当前页」。不必勾选自动模式。每次只处理当前页面的可识别空白字段，网站填入后即可读取。多步申请请逐页重复。可识别常见 Workday 字段、原生选择框、单选项和部分关联列表框；无法匹配的自定义控件、嵌入式表单、附件和声明需要手动完成。核对后自行点击下一步或提交。

**填写并继续**：在申请页主动启动，可识别部分 Yes/No 按钮并点击明确的下一步。仅限同一网址，最多前进八次或运行 90 秒，可在页面停止。遇到需要人工处理的步骤或网址变化时，请核对、补填并按需重新启动。不会代为最终提交。

**选文导出**：在下方列出的职位页选中表单外的职位描述（20–60,000 字符），打开扩展，核对或补充标题后点击「复制职位到剪贴板」。导出网址移除查询参数和片段；如职位编号在参数中，网址可能无法重新定位到原职位。

**自动填写（仅 Greenhouse 和 Lever）**：在“申请表答案”逐项填写，勾选同意后保存一次即可。默认关闭。性别、退伍军人身份等均无默认值，不从姓名或简历推断。可选答案通过下拉框选择，留空跳过。动态出现的字段也会检查。无法识别的控件、附件、声明、验证和最终提交均由用户操作。请逐项核对。

**隐私**：答案只保存在此浏览器的扩展本地存储，不同步，不额外加密。开启后所有受支持的雇主页面（含已打开页面）均可在提交前读取已填内容。取消勾选并保存可停用，或选择“删除答案”；均不会撤回已填入网站的内容。桌面应用和浏览器答案相互独立。

**1.3.1 更新**：重新加载扩展、确认写入剪贴板权限后刷新职位页。若自动复制失败，请在弹窗选中的 BestMe 数据上按 Ctrl+C，再回到软件粘贴职位。不会读取系统剪贴板。NVIDIA 职位链接保留纯数字 `pid` 用于定位职位，其他查询参数和片段移除。

## English

**1.3.1**: Reload BestMe, allow clipboard writing and refresh existing job tabs. If automatic copy is unavailable, press Ctrl+C or ⌘C on the selected BestMe data in the popup. The extension does not request clipboard read access. NVIDIA job links retain only the numeric posting ID.

1. In `chrome://extensions` or `edge://extensions`, enable Developer mode → Load unpacked → choose this `extension` directory. No build required. Reload existing job tabs after installing or updating. Switch language in either the popup or options.
2. On a supported public listing, select visible job text **outside the form** (20–60,000 characters). Open the extension, check the title and text, and click **Copy job to clipboard**. In BestMe → **Match a role**, paste with Ctrl+V (⌘V on macOS). Check the imported job before evaluating. Copying replaces your clipboard and may leave a copy in OS clipboard history. BestMe does not poll the clipboard.
   Alternatively, click **Extract & copy current job** on an HTTPS posting, then **Paste job** in Match a role or Job Monitor. Open embedded ATS frames separately if prompted. This does not verify the posting.
3. In BestMe **Settings → Profile**, save your details, then click **Copy profile for extension**. Paste in **Application answers**, review the imported fields and save. Contact, address and optional answers are copied, including sensitive selections. Repeat to update. Clipboard history may retain this information. Blank means skip.
4. For Workday and other HTTPS employer application pages, verify the origin shown in the popup, then click **Fill current page** on each step. No automatic mode required. The extension recognizes common Workday controls, visible standard inputs, native selects, radio groups and some explicitly linked listboxes. Review all fields yourself. Embedded frames, unsupported widgets, attachments, attestations, verification, navigation and final submission remain manual.
5. **Fill & continue** can also choose recognized Yes/No buttons and advance unambiguous same-URL steps. Stop on the page or restart after navigation. Limited to eight advances or 90 seconds. Review and submit manually.
6. Optional automatic filling on Greenhouse and Lever only is **off by default**. Check the consent box and save to enable it on matching open tabs and subsequent applications, including dynamically added standard controls.

**1.3.2**：Lever 职位正文提取会排除申请按钮和独立的申请链接，保留正文中的普通链接文字。
**1.3.2**: Lever extraction skips application controls and standalone Apply links while retaining ordinary link text in the description.

Answers are stored in this browser profile's `chrome.storage.local`, not synced or encrypted by BestMe. Each supported employer page can read filled values immediately, even without submission. Uncheck and save to disable, or delete answers to clear and disable. Neither removes values already given to a page. Desktop data is separate.

## Scope · 支持范围

**Selection + optional autofill · 选文及可选自动填写**

- `https://job-boards.greenhouse.io/{board}/jobs/{number}` (also `job-boards.eu.greenhouse.io`, `boards.greenhouse.io`)
- `https://jobs.lever.co/{board}/{uuid}` and `/apply` (also `jobs.eu.lever.co`)

**Selection without automatic filling · 选文导出，不在后台填写**

- Indeed (`indeed.com`, including `www` and two-letter subdomains): `/viewjob?jk=…`, `/m/viewjob?jk=…`, `/jobs?vjk=…`
- LinkedIn (`linkedin.com`, including `www` and two-letter subdomains): `/jobs/view/{id or slug-id}`, `/jobs/search/` and `/jobs/collections/{name}/` with `currentJobId`
- Glassdoor (`glassdoor.com`, `.ca`, `.co.uk`, with or without `www`): `/job-listing/….htm`, `/Job/….htm?jl=…`, `/partner/jobListing.htm?jobListingId=…`

Opening the popup grants temporary `activeTab` access. `scripting` reads selected text on the listed job pages or fills a recognized application on an HTTPS site only when you request it. Top-level pages only. Static content scripts are limited to Greenhouse and Lever. The `storage` permission keeps settings local.

**Clipboard format · 剪贴板格式** — `BestMe-Job: ` followed by JSON, `{ "title": "Engineer", "description": "Selected job text here.", "url": "https://job-boards.greenhouse.io/example/jobs/123" }`. Trimmed title 1–250, trimmed description 20–60,000 (UTF-16 code units). URL retains only HTTPS origin and pathname, excluding credentials, query and fragment. Links relying on query parameters for a job ID may not reopen the exact listing. No answers, company or location fields are exported.

## Local checks · 本地测试

With the repository's Playwright and Chromium installed, run `node .\extension\check.mjs` from the repository root. For installed Edge on Windows:

```powershell
$env:BROWSER_CHANNEL = 'msedge'
node .\extension\check.mjs
```

Synthetic fixtures intercept browser requests and stub extension and clipboard APIs. These checks exercise the options, application scripts, popup and clipboard format, not live sites or extension installation.
