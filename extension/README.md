# BestMe · Chrome / Edge (Manifest V3)

**安装**：在 `chrome://extensions` 或 `edge://extensions` 开启开发者模式，选择“加载已解压的扩展程序”，选择本 `extension` 文件夹。无需构建。安装或更新后刷新已打开的职位页面。弹窗和设置页均可切换中英文。

**复制职位**：在下列公开职位页选中表单外的职位描述（20–60,000 字符），点击扩展图标，核对职位名称和正文，点击「复制职位到剪贴板」。在 BestMe 的职位匹配页按 Ctrl+V（macOS 使用 ⌘V），核对后再评估。无需下载文件。职位内容会覆盖当前剪贴板，可能保留在系统剪贴板历史中。应用不轮询剪贴板。

**仅选文导出**：Indeed、LinkedIn 和 Glassdoor 仅在用户打开弹窗时读取支持的职位页上的可见选文。请自行填写职位名称。无后台访问、自动填写、抓取、登录或账号操作。导出网址移除查询参数和片段；如职位编号在参数中，网址可能无法重新定位到原职位。

**自动填写（仅 Greenhouse 和 Lever）**：在“申请表答案”逐项填写，勾选同意后保存一次即可。默认关闭。性别、退伍军人身份等均无默认值，不从姓名或简历推断。选项须填写网站显示的完整原文，留空跳过。仅匹配指定标签的标准空白输入框、原生下拉框和单选按钮。动态出现的字段也会检查。自定义组合框、附件、声明、验证和最终提交均由用户操作。请逐项核对。

**隐私**：答案只保存在此浏览器的扩展本地存储，不同步，不额外加密。开启后所有受支持的雇主页面（含已打开页面）均可在提交前读取已填内容。取消勾选并保存可停用，或选择“删除答案”；均不会撤回已填入网站的内容。桌面应用和浏览器答案相互独立。

## English

1. In `chrome://extensions` or `edge://extensions`, enable Developer mode → Load unpacked → choose this `extension` directory. No build required. Reload existing job tabs after installing or updating. Switch language in either the popup or options.
2. On a supported public listing, select visible job text **outside the form** (20–60,000 characters). Open the extension, check the title and text, and click **Copy job to clipboard**. In BestMe → **Match a role**, paste with Ctrl+V (⌘V on macOS). Check the imported job before evaluating. Copying replaces your clipboard and may leave a copy in OS clipboard history. BestMe does not poll the clipboard.
3. Optional autofill is **off by default**. In Application answers, enter only what you want shared. For choices including gender and veteran status, use the site's full option wording. Blank means skip; no inference, default answers or automatic translation. Check the consent box and save once. This covers open tabs and subsequent matching applications without prompting again.
4. Review the page before continuing. The extension handles empty, visible standard text/email/phone/URL inputs, native single selects and radio groups with recognized labels (`fields.js`), including dynamically added controls. Choice matching ignores case and whitespace, but does not guess synonyms. Custom widgets (including React comboboxes), attachments, attestations, verification, navigation and submission remain manual. No login or account actions.

Answers are stored in this browser profile's `chrome.storage.local`, not synced or encrypted by BestMe. Each supported employer page can read filled values immediately, even without submission. Uncheck and save to disable, or delete answers to clear and disable. Neither removes values already given to a page. Desktop data is separate.

## Scope · 支持范围

**Selection + optional autofill · 选文及可选自动填写**

- `https://job-boards.greenhouse.io/{board}/jobs/{number}` (also `job-boards.eu.greenhouse.io`, `boards.greenhouse.io`)
- `https://jobs.lever.co/{board}/{uuid}` and `/apply` (also `jobs.eu.lever.co`)

**Selection only · 仅选文导出**

- Indeed (`indeed.com`, including `www` and two-letter subdomains): `/viewjob?jk=…`, `/m/viewjob?jk=…`, `/jobs?vjk=…`
- LinkedIn (`linkedin.com`, including `www` and two-letter subdomains): `/jobs/view/{id or slug-id}`, `/jobs/search/` and `/jobs/collections/{name}/` with `currentJobId`
- Glassdoor (`glassdoor.com`, `.ca`, `.co.uk`, with or without `www`): `/job-listing/….htm`, `/Job/….htm?jl=…`, `/partner/jobListing.htm?jobListingId=…`

Opening the popup grants temporary `activeTab` access. `scripting` reads the current selection once on matching HTTPS job pages; enter the title manually on the three selection-only sites. No background scripts, autofill, fetching, scraping, access workarounds or account actions on these sites. Top-level pages only. Static content scripts are limited to Greenhouse and Lever. The `storage` permission keeps settings local.

**Clipboard format · 剪贴板格式** — `BestMe-Job: ` followed by JSON, `{ "title": "Engineer", "description": "Selected job text here.", "url": "https://job-boards.greenhouse.io/example/jobs/123" }`. Trimmed title 1–250, trimmed description 20–60,000 (UTF-16 code units). URL retains only HTTPS origin and pathname, excluding credentials, query and fragment. Links relying on query parameters for a job ID may not reopen the exact listing. No answers, company or location fields are exported.

## Local checks · 本地测试

With the repository's Playwright and Chromium installed, run `node .\extension\check.mjs` from the repository root. For installed Edge on Windows:

```powershell
$env:BROWSER_CHANNEL = 'msedge'
node .\extension\check.mjs
```

Synthetic fixtures intercept browser requests and stub extension and clipboard APIs. These checks exercise the options, application scripts, popup and clipboard format, not live sites or extension installation.
