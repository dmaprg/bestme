// This function is also serialized by chrome.scripting for a single user-requested fill.
async function fillApplication(expectedUrl, fields, answers, touched = new WeakSet(), automatic = false) {
  if (location.href !== expectedUrl || location.protocol !== 'https:') return null
  const normalize = text => text.trim().replace(/\s+/g, ' ').toLowerCase()
  const questions = new Map(Object.entries(fields).flatMap(([key, labels]) =>
    labels.map(label => [normalize(label), key])))
  const workday = {
    'legalNameSection_firstName': 'firstName', 'legalNameSection_lastName': 'lastName',
    'name--legalName--firstName': 'firstName', 'name--legalName--lastName': 'lastName',
    'addressSection_city': 'location', 'addressSection_countryRegion': 'state',
    'email': 'email', 'phone-number': 'phone', 'phoneNumber': 'phone',
    'linkedinQuestion': 'linkedin'
  }
  const hints = { 'given-name': 'firstName', 'family-name': 'lastName', name: 'name',
    'address-level2': 'location', 'address-level1': 'state', tel: 'phone', email: 'email' }
  let count = 0

  function labelText(node) {
    if (!node) return
    const copy = node.cloneNode(true)
    copy.querySelectorAll('input, select, textarea, button, [aria-hidden=true]').forEach(item => item.remove())
    return copy.textContent
  }

  function question(control) {
    const leverLabel = control.closest('.application-question')?.querySelector('.application-label')
    const container = control.closest('[data-automation-id^="formField-"]')
    const group = control.closest('[role=radiogroup]')
    const labelled = node => node?.getAttribute('aria-labelledby')?.split(/\s+/)
      .map(id => labelText(document.getElementById(id))).filter(Boolean).join(' ')
    const label = control.type === 'radio'
      ? labelled(group) || group?.getAttribute('aria-label') || labelText(control.closest('fieldset')?.querySelector('legend') || leverLabel || container?.querySelector('label'))
      : labelText(leverLabel) || labelText(control.labels?.[0]) || labelText(container?.querySelector('label')) ||
        control.getAttribute('aria-label') || labelled(control)
    if (label) return questions.get(normalize(label).replace(/[\s*:?：？]+$/, '').replace(/\s*\(required\)$/i, ''))
    const automation = control.dataset.automationId
    if (Object.hasOwn(workday, automation)) return workday[automation]
    if (Object.hasOwn(hints, control.autocomplete)) return hints[control.autocomplete]
    const name = (control.name || control.id).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ')
    return questions.get(normalize(name))
  }

  function eligible(control) {
    if (touched.has(control) || (automatic && control === document.activeElement) ||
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
    const group = [...form.querySelectorAll('input[type=radio]')].filter(item => item.name === control.name && item.form === control.form)
    if (group.some(item => item.checked || touched.has(item) || (automatic && item === document.activeElement))) return
    const matches = group.filter(item => eligible(item) &&
      normalize(item.getAttribute('aria-label') || labelText(item.labels?.[0]) || '') === normalize(answer))
    if (matches.length !== 1 || matches[0] !== control) return
    control.checked = true
    touched.add(control)
    count++
    for (const type of ['input', 'change']) control.dispatchEvent(new Event(type, { bubbles: true }))
  }

  async function chooseOption(button, answer) {
    if (button.getAttribute('aria-expanded') !== 'false' ||
        !/^(select( (one|an option|a value))?|choose( one)?|请选择)?[. …]*$/i.test(button.innerText.trim())) return
    button.click()
    for (let i = 0; i < 10; i++) {
      await new Promise(resolve => setTimeout(resolve, 50))
      if (location.href !== expectedUrl || !button.isConnected || button.getAttribute('aria-expanded') !== 'true') return
      const id = button.getAttribute('aria-controls') || button.getAttribute('aria-owns')
      const list = id && document.getElementById(id)
      if (!list) continue
      if (!list.matches('[role=listbox]') || list.querySelector('[aria-selected=true]')) break
      const options = [...list.querySelectorAll('[role=option]')]
      if (!options.length) continue
      const matches = options.filter(option => eligible(option) && !option.closest('a, button:not([type=button])')
        && normalize(option.innerText) === normalize(answer))
      if (matches.length === 1) {
        matches[0].click()
        count++
        return
      }
      break
    }
    if (button.getAttribute('aria-expanded') === 'true') button.click()
  }

  const known = document.querySelector('form#application_form, form#application-form')
  const workdayPage = document.querySelector('[data-automation-id="jobApplicationPage"], [data-automation-id="jobApplication"], [data-automation-id="applyFlowPage"]')
  const scope = known || workdayPage
  if (automatic && !known) return 0
  const forms = scope ? [scope] : [...document.querySelectorAll('form, [role=form]')]
  if (!scope && document.querySelector('[data-automation-id^="formField-"] :is(input,select,button):not(form *)')) forms.push(document.body)
  for (const form of forms) {
    if (form.querySelector('input[type=password], input[autocomplete^="cc-"]') ||
        /newsletter|subscribe|login|sign[-_ ]?in|checkout|payment|contact[-_ ]?us/i.test(`${form.id} ${form.getAttribute('name') || ''}`)) continue
    const application = scope || form.querySelector('[data-automation-id^="formField-"], input[type=file][name*="resume" i], input[name*="linkedin" i]') ||
      /applic(ation|ant)|apply|career|recruit|candidate|job[-_ ]?form|求职|应聘/i.test(
        [form.id, form.getAttribute('aria-label'), form.getAttribute('name'), form.querySelector('legend,h1,h2')?.textContent,
          form.querySelector('button[type=submit]')?.textContent, forms.length === 1 ? location.pathname + ' ' + document.title : ''].join(' '))
    if (!application) continue
    for (const control of form.querySelectorAll('input, select, button[type=button][aria-haspopup=listbox]')) {
      if (location.href !== expectedUrl) return count
      if (form === document.body && (control.form || !control.closest('[data-automation-id^="formField-"]'))) continue
      if (control instanceof HTMLButtonElement) {
        const key = question(control)
        if (!automatic && key && answers[key] && eligible(control)) await chooseOption(control, answers[key])
        continue
      }
      const select = control instanceof HTMLSelectElement
      if ((control.form && control.form !== form && !form.contains(control.form)) ||
          (!select && !['text', 'email', 'tel', 'url', 'radio'].includes(control.type)) ||
          (control.type !== 'radio' && control.value) || !eligible(control)) continue
      const key = question(control)
      const answer = key && answers[key]
      if (typeof answer !== 'string' || !answer) continue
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
      if (control.value === value) count++
    }
  }
  return count
}
