# BestMe · Chrome / Edge (Manifest V3)

**安装**：在 `chrome://extensions` 或 `edge://extensions` 开启开发者模式，选择“加载已解压的扩展程序”，选择本 `extension` 文件夹。无需构建。安装或更新后刷新已打开的职位页面。弹窗和设置页均可切换中英文。

**复制职位**：在下列公开职位页选中表单外的职位描述（20–60,000 字符），点击扩展图标，核对职位名称和正文，点击「复制职位到剪贴板」。在 BestMe 的职位匹配页按 Ctrl+V（macOS 使用 ⌘V），核对后再评估。无需下载文件。职位内容会覆盖当前剪贴板，可能保留在系统剪贴板历史中。应用不轮询剪贴板。

**导入个人资料**：在 BestMe 的「设置 → 个人资料」填写并保存，点击「复制个人资料到扩展」。在扩展的「申请表答案」顶部粘贴一次，核对姓名、邮箱、电话、城市、州或省、LinkedIn 链接，补充其他答案并保存。此操作不会复制简历、照片、AI 设置或身份选项。剪贴板历史中可能保留个人资料。修改后需重新复制。

**填写当前页**：在 Workday 或其他雇主的 HTTPS 招聘申请页打开扩展，核对域名，点击「填写当前页」。不必勾选自动模式。每次只处理当前页面的可识别空白字段，网站填入后即可读取。多步申请请逐页重复。可识别常见 Workday 字段、原生选择框、单选项和部分关联列表框；无法匹配的自定义控件、嵌入式表单、附件和声明需要手动完成。核对后自行点击下一步或提交。

**选文导出**：Indeed、LinkedIn 和 Glassdoor 仅在用户打开弹窗时读取支持的职位页上的可见选文。请自行填写职位名称。无后台访问、自动填写、抓取、登录或账号操作。导出网址移除查询参数和片段；如职位编号在参数中，网址可能无法重新定位到原职位。

**自动填写（仅 Greenhouse 和 Lever）**：在“申请表答案”逐项填写，勾选同意后保存一次即可。默认关闭。性别、退伍军人身份等均无默认值，不从姓名或简历推断。选项须填写网站显示的完整原文，留空跳过。仅匹配指定标签的标准空白输入框、原生下拉框和单选按钮。动态出现的字段也会检查。自定义组合框、附件、声明、验证和最终提交均由用户操作。请逐项核对。

**隐私**：答案只保存在此浏览器的扩展本地存储，不同步，不额外加密。开启后所有受支持的雇主页面（含已打开页面）均可在提交前读取已填内容。取消勾选并保存可停用，或选择“删除答案”；均不会撤回已填入网站的内容。桌面应用和浏览器答案相互独立。

## English

1. In `chrome://extensions` or `edge://extensions`, enable Developer mode → Load unpacked → choose this `extension` directory. No build required. Reload existing job tabs after installing or updating. Switch language in either the popup or options.
2. On a supported public listing, select visible job text **outside the form** (20–60,000 characters). Open the extension, check the title and text, and click **Copy job to clipboard**. In BestMe → **Match a role**, paste with Ctrl+V (⌘V on macOS). Check the imported job before evaluating. Copying replaces your clipboard and may leave a copy in OS clipboard history. BestMe does not poll the clipboard.
3. In BestMe **Settings → Profile**, save your details, then click **Copy profile for extension**. Paste in **Application answers**, review the imported fields, add optional answers and save. Only the seven contact fields are copied. Repeat to update. Clipboard history may retain this information. Use exact option wording for choices such as gender and veteran status. Blank means skip.
4. For Workday and other HTTPS employer application pages, verify the origin shown in the popup, then click **Fill current page** on each step. No automatic mode required. The extension recognizes common Workday controls, visible standard inputs, native selects, radio groups and some explicitly linked listboxes. Review all fields yourself. Embedded frames, unsupported widgets, attachments, attestations, verification, navigation and final submission remain manual.
5. Optional automatic filling on Greenhouse and Lever only is **off by default**. Check the consent box and save to enable it on matching open tabs and subsequent applications, including dynamically added standard controls.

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
