const labels = {
  language: ['Language', '语言'],
  stop: ['Stop fill & continue', '停止填写并继续'],
  stopped: ['Stopped · Review manually', '已停止 · 请手动核对'],
  denied: ['Answers saved. Automatic mode is off. Allow HTTPS site access to enable it.', '答案已保存，自动填写未开启。请允许访问 HTTPS 网站后再启用。'],
  settings: ['Application answers', '申请表答案'],
  settingsHint: ['Fill job application fields. Copy and paste from BestMe App, or enter them manually.', '用于填写求职申请表。可从 BestMe App 复制粘贴，也可手动填写。'],
  paste: ['Paste BestMe profile here (Ctrl+V / ⌘V)', '在这里粘贴 BestMe 个人资料（Ctrl+V / ⌘V）'],
  imported: ['Profile imported. Review the fields and save.', '个人资料已导入，请核对后保存。'],
  invalid: ['Copy your profile from BestMe Settings first.', '请先从 BestMe 设置中复制个人资料。'],
  fill: ['Fill current page', '填写当前页'],
  advance: ['Fill & continue', '填写并继续'],
  advanceHint: ['May click Next or Continue on this page. Stop on the page at any time. Review and submit yourself.',
    '可能自动点击本页的“下一步”或“继续”。可随时在页面上停止。请自行核对并提交。'],
  started: ['Watch the page for progress or a manual step.', '请查看页面上的进度或手动操作提示。'],
  skip: ['Skip', '跳过'],
  manual: ['This site can read filled answers immediately. Review and submit yourself.', '网站可立即读取填入的答案，请自行核对并提交。'],
  empty: ['Save application answers first.', '请先保存申请表答案。'],
  none: ['No matching empty fields. Check this step manually.', '没有识别到匹配的空白字段，请手动核对本步骤。'],
  filled: ['Fields filled: {count}. Review and submit yourself.', '已填写 {count} 项。请自行核对并提交。'],
  needs: ['This page asks for answers you have not saved. Answer here once; blank ones are skipped.', '本页有些问题尚未保存答案。在此填写一次即可，留空则跳过。'],
  saveFill: ['Save and fill', '保存并填写'],
  verify: ['Filled for a job in your country. Please verify: {fields}.', '已按职位在您所在国家填写，请核对：{fields}。'],
  acceptTerms: ['When I click Fill, also accept this site’s terms and privacy policy', '点击填写时，同时同意该网站的条款和隐私政策'],
  termsFound: ['This page has a terms or privacy checkbox. Tick the box above to let BestMe accept it, or do it on the page.', '本页有条款或隐私政策勾选框。勾选上方选项后可由 BestMe 同意，或在网页中自行勾选。'],
  unmatched: ['Check or choose yourself, no exact option: {fields}.', '网站没有完全一致的选项，请自行选择或核对：{fields}。'],
  blocked: ['Cannot fill this page. Open the HTTPS application page directly and try again.', '无法填写此页面。请直接打开 HTTPS 申请页面重试。'],
  privacy: [
    'All answers are optional. Stored locally in this browser, not encrypted by BestMe. Enter phone and country code separately. Leave blank to skip. U.S. citizenship or permanent residence also answers blank work permission questions. Review every filled answer.',
    '所有答案均可留空，仅保存在此浏览器本地，BestMe 不额外加密。请分开填写电话号码和国家区号。留空即跳过。若选择美国公民或永久居民，会用它回答留空的工作许可问题。请核对所有已填答案。'
  ],
  consent: [
    'Allow access to all HTTPS sites to automatically fill matching empty fields on recognized job applications, including open tabs. Sites can read answers immediately. I will review and submit myself.',
    '允许访问所有 HTTPS 网站，在识别出的求职申请表中自动填写匹配的空白字段（包括已打开的标签页）。网站可立即读取答案。我将自行核对并提交。'
  ],
  save: ['Save', '保存'],
  saved: ['Saved locally.', '已在本地保存。'],
  clear: ['Delete answers', '删除答案'],
  confirm: ['Delete saved answers and disable autofill?', '删除已保存的答案并关闭自动填写？'],
  deleted: ['Deleted. Existing page values are unchanged.', '已删除，不会清除页面中已经填入的内容。'],
  choices: ['Optional questions', '可选问题'],
  export: ['Extract job content for BestMe App', '提取职位内容到 BestMe App'],
  exportHint: ['If BestMe App cannot import this job URL', '当 BestMe App 无法导入此职位网址时使用'],
  extract: ['Extract & copy current job', '提取并复制当前职位'],
  openFrame: ['Open embedded posting, then extract again', '打开内嵌职位后再次提取'],
  ambiguous: ['Open one job or its embedded frame in a new tab, or select the job text and reopen BestMe.', '请单独打开具体职位或在新标签页打开其内嵌页面，或选中职位正文后重新打开扩展。'],
  select: [
    'Extract the job title & description from this page. Then paste all at once in BestMe App.',
    '从本页提取职位名称和描述，然后一次性粘贴到 BestMe App。'
  ],
  review: ['Review the title and selected text, then copy the job.', '核对职位名称和选中文字，然后复制职位。'],
  title: ['Job title', '职位名称'],
  description: ['Job description', '职位描述'],
  copy: ['Copy job again to clipboard', '再次复制职位到剪贴板'],
  copied: ['Copied. In BestMe App, click “Paste job” under Job source in Match a role, or the same button in Job Monitor to confirm it’s a real job.',
    '已复制。在 BestMe App 的“职位匹配”中点击“粘贴职位”；如需确认职位是否真实，请在“职位监控”中点击同名按钮。'],
  attention: ['Attention: Some application pages use special fields that BestMe Job AutoFill does not cover. Please fill them in manually.',
    '注意：部分申请页面使用特殊字段，BestMe Job AutoFill 无法覆盖，请手动填写。'],
  failed: ['Job extracted. Automatic copy failed. Press Ctrl+C / ⌘C to copy the selected BestMe data below.', '已提取职位，自动复制失败。请按 Ctrl+C / ⌘C 复制下方已选中的 BestMe 数据。'],
  extractError: ['Cannot read this tab. Refresh the posting and reopen BestMe.', '无法读取此标签页，请刷新职位页后重新打开 BestMe。'],
  off: ['Automatic mode is off · Click to fill', '自动模式已关闭 · 可点击填写']
}

const translatedChoices = {
  'United States': '美国', Canada: '加拿大',
  'High School': '高中', "Associate's Degree": '副学士', "Bachelor's Degree": '学士', "Master's Degree": '硕士',
  'Master of Business Administration (M.B.A.)': '工商管理硕士 (MBA)', 'Juris Doctor (J.D.)': '法律博士 (J.D.)',
  'Doctor of Medicine (M.D.)': '医学博士 (M.D.)', 'Doctor of Philosophy (Ph.D.)': '哲学博士 (Ph.D.)', "Engineer's Degree": '工程师学位',
  Yes: '是', No: '否', 'U.S. Citizen': '美国公民', 'Permanent Resident': '永久居民', Other: '其他',
  Male: '男性', Female: '女性', 'Non-binary': '非二元性别', 'I decline to answer': '不愿回答',
  'Hispanic or Latino': '西班牙裔或拉丁裔', 'White (Not Hispanic or Latino)': '白人（非西班牙裔或拉丁裔）', 'Black or African American (Not Hispanic or Latino)': '黑人或非裔美国人（非西班牙裔或拉丁裔）',
  'Native Hawaiian or Other Pacific Islander (Not Hispanic or Latino)': '夏威夷原住民或其他太平洋岛民（非西班牙裔或拉丁裔）', 'Asian (Not Hispanic or Latino)': '亚裔（非西班牙裔或拉丁裔）',
  'American Indian or Alaska Native (Not Hispanic or Latino)': '美洲原住民或阿拉斯加原住民（非西班牙裔或拉丁裔）', 'Two or More Races (Not Hispanic or Latino)': '两个或更多种族（非西班牙裔或拉丁裔）', 'Decline to self-identify': '不愿透露',
  'Yes, I have a disability, or have had one in the past': '是，我有或曾经有残疾', 'No, I do not have a disability and have not had one in the past': '否，我没有且从未有过残疾', 'I do not want to answer': '不愿回答',
  'I am a protected veteran': '我是受保护的退伍军人', 'I am not a protected veteran': '我不是受保护的退伍军人'
}
const $ = selector => document.querySelector(selector)
let locale, status
const text = key => translations[key]?.[locale - 2] ?? labels[key][locale]
const fieldLabel = key => locale < 2 ? fields[key][locale] : translations[key][locale - 2]
let details = {}
function translate() {
  document.documentElement.lang = $('#language').value
  document.documentElement.dir = $('#language').value === 'ar' ? 'rtl' : 'ltr'
  $('#language').ariaLabel = text('language')
  if ($('#manual-copy')) $('#manual-copy').ariaLabel = text('export')
  for (const node of document.querySelectorAll('[data-label]')) node.textContent = text(node.dataset.label).replace('{count}', node.dataset.count || '')
  for (const node of document.querySelectorAll('[data-field]')) {
    node.textContent = fieldLabel(node.dataset.field)
  }
  if ($('#fill-terms')) {
    $('#fill-terms').hidden = !details.terms
    $('#fill-needs').hidden = !details.needs?.length
  }
  for (const [key, message] of [['review', 'verify'], ['unmatched', 'unmatched']]) {
    const node = $('#fill-' + key)
    if (!node) continue
    node.hidden = !details[key]?.length
    node.textContent = node.hidden ? '' : text(message).replace('{fields}', details[key].map(fieldLabel).join(', '))
  }
  for (const option of document.querySelectorAll('#answers option:not([data-label]), #needs-fields option:not([data-label])')) {
    if (Object.hasOwn(translatedChoices, option.value)) {
      option.textContent = locale === 1 ? translatedChoices[option.value] : translations[option.value][locale - 2] ?? option.value
    }
  }
  if (status) $('[role=status]').textContent = text(status)
}

const access = { origins: ['https://*/*'] }
const script = { id: 'automatic', matches: access.origins, js: ['fields.js', 'content.js', 'automatic.js'] }

async function disable() {
  await chrome.storage.local.remove('automaticHttps')
  await chrome.scripting.unregisterContentScripts()
  if (await chrome.permissions.contains(access)) await chrome.permissions.remove(access)
}

async function save(answers, requested) {
  // Must request from the Save gesture, before any asynchronous storage work.
  const allowed = requested && await chrome.permissions.request(access).catch(() => false)
  if (allowed) {
    try {
      const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [script.id] })
      if (!registered.length) await chrome.scripting.registerContentScripts([script])
      await chrome.storage.local.set({ profile: { answers }, automaticHttps: true })
      const tabs = await chrome.tabs.query({ url: access.origins })
      await Promise.allSettled(tabs.map(tab =>
        chrome.scripting.executeScript({ target: { tabId: tab.id }, files: script.js })))
      return 'saved'
    } catch {
      // Fall back to click-only if registration fails.
    }
  }
  await disable()
  await chrome.storage.local.set({ profile: { answers } })
  $('#enabled').checked = false
  return requested ? 'denied' : 'saved'
}

function answerInput(key, value = '') {
  const label = document.createElement('label')
  const caption = document.createElement('span')
  caption.dataset.field = key
  const choices = answerChoices[key]
  const input = document.createElement(choices ? 'select' : 'input')
  input.name = key
  input.autocomplete = 'off'
  if (choices) {
    const skip = new Option('', '')
    skip.dataset.label = 'skip'
    input.add(skip)
    for (const choice of choices) input.add(new Option(choice, choice))
    // Preserve an exact answer saved before choices were introduced.
    if (value && !choices.includes(value)) input.add(new Option(value, value))
  } else input.maxLength = 400
  input.value = value
  label.append(caption, input)
  return label
}

function options(profile, automatic) {
  const form = $('#settings')
  for (const key of Object.keys(fields)) {
    if (key === 'suffix') {
      const heading = document.createElement('h2')
      heading.dataset.label = 'choices'
      $('#answers').append(heading)
    }
    $('#answers').append(answerInput(key, profile?.answers[key]))
  }
  $('#enabled').checked = automatic
  $('#paste-profile').oninput = event => { event.target.value = '' }
  $('#paste-profile').onpaste = event => {
    event.preventDefault()
    const prefix = 'BestMe-Profile:'
    const raw = event.clipboardData.getData('text/plain')
    const keys = ['firstName', 'lastName', 'preferredName', 'school', 'major', 'company', 'jobTitle', 'email', 'phone', 'phoneCode', 'city', 'state', 'linkedin',
      'street', 'county', 'postalCode', ...Object.keys(answerChoices)]
    let values
    try {
      if (raw.startsWith(prefix) && raw.length <= 20000) values = JSON.parse(raw.slice(prefix.length))
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error
    }
    if (!values || typeof values !== 'object' || !Object.keys(values).length ||
        Object.entries(values).some(([key, value]) => !keys.includes(key) || typeof value !== 'string' ||
          value.length > 400 || /[\r\n]/.test(value) ||
          (value.trim() && answerChoices[key] && !answerChoices[key].includes(value.trim())))) {
      status = 'invalid'
    } else {
      for (const [key, value] of Object.entries(values)) {
        form.elements.namedItem(key === 'city' ? 'location' : key).value = value.trim()
      }
      const legal = ['firstName', 'lastName', 'suffix'].map(key => form.elements.namedItem(key).value.trim())
      if (legal[0] && legal[1]) form.elements.namedItem('name').value = legal.filter(Boolean).join(' ')
      status = 'imported'
    }
    translate()
  }
  form.oninput = () => {
    status = null
    $('[role=status]').textContent = ''
  }
  form.onsubmit = async event => {
    event.preventDefault()
    const answers = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, value.trim()]))
    status = await save(answers, $('#enabled').checked)
    translate()
  }
  $('#clear').onclick = async () => {
    if (!confirm(text('confirm'))) return
    await disable()
    await chrome.storage.local.remove('profile')
    form.reset()
    status = 'deleted'
    translate()
  }
}

async function popup(profile, automatic, acceptTerms) {
  $('#accept-terms').checked = acceptTerms
  $('#accept-terms').onchange = event => { void chrome.storage.local.set({ acceptTerms: event.target.checked }) }
  const version = chrome.runtime?.getManifest?.().version
  if (version) $('#version').textContent = `v${version}`
  $('#options').onclick = () => chrome.runtime.openOptionsPage()
  $('#state').dataset.label = 'off'
  $('#state').hidden = automatic
  $('#hint').dataset.label = 'select'
  translate()
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  const result = $('#fill-result')
  const button = $('#fill')
  const advance = $('#continue')
  if (!tab?.id || !tab.url?.startsWith('https://')) {
    result.dataset.label = 'blocked'
    return
  }
  $('#site').textContent = new URL(tab.url).origin
  const employerPage = /\/(?:careers?|jobs?|apply|applications?|positions?|recruiting)(?:\/|$)/i.test(new URL(tab.url).pathname)
  const [page] = employerPage ? await chrome.scripting.executeScript({
    target: { tabId: tab.id }, func: applicationFrame, args: [tab.url]
  }).catch(() => []) : []
  const src = page?.result
  const frameAccess = src && { origins: [new URL(src).origin + '/*'] }
  const needsGrant = frameAccess && !await chrome.permissions.contains(frameAccess)
  if (src) {
    const link = $('#application-frame')
    link.href = src
    link.textContent = `${new URL(src).origin} ↗`
    link.hidden = false
  }
  if (!Object.values(profile?.answers || {}).some(Boolean)) result.dataset.label = 'empty'
  else {
    button.disabled = false
    advance.disabled = !!src
  }
  async function run(continueSteps) {
    button.disabled = advance.disabled = true
    details = {}
    let granted = false
    try {
      const target = { tabId: tab.id }
      if (src) {
        if (needsGrant) {
          granted = await chrome.permissions.request(frameAccess)
          if (!granted) throw Error('Frame access denied')
        }
        const id = await applicationDocument(tab.id, tab.url, src)
        if (!id) throw Error('Application changed')
        target.documentIds = [id]
      }
      const [frame] = await chrome.scripting.executeScript({
        target, func: fillApplication, args: [src || tab.url, fields, profile.answers, continueSteps,
          { stop: `BestMe · ${text('stop')}`, stopped: `BestMe · ${text('stopped')} ×`,
            acceptTerms: $('#accept-terms').checked }]
      })
      const count = frame?.result?.count ?? frame?.result
      details = frame?.result ?? {}
      $('#needs-fields').replaceChildren(...(details.needs ?? []).map(key => answerInput(key)))
      result.dataset.label = count === 'started' ? 'started' : !Number.isInteger(count) ? 'blocked' : count ? 'filled' : 'none'
      result.dataset.count = String(count)
    } catch {
      result.dataset.label = 'blocked'
    } finally {
      if (granted) await chrome.permissions.remove(frameAccess).catch(() => {})
      button.disabled = false
      advance.disabled = !!src
      translate()
    }
  }
  button.onclick = () => run(false)
  $('#fill-needs').onsubmit = event => {
    event.preventDefault()
    const added = [...new FormData(event.target)].map(([key, value]) => [key, value.trim()]).filter(([, value]) => value)
    if (!added.length) return
    profile = { ...profile, answers: { ...profile.answers, ...Object.fromEntries(added) } }
    // Not awaited: a site access request in run() needs this click.
    void chrome.storage.local.set({ profile })
    void run(false)
  }
  advance.onclick = () => run(true)
  let job = await currentPosting(tab).catch(() => null)
  if (job) job.url = postingAddress(job.url, tab.url)
  function display() {
    $('#hint').dataset.label = 'review'
    $('#title').value = job.title
    $('#description').value = job.description
    $('#export').hidden = false
  }
  if (job) display()
  const extract = $('#extract')
  const manualCopy = $('#manual-copy')
  async function copyJob() {
    const payload = 'BestMe-Job: ' + JSON.stringify(job)
    manualCopy.hidden = true
    try {
      await navigator.clipboard.writeText(payload)
      $('#hint').dataset.label = 'copied'
    } catch {
      $('#hint').dataset.label = 'failed'
      manualCopy.value = payload
      manualCopy.hidden = false
      manualCopy.focus()
      manualCopy.select()
    }
    translate()
  }
  extract.disabled = false
  extract.onclick = async () => {
    extract.disabled = true
    manualCopy.hidden = true
    $('#export').hidden = true
    $('#open-frame').hidden = true
    try {
      const [frame] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, func: extractPosting, args: [tab.url, 1]
      })
      if (frame?.result?.frameUrl) {
        $('#open-frame').href = frame.result.frameUrl
        $('#open-frame').hidden = false
        $('#hint').dataset.label = 'ambiguous'
      } else if (!frame?.result) $('#hint').dataset.label = 'ambiguous'
      else {
        job = { ...frame.result, url: postingAddress(frame.result.url, tab.url) }
        display()
        await copyJob()
      }
    } catch {
      $('#hint').dataset.label = 'extractError'
    } finally {
      extract.disabled = false
      translate()
      if (manualCopy.hidden) $('#hint').scrollIntoView({ block: 'nearest' })
    }
  }
  $('#export').onsubmit = async event => {
    event.preventDefault()
    job.title = $('#title').value.trim()
    if (!job.title) return $('#title').focus()
    await copyJob()
  }
}

chrome.storage.local.get(['profile', 'language', 'automaticHttps', 'acceptTerms']).then(async ({ profile, language, automaticHttps, acceptTerms }) => {
  const selector = $('#language')
  for (const [code, name] of Object.entries(languages)) selector.add(new Option(name, code))
  locale = Math.max(0, Object.keys(languages).indexOf((language || chrome.i18n.getUILanguage()).split('-')[0]))
  selector.selectedIndex = locale
  selector.onchange = () => {
    locale = selector.selectedIndex
    translate()
    chrome.storage.local.set({ language: selector.value })
  }
  const automatic = automaticHttps === true && await chrome.permissions.contains(access)
  if ($('#settings')) options(profile, automatic)
  else await popup(profile, automatic, acceptTerms === true)
  translate()
})
