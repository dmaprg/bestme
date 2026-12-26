(() => {
  const lever = location.hostname.endsWith('.lever.co')

  const normalize = text => text.trim().replace(/\s+/g, ' ').toLowerCase()
  const questions = new Map(Object.entries(fields).flatMap(([key, labels]) =>
    labels.map(label => [normalize(label), key])))
  const touched = new WeakSet()
  function remember(event) {
    if (event.isTrusted) touched.add(event.target)
  }
  document.addEventListener('input', remember, true)
  document.addEventListener('change', remember, true)

  function labelText(node) {
    if (!node) return
    const copy = node.cloneNode(true)
    copy.querySelectorAll('input, select, textarea, button, [aria-hidden=true]').forEach(item => item.remove())
    return copy.textContent
  }

  function question(control) {
    const leverLabel = control.closest('.application-question')?.querySelector('.application-label')
    const label = control.type === 'radio'
      ? labelText(control.closest('fieldset')?.querySelector('legend') || leverLabel)
      : control.getAttribute('aria-label') || labelText(leverLabel) || labelText(control.labels?.[0])
    if (!label) return
    return questions.get(normalize(label).replace(/[\s*:?：？]+$/, ''))
  }

  function eligible(control) {
    if (touched.has(control) || control === document.activeElement ||
        control.matches(':disabled, [readonly], [multiple], [list]') ||
        control.closest('[hidden], [inert], [aria-hidden=true], [aria-disabled=true]') ||
        !control.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false
    const rect = control.getBoundingClientRect()
    if (rect.width < 4 || rect.height < 4 || rect.right <= 0 || rect.left >= innerWidth ||
        rect.bottom + scrollY <= 0 || getComputedStyle(control).clipPath !== 'none') return false
    return !/password|passcode|secret|token|otp|one-time|username|cc-|captcha|honeypot/i
      .test([control.id, control.name, control.autocomplete].join(' '))
  }

  function fillRadio(control, form, answer) {
    if (!control.name) return
    const group = [...form.elements].filter(item => item.type === 'radio' && item.name === control.name)
    if (group.some(item => item.checked || touched.has(item) || item === document.activeElement)) return
    const matches = group.filter(item => eligible(item) &&
      normalize(item.getAttribute('aria-label') || labelText(item.labels?.[0]) || '') === normalize(answer))
    if (matches.length !== 1 || matches[0] !== control) return
    control.checked = true
    touched.add(control)
    for (const type of ['input', 'change']) control.dispatchEvent(new Event(type, { bubbles: true }))
  }

  let profile
  function fill() {
    if (!profile || postingMode(new URL(location.href)) !== 'application') return
    const form = document.querySelector(lever ? 'form#application-form' : 'form#application_form, form#application-form')
    if (!form || form.querySelector('input[type=password]')) return
    for (const control of form.querySelectorAll('input, select')) {
      const select = control instanceof HTMLSelectElement
      if (control.form !== form || (!select && !['text', 'email', 'tel', 'url', 'radio'].includes(control.type)) ||
          (control.type !== 'radio' && control.value) || !eligible(control)) continue
      const key = question(control)
      const answer = key && profile.answers[key]
      if (!answer) continue
      if (control.type === 'radio') {
        fillRadio(control, form, answer)
        continue
      }
      if (control.matches('[role=combobox]')) continue
      let value = answer
      if (select) {
        const matches = [...control.options].filter(option =>
          option.value && !option.matches(':disabled, [hidden]') && normalize(option.label) === normalize(answer))
        if (matches.length !== 1 || [...control.options].some(option =>
          option !== matches[0] && option.value === matches[0].value)) continue
        value = matches[0].value
      } else if (control.maxLength >= 0 && answer.length > control.maxLength) continue
      touched.add(control)
      const prototype = select ? HTMLSelectElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(prototype, 'value').set.call(control, value)
      for (const type of ['input', 'change']) control.dispatchEvent(new Event(type, { bubbles: true }))
    }
  }

  let timer
  const observer = new MutationObserver(() => {
    if (!timer) timer = setTimeout(() => {
      timer = null
      fill()
    }, 150)
  })
  function update(next) {
    observer.disconnect()
    profile = next?.enabled === true && next.answers ? next : null
    if (!profile) return
    observer.observe(document.body, {
      subtree: true, childList: true, attributes: true,
      attributeFilter: ['hidden', 'disabled', 'readonly', 'aria-hidden', 'style', 'class']
    })
    fill()
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.profile) update(changes.profile.newValue)
  })
  chrome.storage.local.get('profile').then(({ profile }) => update(profile))
})()
