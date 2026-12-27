const labels = {
  settings: ['Application answers', '申请表答案'],
  privacy: [
    'All answers are optional. Stored locally in this browser, not encrypted by BestMe. For choices such as gender and veteran status, enter the exact option text. Leave blank to skip. Nothing is inferred.',
    '所有答案均可留空，仅保存在此浏览器本地，BestMe 不额外加密。性别、退伍军人身份等选项请填写网页选项的完整文字。留空即跳过，不会推断答案。'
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
  select: [
    'Select 20–60,000 visible job characters outside forms on Indeed, LinkedIn, Glassdoor, Greenhouse or Lever, then reopen BestMe.',
    '在 Indeed、LinkedIn、Glassdoor、Greenhouse 或 Lever 职位页的表单外选中 20–60,000 个字符的可见职位描述，再打开 BestMe。'
  ],
  review: ['Review the title and selected text, then copy the job.', '核对职位名称和选中文字，然后复制职位。'],
  title: ['Job title', '职位名称'],
  description: ['Selected text', '选中文字'],
  copy: ['Copy job to clipboard', '复制职位到剪贴板'],
  copied: ['Copied. Paste (Ctrl+V / ⌘V) in BestMe → Match a role.', '已复制。请在 BestMe 的职位匹配页面粘贴（Ctrl+V / ⌘V）。'],
  failed: ['Could not copy. Check clipboard permissions and try again.', '复制失败，请检查剪贴板权限后重试。'],
  on: ['Autofill on for Greenhouse and Lever only · You submit manually', '仅 Greenhouse 和 Lever 开启自动填写 · 需手动提交'],
  off: ['Autofill is off', '自动填写已关闭']
}

const $ = selector => document.querySelector(selector)
let zh, status
const text = key => labels[key][zh ? 1 : 0]
function translate() {
  document.documentElement.lang = zh ? 'zh' : 'en'
  $('#language').textContent = zh ? 'English' : '中文'
  for (const node of document.querySelectorAll('[data-label]')) node.textContent = text(node.dataset.label)
  for (const node of document.querySelectorAll('[data-field]')) node.textContent = fields[node.dataset.field][zh ? 1 : 0]
  if (status) $('[role=status]').textContent = text(status)
}

function options(profile) {
  const form = $('#settings')
  for (const key of Object.keys(fields)) {
    if (key === 'gender') {
      const heading = document.createElement('h2')
      heading.dataset.label = 'choices'
      $('#answers').append(heading)
    }
    const label = document.createElement('label')
    const caption = document.createElement('span')
    caption.dataset.field = key
    const input = document.createElement('input')
    input.name = key
    input.autocomplete = 'off'
    input.maxLength = 400
    input.value = profile?.answers[key] || ''
    label.append(caption, input)
    $('#answers').append(label)
  }
  $('#enabled').checked = !!profile?.enabled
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
  const job = await currentPosting(tab).catch(() => null)
  if (!job) return
  $('#hint').dataset.label = 'review'
  $('#title').value = job.title
  $('#description').value = job.description
  $('#export').hidden = false
  $('#export').onsubmit = async event => {
    event.preventDefault()
    job.title = $('#title').value.trim()
    if (!job.title) return $('#title').focus()
    try {
      await navigator.clipboard.writeText('BestMe-Job: ' + JSON.stringify(job))
      $('#hint').dataset.label = 'copied'
    } catch {
      $('#hint').dataset.label = 'failed'
    }
    translate()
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
