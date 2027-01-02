# BestMe Job AutoFill · Chrome / Edge (Manifest V3)

**1.4.5**：提取 LinkedIn 职位时，进一步去除夹在正文中的 Premium 推广内容。

**1.4.5**: Removes Premium offers that LinkedIn places inside the job text.

**1.4.4**：登录后的 LinkedIn 页面只提取职位正文、公司、地点、工资和公司简介。复制职位时保留识别职位所需的编号（如 LinkedIn、Indeed 职位号），其他网址参数仍会删除。调整弹窗文字、字号和说明。

**1.4.4**: On signed-in LinkedIn pages, only the job text, employer, place, pay and company profile are extracted. Copied jobs keep the ID that identifies the posting, such as a LinkedIn or Indeed job number; other URL parameters are still removed. Revised popup text, sizes and description.

**1.4.3**：扩展更名为 BestMe Job AutoFill，调整弹窗文字、字号和说明，功能不变。

**1.4.3**: The extension is now named BestMe Job AutoFill, with revised popup text, sizes and description. Features are unchanged.

**1.4.2**：扩展更名为 BestMe AutoFill，更新说明和弹窗文字，功能不变。

**1.4.2**: The extension is now named BestMe AutoFill, with updated description and popup text. Features are unchanged.

**1.4.1**：保存了与法定名不同的 Preferred first name 时，手动填写会在 “I have a preferred name” 选择 Yes，并填写随后出现的常用名字段；该区域的姓使用法定姓。网站自动设为 No 时会改为 Yes。两者相同时选择 No，未保存则不处理。修复页面内部滚动区域中的字段被跳过的问题。提取职位时不再遗漏标记为不可编辑的文字，例如工资说明。

**1.4.1**: With a saved preferred first name that differs from the legal one, a manual fill answers "I have a preferred name" with Yes and fills the name fields that appear, using the legal last name there. A No set by the site itself is changed to Yes. If both names are the same it answers No; without a saved name it is left alone. Fields inside a page's own scroll area are no longer skipped. Job extraction keeps text marked as not editable, such as pay statements.

**1.4.0**：可提取 Disney 等使用 Phenom 的职位页，以及版式不常见但内容明显是单个职位的页面。页面写明时，一并复制公司、地点、远程方式和工资。

**1.4.0**: Extracts Phenom job pages such as Disney's, and unfamiliar layouts whose text clearly reads like a single job posting. Employer, location, remote work and pay are copied too when the page states them.

**1.3.9**：支持没有名称的申请表，例如 Disney 等使用 Phenom 的招聘页，包括 State、Suffix 等非输入框下拉框。手动填写时，只要表单同时询问姓名和邮箱或电话即可识别。启用条款选项后，若“勾选以确认同意”的上方紧邻条款或隐私政策说明，也会勾选；涉及营销、短信或与第三方共享的选项仍由您处理。

**1.3.9**: Unnamed application forms are recognized, such as Phenom career pages used by Disney, including State and Suffix dropdowns that are not inputs. A manual fill accepts any form that asks for a name plus an email or phone. With the terms option on, a "check the box to confirm your consent" checkbox directly below a terms or privacy statement is ticked too. Marketing, SMS and third-party sharing choices are still left to you.

**1.3.8**：填写后，尚未保存答案的问题会直接显示在弹窗中，回答一次并点击「保存并填写」即可。新增种族和残疾状况。
- 选择美国公民或永久居民时，用它回答留空的美国工作授权（是）和签证担保（否）。“为任何雇主工作”仅在已授权且不需要担保时填“是”；需要担保时留给您。是否西班牙裔由所选种族得出。
- 手动填写时，未设置计划工作国家则按居住国家勾选。页面写明职位在美国时才直接使用美国答案；明确在其他国家时留空；未写明时按美国填写。凡属推定的，弹窗都会提示核对。自动模式不做这些推定。
- 勾选「同时同意该网站的条款和隐私政策」后，点击填写会勾选此类单一条款框。默认关闭；声明、签名、营销、背景调查和仲裁类选项始终由您处理。
- 支持没有表单元素的招聘页（如 Eightfold）和非输入框式下拉框。

**1.3.8**: Questions without a saved answer now appear in the popup. Answer once and click **Save and fill**. Race and disability status are new.
- U.S. citizenship or permanent residence answers blank U.S. authorization (Yes) and sponsorship (No) questions. "For any employer" is answered Yes only when you are authorized and need no sponsorship; if you need sponsorship it is left to you. Hispanic/Latino follows from the saved race.
- In a manual fill, a blank planned work country falls back to your country of residence. Saved U.S. answers are used when the page places the job in the United States, left blank when it is clearly elsewhere, and used with a "please verify" notice when the page does not say. Automatic mode makes none of these assumptions.
- Tick **also accept this site's terms and privacy policy** to let a manual fill tick such a checkbox. Off by default. Certifications, signatures, marketing, background checks and arbitration are always left to you.
- Career pages without a form element (such as Eightfold) and dropdowns that are not inputs are supported.

**1.3.7**：弹窗标题旁显示版本号，请确认已更新。填写后会列出**尚未保存答案**的问题，以及网站**没有完全一致选项**、需自行选择的问题。新增当前或上一家公司、职位、计划工作国家；居住国家和 “City, State” 由已保存的城市和州得出。遇到“您在上一题所选地点”的工作授权或签证担保问题时，先按计划工作国家勾选地点；仅当所选地点只有美国时才使用已保存的美国答案，否则留给您回答。网站明确提示列表中没有您的学校时选择 “Other” 并提醒核对。

**1.3.7**: The popup shows its version, lists questions with **no saved answer**, and lists questions where the site has **no exact option**. New answers: current or previous employer and job title, and planned work country. Country of residence and "City, State" follow from the saved city and state. For work permission or sponsorship questions about "the location(s) you selected", BestMe first ticks your planned work country and uses the saved US answers only when the United States is the only selected location. If a site reports that your school is not in its list, "Other" is chosen and flagged for review.

**1.3.6**：可在 Greenhouse 等可搜索下拉框中选择 School、Degree、Discipline、Location (City)、Gender、Veteran status 等已保存的答案，手动和自动模式均支持。只选择与答案一致的唯一选项，找不到时留空。学校和城市会作为搜索词发送给该网站，与手动输入相同。未填写 Full name 时，用法定名、法定姓和后缀组合。新增 Preferred first name、School、Degree 和 Major；请更新 BestMe 桌面版，填写后重新复制个人资料并保存。

**1.3.4**：更新后请刷新所有招聘页面。在 Stripe 等招聘路径上，若只有一个可见的 Greenhouse 申请框，弹窗会显示两个域名。点击「填写当前页」时，可只授权该 Greenhouse 域名；填写后扩展会尝试撤销本次新增的授权。拒绝后也可点击域名链接，单独打开再填写。已同意自动填写并授权全部 HTTPS 网站时，扩展也会检查该申请框。签名和提交仍需手动确认。

**安装**：在 `chrome://extensions` 或 `edge://extensions` 开启开发者模式，选择“加载已解压的扩展程序”，选择本 `extension` 文件夹。无需构建。安装或更新后刷新已打开的职位页面。1.3.3 使用桌面版图标。弹窗和设置页共享语言选择：英语、中文、西班牙语、日语、阿拉伯语、法语、德语。

**复制职位**：打开具体职位，点击扩展的「提取并复制当前职位」。可识别部分 HTTPS 页面中的独立详情、弹窗及与页面内容相符的职位元数据，不要求网址随职位变化。跨域嵌入页可能需要点击链接单独打开再提取。无法确定时可用下列选文导出方式。到 BestMe「职位匹配」或「职位监控 → 官网职位核验」点击「粘贴职位」，匹配页也支持 Ctrl+V。核对标题、正文和雇主后再分析或验证。复制会覆盖剪贴板，应用不会轮询。

**导入个人资料**：在 BestMe 的「设置 → 个人资料」填写并保存，点击「复制个人资料到扩展」。在扩展的「申请表答案」顶部粘贴一次，核对联系方式、地址、姓名后缀与可选答案并保存。复制包含已填的身份等敏感答案，以及最新已保存简历中的当前公司、职位、学校、专业和最高学历，不含简历其他内容、照片或 AI 设置。剪贴板历史中可能保留这些信息。修改后需重新复制。

**填写当前页**：在 Workday 或其他雇主的 HTTPS 招聘申请页打开扩展，核对域名，点击「填写当前页」。不必勾选自动模式。每次只处理当前页面的可识别空白字段，网站填入后即可读取。多步申请请逐页重复。可识别常见 Workday 字段、原生选择框、单选项和部分关联列表框；无法匹配的自定义控件、其他嵌入式表单、附件和声明需要手动完成。核对后自行点击下一步或提交。

**填写并继续**：在申请页主动启动，可识别部分 Yes/No 按钮并点击明确的下一步。仅限同一网址，最多前进八次或运行 90 秒，可在页面停止。遇到需要人工处理的步骤或网址变化时，请核对、补填并按需重新启动。不会代为最终提交。

**选文导出**：在下方列出的职位页选中表单外的职位描述（20–60,000 字符），打开扩展，核对或补充标题后点击「复制职位到剪贴板」。导出网址移除查询参数和片段；如职位编号在参数中，网址可能无法重新定位到原职位。

**自动填写（1.3.3）**：默认关闭。升级保留答案，但不会把旧版 Greenhouse 和 Lever 授权自动扩展到其他网站。需在“申请表答案”勾选同意、保存并在浏览器中允许访问所有 HTTPS 网站。拒绝授权仍可点击填写。只在可识别的求职申请表中填写匹配的空白原生控件和可搜索下拉框，包括 Greenhouse、Lever、Workday 和雇主官网；检查已打开页面和动态出现的字段。不会点击按钮或继续下一步。性别、退伍军人身份等均无默认值，不从姓名或简历推断；是否西班牙裔由您保存的种族得出。留空跳过。无法识别的控件、附件、声明、验证和最终提交均由用户操作。请逐项核对。

**隐私**：答案只保存在此浏览器的扩展本地存储，不同步，不额外加密。开启后所有受支持的雇主页面（含已打开页面）均可在提交前读取已填内容。取消勾选并保存可停用，或选择“删除答案”；均不会撤回已填入网站的内容。桌面应用和浏览器答案相互独立。

**1.3.1 更新**：重新加载扩展、确认写入剪贴板权限后刷新职位页。若自动复制失败，请在弹窗选中的 BestMe 数据上按 Ctrl+C，再回到软件粘贴职位。不会读取系统剪贴板。NVIDIA 职位链接保留纯数字 `pid` 用于定位职位，其他查询参数和片段移除。

## English

**1.3.1**: Reload BestMe, allow clipboard writing and refresh existing job tabs. If automatic copy is unavailable, press Ctrl+C or ⌘C on the selected BestMe data in the popup. The extension does not request clipboard read access. NVIDIA job links retain only the numeric posting ID.

1. In `chrome://extensions` or `edge://extensions`, enable Developer mode → Load unpacked → choose this `extension` directory. No build required. Reload existing job tabs after installing or updating. Switch language in either the popup or options.
2. On a supported public listing, select visible job text **outside the form** (20–60,000 characters). Open the extension, check the title and text, and click **Copy job again to clipboard**. In BestMe → **Match a role**, paste with Ctrl+V (⌘V on macOS). Check the imported job before evaluating. Copying replaces your clipboard and may leave a copy in OS clipboard history. BestMe does not poll the clipboard.
   Alternatively, click **Extract & copy current job** on an HTTPS posting, then **Paste job** in Match a role or Job Monitor. Open embedded ATS frames separately if prompted. This does not verify the posting.
3. In BestMe **Settings → Profile**, save your details, then click **Copy profile for extension**. Paste in **Application answers**, review the imported fields and save. Contact, address and optional answers are copied, including sensitive selections, plus the latest employer, job title, school, major and highest degree from your newest saved resume. Repeat to update. Clipboard history may retain this information. Blank means skip.
4. For Workday and other HTTPS employer application pages, verify the origin shown in the popup, then click **Fill current page** on each step. No automatic mode required. The extension recognizes common Workday controls, visible standard inputs, native selects, radio groups and some explicitly linked listboxes. Review all fields yourself. Unsupported widgets, attachments, attestations, verification, navigation and final submission remain manual.
5. **Fill & continue** can also choose recognized Yes/No buttons and advance unambiguous same-URL steps. Stop on the page or restart after navigation. Limited to eight advances or 90 seconds. Review and submit manually.
6. **1.3.3** uses the desktop icon and shares one popup/options language setting (English, Chinese, Spanish, Japanese, Arabic, French and German). Automatic filling is **off by default**, even after upgrading from Greenhouse/Lever-only consent. Your saved answers remain available. To opt in, check the consent box, save and allow browser access to all HTTPS sites. Refusing access leaves manual filling available. Only recognized job applications are eligible, including Greenhouse, Lever, Workday and HTTPS employer sites. Open tabs and newly added standard controls are checked. No button clicks, navigation or submission in automatic mode. Leave unknown or sensitive answers blank to skip.

**1.3.4**: On careers/apply paths such as Stripe, wait for the embedded form to load before opening BestMe. For one visible direct Greenhouse `/embed/job_app` frame with a numeric token, verify **both** origins and click **Fill current page**. If needed, approve access to that Greenhouse origin only. BestMe requests removal of this new grant after the fill; it does not enable automatic mode. If denied, open the linked frame separately and click Fill there. **Fill & continue** is unavailable for these embeds. Other frames still need to be opened separately.

**1.3.6** selects saved answers in searchable dropdowns such as Greenhouse School, Degree, Discipline, Location (City), Gender and Veteran status, in manual and automatic mode. Only one matching option is accepted; otherwise the field stays empty. School and city are sent to that site as search text, as if typed. When **Full name** is blank, it is composed from the legal first name, last name and suffix. Preferred first name, School, Degree and Major are new: update BestMe, fill them in Settings, then copy the profile again.

On Lever, check location suggestions manually; filling text does not confirm a selection. Signature fields and questions with a different meaning are left for you. Review and submit yourself.

**1.3.2**：Lever 职位正文提取会排除申请按钮和独立的申请链接，保留正文中的普通链接文字。
**1.3.2**: Lever extraction skips application controls and standalone Apply links while retaining ordinary link text in the description.

Answers are stored in this browser profile's `chrome.storage.local`, not synced or encrypted by BestMe. Each supported employer page can read filled values immediately, even without submission. Uncheck and save to disable, or delete answers to clear and disable. Neither removes values already given to a page. Desktop data is separate.

## Scope · 支持范围

**Supported selection URLs · 支持选文导出的网址**

- `https://job-boards.greenhouse.io/{board}/jobs/{number}` (also `job-boards.eu.greenhouse.io`, `boards.greenhouse.io`)
- `https://jobs.lever.co/{board}/{uuid}` and `/apply` (also `jobs.eu.lever.co`)

- Indeed (`indeed.com`, including `www` and two-letter subdomains): `/viewjob?jk=…`, `/m/viewjob?jk=…`, `/jobs?vjk=…`
- LinkedIn (`linkedin.com`, including `www` and two-letter subdomains): `/jobs/view/{id or slug-id}`, `/jobs/search/` and `/jobs/collections/{name}/` with `currentJobId`
- Glassdoor (`glassdoor.com`, `.ca`, `.co.uk`, with or without `www`): `/job-listing/….htm`, `/Job/….htm?jl=…`, `/partner/jobListing.htm?jobListingId=…`

Opening the toolbar popup grants temporary `activeTab` access. `scripting` reads selected text on the listed job pages, checks recruiting pages for an embedded application or fills an application on request. Automatic mode separately requests optional `https://*/*` access and dynamically registers a top-level script to recognize applications. It can also target a matching Greenhouse document using a frame probe without answers. The browser permission covers every HTTPS site; form recognition is a heuristic, not employer verification. Only enable it if comfortable with that risk. Disabling or deleting answers unregisters the script and releases site access. `storage` keeps settings local.

**Clipboard format · 剪贴板格式** — `BestMe-Job: ` followed by JSON, `{ "title": "Engineer", "description": "Selected job text here.", "url": "https://job-boards.greenhouse.io/example/jobs/123" }`. Trimmed title 1–250, trimmed description 20–60,000 (UTF-16 code units). URL retains only HTTPS origin and pathname, excluding credentials, query and fragment. Links relying on query parameters for a job ID may not reopen the exact listing. Optional `company`, `location`, `workMode` and `payText` are included when the page states them. No application answers are exported.

## Local checks · 本地测试

With the repository's Playwright and Chromium installed, run `node .\extension\check.mjs` from the repository root. For installed Edge on Windows:

```powershell
$env:BROWSER_CHANNEL = 'msedge'
node .\extension\check.mjs
node .\extension\check-mv3.mjs
```

`check.mjs` uses intercepted fixtures and stubbed extension and clipboard APIs. `check-mv3.mjs` first verifies the shipped manifest defaults and saves synthetic answers in a fresh profile. A second disposable test copy simulates HTTPS permission by making that grant required **only in the test copy**. Browser requests are intercepted; the real popup, options, storage, dynamic registration and isolated-world injections run against synthetic Stripe/Greenhouse, Lever, Workday, standalone Greenhouse and generic employer forms. The test does not exercise native grant prompts, the toolbar's `activeTab` gesture or live submission.
