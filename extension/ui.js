const labels = {
  settings: ['Application answers', '申请表答案'],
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
  blocked: ['Cannot fill this page. Open the HTTPS application page directly and try again.', '无法填写此页面。请直接打开 HTTPS 申请页面重试。'],
  privacy: [
    'All answers are optional. Stored locally in this browser, not encrypted by BestMe. Enter phone and country code separately. Leave blank to skip. Nothing is inferred.',
    '所有答案均可留空，仅保存在此浏览器本地，BestMe 不额外加密。请分开填写电话号码和国家区号。留空即跳过，不会推断答案。'
  ],
  consent: [
    'Automatically fill empty matching fields on supported Greenhouse and Lever applications, including open tabs. Sites can read answers immediately. I will review and submit myself.',
    '在支持的 Greenhouse 和 Lever 申请表中自动填写匹配的空白字段（包括已打开的标签页）。网站可立即读取答案。我将自行核对并提交。'
  ],
  save: ['Save', '保存'],
  saved: ['Saved locally.', '已在本地保存。'],
  clear: ['Delete answers', '删除答案'],
  confirm: ['Delete saved answers and disable autofill?', '删除已保存的答案并关闭自动填写？'],
  deleted: ['Deleted. Existing page values are unchanged.', '已删除，不会清除页面中已经填入的内容。'],
  choices: ['Optional questions', '可选问题'],
  export: ['Save job for BestMe', '保存职位以导入 BestMe'],
  extract: ['Extract & copy current job', '提取并复制当前职位'],
  openFrame: ['Open embedded posting, then extract again', '打开内嵌职位后再次提取'],
  ambiguous: ['Open one job or its embedded frame in a new tab, or select the job text and reopen BestMe.', '请单独打开具体职位或在新标签页打开其内嵌页面，或选中职位正文后重新打开扩展。'],
  select: [
    'Wait for the job to load, then extract it. You can also select the description on supported sites before opening BestMe.',
    '等待职位加载完成后点击提取。支持的网站也可先选中正文再打开扩展。'
  ],
  review: ['Review the title and selected text, then copy the job.', '核对职位名称和选中文字，然后复制职位。'],
  title: ['Job title', '职位名称'],
  description: ['Job description', '职位描述'],
  copy: ['Copy job to clipboard', '复制职位到剪贴板'],
  copied: ['Copied. Click Paste job in Match a role or Job Monitor.', '已复制。请在职位匹配或职位监控中点击「粘贴职位」。'],
  failed: ['Job extracted. Automatic copy failed. Press Ctrl+C / ⌘C to copy the selected BestMe data below.', '已提取职位，自动复制失败。请按 Ctrl+C / ⌘C 复制下方已选中的 BestMe 数据。'],
  extractError: ['Cannot read this tab. Refresh the posting and reopen BestMe.', '无法读取此标签页，请刷新职位页后重新打开 BestMe。'],
  on: ['Automatic mode: Greenhouse and Lever only', '自动模式仅限 Greenhouse 和 Lever'],
  off: ['Automatic mode is off · Click to fill', '自动模式已关闭 · 可点击填写']
}

const translatedChoices = {
  Yes: '是', No: '否', 'U.S. Citizen': '美国公民', 'Permanent Resident': '永久居民', Other: '其他',
  Male: '男性', Female: '女性', 'Non-binary': '非二元性别', 'I decline to answer': '不愿回答',
  'I am a protected veteran': '我是受保护的退伍军人', 'I am not a protected veteran': '我不是受保护的退伍军人'
}
const $ = selector => document.querySelector(selector)
let zh, status
const text = key => labels[key][zh ? 1 : 0]
function translate() {
  document.documentElement.lang = zh ? 'zh' : 'en'
  $('#language').textContent = zh ? 'English' : '中文'
  for (const node of document.querySelectorAll('[data-label]')) node.textContent = text(node.dataset.label).replace('{count}', node.dataset.count || '')
  for (const node of document.querySelectorAll('[data-field]')) node.textContent = fields[node.dataset.field][zh ? 1 : 0]
  for (const option of document.querySelectorAll('#answers option:not([data-label])')) {
    option.textContent = zh && Object.hasOwn(translatedChoices, option.value) ? translatedChoices[option.value] : option.value
  }
  if (status) $('[role=status]').textContent = text(status)
}

function options(profile) {
  const form = $('#settings')
  for (const key of Object.keys(fields)) {
    if (key === 'suffix') {
      const heading = document.createElement('h2')
      heading.dataset.label = 'choices'
      $('#answers').append(heading)
    }
    const label = document.createElement('label')
    const caption = document.createElement('span')
    caption.dataset.field = key
    const value = profile?.answers[key] || ''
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
    $('#answers').append(label)
  }
  $('#enabled').checked = !!profile?.enabled
  $('#paste-profile').oninput = event => { event.target.value = '' }
  $('#paste-profile').onpaste = event => {
    event.preventDefault()
    const prefix = 'BestMe-Profile:'
    const raw = event.clipboardData.getData('text/plain')
    const keys = ['firstName', 'lastName', 'email', 'phone', 'phoneCode', 'city', 'state', 'linkedin',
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
    await chrome.storage.local.set({ profile: { enabled: $('#enabled').checked, answers } })
    status = 'saved'
    translate()
  }
  $('#clear').onclick = async () => {
    if (!confirm(text('confirm'))) return
    await chrome.storage.local.remove('profile')
    form.reset()
    status = 'deleted'
    translate()
  }
}

async function popup(profile) {
  $('#options').onclick = () => chrome.runtime.openOptionsPage()
  $('#state').dataset.label = profile?.enabled ? 'on' : 'off'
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
  if (!Object.values(profile?.answers || {}).some(Boolean)) result.dataset.label = 'empty'
  else button.disabled = advance.disabled = false
  async function run(continueSteps) {
    button.disabled = advance.disabled = true
    try {
      const [frame] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, func: fillApplication, args: [tab.url, fields, profile.answers, continueSteps, zh]
      })
      const count = frame?.result
      result.dataset.label = count === 'started' ? 'started' : !Number.isInteger(count) ? 'blocked' : count ? 'filled' : 'none'
      result.dataset.count = String(count)
    } catch {
      result.dataset.label = 'blocked'
    } finally {
      button.disabled = advance.disabled = false
      translate()
    }
  }
  button.onclick = () => run(false)
  advance.onclick = () => run(true)
  let job = await currentPosting(tab).catch(() => null)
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
        target: { tabId: tab.id }, func: extractPosting, args: [tab.url]
      })
      if (frame?.result?.frameUrl) {
        $('#open-frame').href = frame.result.frameUrl
        $('#open-frame').hidden = false
        $('#hint').dataset.label = 'ambiguous'
      } else if (!frame?.result) $('#hint').dataset.label = 'ambiguous'
      else {
        job = frame.result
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

chrome.storage.local.get(['profile', 'language']).then(async ({ profile, language }) => {
  zh = (language || chrome.i18n.getUILanguage()).startsWith('zh')
  $('#language').onclick = () => {
    zh = !zh
    translate()
    chrome.storage.local.set({ language: zh ? 'zh' : 'en' })
  }
  if ($('#settings')) options(profile)
  else await popup(profile)
  translate()
})
