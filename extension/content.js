// Only a single visible, direct Greenhouse application may receive answers.
function applicationFrame(expectedUrl) {
  if (window !== top || location.href !== expectedUrl || location.protocol !== 'https:') return null
  const frames = [...document.querySelectorAll('iframe[src]')].filter(frame => {
    const rect = frame.getBoundingClientRect()
    return /^https:\/\/(?:boards|job-boards(?:\.eu)?)\.greenhouse\.io\/embed\/job_app\/?\?/i.test(frame.src) &&
      /^\d+$/.test(new URL(frame.src).searchParams.get('token')) &&
      !frame.closest('[hidden], [inert], [aria-hidden=true]') &&
      frame.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
      rect.width > 100 && rect.height > 50 && rect.right > 0 && rect.left < innerWidth
  })
  return frames.length === 1 ? frames[0].src : null
}

// Probe without answers, then target the matching document, not every frame.
async function applicationDocument(tabId, url, src) {
  const [page] = await chrome.scripting.executeScript({
    target: { tabId }, func: applicationFrame, args: [url]
  })
  if (!src || page?.result !== src) return
  const results = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: (src, origin) => window !== top && parent === top &&
      location.href === src && location.ancestorOrigins[0] === origin,
    args: [src, new URL(url).origin]
  })
  const matches = results.filter(frame => frame.result === true)
  if (matches.length === 1) return matches[0].documentId
}

// Serialized by chrome.scripting; keep helpers inside the function.
async function fillApplication(expectedUrl, fields, answers, advance = false, messages, remembered) {
  if (location.href !== expectedUrl || location.protocol !== 'https:') return null
  const automatic = !!remembered
  // Many forms ask only for a full name. Compose it from the saved legal name.
  if (!answers.name && answers.firstName && answers.lastName) {
    answers = { ...answers, name: [answers.firstName, answers.lastName, answers.suffix].filter(Boolean).join(' ') }
  }
  // The country of residence follows from a saved state or province.
  const place = (answers.state || '').trim()
  const usState = /^(alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|district of columbia|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming|a[klrz]|c[aot]|d[ce]|fl|ga|hi|i[adln]|k[sy]|la|m[adeinost]|n[cdehjmvy]|o[hkr]|pa|ri|s[cd]|t[nx]|ut|v[at]|w[aivy])$/i
  const province = /^(alberta|british columbia|manitoba|new brunswick|newfoundland and labrador|northwest territories|nova scotia|nunavut|ontario|prince edward island|qu[e\u00e9]bec|saskatchewan|yukon|ab|bc|mb|nb|nl|ns|nt|nu|on|pe|qc|sk|yt)$/i
  const country = usState.test(place) ? 'United States' : province.test(place) ? 'Canada' : ''
  const permanent = ['U.S. Citizen', 'Permanent Resident'].includes(answers.residency)
  // Assumptions are used only when the popup can ask the applicant to verify them.
  const assume = !automatic && !advance
  const assumedCountry = assume && !answers.workCountry && !!country
  answers = { ...answers, workCountry: answers.workCountry || (assumedCountry ? country : ''),
    // Citizens and permanent residents may work in the U.S. without an employer's sponsorship.
    authorized: answers.authorized || (permanent ? 'Yes' : ''), sponsorship: answers.sponsorship || (permanent ? 'No' : ''),
    hispanic: !answers.race ? '' : /^hispanic/i.test(answers.race) ? 'Yes' : /^decline/i.test(answers.race) ? 'I decline to answer' : 'No' }
  const legalFirst = (answers.firstName || '').trim().toLowerCase()
  answers = { ...answers, hasPreferred: !answers.preferredName?.trim() ? '' : answers.preferredName.trim().toLowerCase() === legalFirst ? 'No' : 'Yes' }
  answers = { ...answers, country, cityState: country === 'United States' && answers.location ? `${answers.location}, ${place}` : '' }
  if (automatic && globalThis.bestMeFlow) return 0
  if (!automatic) globalThis.bestMeFlow?.()
  const touched = remembered || new WeakSet()
  const clickedQuestions = new Set()
  const normalize = text => text.trim().replace(/\s+/g, ' ').toLowerCase()
  const canonical = text => normalize(text).replace(/[\s*✱∗＊:?：？.。]+$/, '').replace(/\s*\((required|optional)\)$/, '')
    .replace(/\bu\.?s\.?a?\.?(?=\s|$)/g, 'united states').replace(/,/g, '')
  const derived = {
    country: ['Country', 'Country / Region', 'Country/Region', 'Country of residence', 'Please select the country where you currently reside', 'What country do you currently reside in',
      'In which country do you currently reside', 'Country where you currently reside'],
    cityState: ['If located in the US, in what city and state do you reside', 'In what city and state do you reside', 'City and state', 'City, State'],
    hasPreferred: ['I have a preferred name', 'Do you have a preferred name', 'I have a preferred first name', 'Do you have a preferred first name', 'Do you go by a different name'],
    hispanic: ['Are you Hispanic/Latino', 'Are you Hispanic or Latino', 'Hispanic/Latino', 'Hispanic or Latino', 'Are you Hispanic or Latino/a']
  }
  // Work permission questions whose answer depends on a location or on another saved answer.
  const intents = [
    ['selectedAuthorized', /^are you (legally |currently )*(authorized|eligible) to work in the locations?(\(s\))? you selected/],
    ['selectedSponsorship', /^will you (now or in the future )?require .{0,80}\bsponsor.* for the locations?(\(s\))? you selected/],
    ['positionAuthorized', /^are you (legally |currently )*(authorized|eligible|permitted) to work in the country (where|in which) (this|the) (position|job|role) is (located|based)/],
    ['positionSponsorship', /^(will|do) you (now or in the future |now or will you in the future )?(require|need) (employer |company |visa )?(support|sponsorship|assistance)\b(?=.*(authori[sz]|permit|visa|sponsor|immigra)).*\b(that|this|the) country/],
    ['anyEmployer', /^are you (legally |currently )*(authorized|eligible) to work (lawfully )?for any (us |united states )?employer in the united states/]
  ]
  const questions = new Map(Object.entries({ ...derived, ...fields }).flatMap(([key, labels]) =>
    labels.map(label => [canonical(label), key])))
  const workday = {
    'legalNameSection_firstName': 'firstName', 'legalNameSection_lastName': 'lastName',
    'name--legalName--firstName': 'firstName', 'name--legalName--lastName': 'lastName',
    'addressSection_city': 'location', 'addressSection_countryRegion': 'state',
    'addressSection_addressLine1': 'street', 'addressSection_postalCode': 'postalCode',
    'addressSection_county': 'county', 'legalNameSection_suffix': 'suffix',
    'phone-countryPhoneCode': 'phoneCode', 'countryPhoneCode': 'phoneCode',
    'email': 'email', 'phone-number': 'phone', 'phoneNumber': 'phone',
    'linkedinQuestion': 'linkedin'
  }
  const hints = { 'given-name': 'firstName', 'family-name': 'lastName', name: 'name',
    'address-level2': 'location', 'address-level1': 'state', tel: 'phone', email: 'email',
    'address-line1': 'street', 'postal-code': 'postalCode', 'honorific-suffix': 'suffix',
    'tel-national': 'phone', 'tel-country-code': 'phoneCode' }
  let count = 0
  const needs = new Set()
  const review = new Set()
  let terms = false
  let loose
  const known = new Set()
  const unmatched = new Set()
  let stopped = false
  const startedAt = Date.now()
  const active = () => !stopped && location.href === expectedUrl &&
    (!advance || (!document.hidden && Date.now() - startedAt < 90000))
  const unsafe = /submit|finali[sz]e|finish|review|certif|attest|declar|consent|agree|accept|signature|terms|privacy|acknowledge|sign[-_ ]?(in|up)|log[-_ ]?in|password|account|upload|attach|captcha|verify|verification|提交|确认|声明|同意|登录|上传/i
  const unsafeButton = button => button.closest('a, nav, [role=navigation], [form], [formaction], [popovertarget]') ||
    unsafe.test([...button.attributes].map(attr => attr.value).join(' '))
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
  const placeholder = text => /^[- ]*((please )?(select|choose)( (one|an? (option|value|answer|item|response)|your (answer|response|gender)))?|请选择)?[-. …]*$/i.test(text.trim())
  const groupSelector = 'fieldset, [role=radiogroup], [role=group], .application-question, [data-automation-id^="formField-"]'
  const labelled = node => node?.getAttribute('aria-labelledby')?.split(/\s+/)
    .map(id => labelText(document.getElementById(id))).filter(Boolean).join(' ')
  const dropdowns = new Set(['hasPreferred', 'race', 'hispanic', 'disability', 'country', 'workCountry', 'school', 'degree', 'major', 'location', 'state', 'suffix', 'residency', 'age18', 'gender', 'veteran', 'authorized', 'sponsorship'])
  const binary = {
    hasPreferred: { Yes: ['i have a preferred name'], No: ['i do not have a preferred name'] },
    hispanic: { Yes: ['i am hispanic or latino', 'hispanic or latino'], No: ['i am not hispanic or latino', 'not hispanic or latino'] },
    authorized: {
      Yes: ['i am authorized to work in the united states', 'i am legally authorized to work in the united states'],
      No: ['i am not authorized to work in the united states', 'i am not legally authorized to work in the united states']
    },
    age18: {
      Yes: ['i am at least 18 years old', 'i am 18 years of age or older'],
      No: ['i am under 18 years old', 'i am not yet 18 years old']
    },
    sponsorship: {
      Yes: ['i require visa sponsorship', 'i will require visa sponsorship'],
      No: ['i do not require visa sponsorship', 'i will not require visa sponsorship']
    }
  }

  const flat = text => normalize(text).replace(/['\u2018\u2019.]/g, '').replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const degrees = {
    'High School': ['high school diploma', 'high school diploma or ged', 'high school diploma or equivalent', 'high school or equivalent'],
    "Associate's Degree": ['associates', 'associate', 'associate degree'],
    "Bachelor's Degree": ['bachelors', 'bachelor', 'bachelor degree'],
    "Master's Degree": ['masters', 'master', 'master degree'],
    'Master of Business Administration (M.B.A.)': ['master of business administration', 'mba'],
    'Juris Doctor (J.D.)': ['juris doctor', 'jd'],
    'Doctor of Medicine (M.D.)': ['doctor of medicine', 'md'],
    'Doctor of Philosophy (Ph.D.)': ['doctor of philosophy', 'phd', 'doctorate', 'doctorate degree', 'doctoral degree']
  }
  const declined = ['decline to self identify', 'i decline to self identify', 'decline to answer', 'i dont wish to answer',
    'i do not wish to answer', 'i dont want to answer', 'i do not want to answer', 'prefer not to say', 'i prefer not to say',
    'prefer not to answer', 'i prefer not to answer', 'i decline to self identify for protected veteran status', 'i decline to answer', 'choose not to disclose', 'i choose not to disclose']
  const races = { 'american indian or alaskan native': 'american indian or alaska native', 'white caucasian': 'white', caucasian: 'white', 'hispanic latino or spanish origin': 'hispanic or latino',
    'hispanic latino': 'hispanic or latino', 'two or more': 'two or more races', 'native hawaiian or pacific islander': 'native hawaiian or other pacific islander' }
  const race = text => { const name = flat(text).replace(/ united states of america$/, '').replace(/ not hispanic or latino$/, ''); return races[name] || name }
  const protectedVeteran = /^i identify as one or more of the classifications of (a )?protected veterans?( listed (above|below))?$/

  // Greenhouse appends the dialing code in its own Country list.
  const countries = { 'United States': /^(united states( of america)?|usa?)( 1)?$/, Canada: /^canada( 1)?$/ }

  function matchesAnswer(key, answer, text) {
    const value = normalize(text)
    if (value === normalize(answer)) return true
    if (['country', 'workCountry'].includes(key)) return !!countries[answer]?.test(flat(text))
    if (['school', 'major', 'degree'].includes(key)) {
      const name = flat(text).replace(/^the /, '')
      return !!name && (name === flat(answer).replace(/^the /, '') || (key === 'degree' && !!degrees[answer]?.includes(name)))
    }
    if (key === 'location') {
      const [city, region] = text.split(',').map(flat)
      return !!answers.state && city === flat(answer) && region === flat(answers.state)
    }
    if (['gender', 'veteran', 'race', 'hispanic', 'disability'].includes(key) && declined.includes(flat(answer))) return declined.includes(flat(text))
    if (key === 'race') return race(text) === race(answer)
    if (key === 'disability') return (answer.startsWith('Yes') ? /^yes i have a disability\b/ : /^no i (do not|dont) have a disability\b/).test(flat(text))
    if (key === 'veteran' && answer === 'I am a protected veteran') return protectedVeteran.test(flat(text))
    if (key === 'suffix') return value.replace(/\.$/, '') === normalize(answer).replace(/\.$/, '')
    if (key === 'phoneCode') return value.match(/(?:^|\s)\((\+\d+)\)$/)?.[1] === answer
    if (key === 'residency') return canonical(text) === canonical(answer)
    if (key === 'gender' && answer === 'Non-binary') return value === 'nonbinary' || value === 'non binary'
    if (key === 'veteran' && answer === 'I am not a protected veteran') return value === 'i am not a protected veteran.'
    if (!binary[key] || !['Yes', 'No'].includes(answer)) return false
    if (answer === 'Yes' && ['yes.', '是', 'yes, i am', 'yes, i do'].includes(value)) return true
    if (answer === 'No' && ['no.', '否', 'no, i am not', 'no, i do not'].includes(value)) return true
    return binary[key][answer].some(phrase =>
      [phrase, `${normalize(answer)} ${phrase}`].includes(canonical(value).replace(/\.$/, '')))
  }

  function labelText(node) {
    if (!node) return
    const copy = node.cloneNode(true)
    copy.querySelectorAll('input, select, textarea, button, [aria-hidden=true]').forEach(item => item.remove())
    return copy.textContent
  }

  function groupLabel(group) {
    return labelled(group) || group?.getAttribute('aria-label') ||
      labelText(group?.querySelector(':scope > legend, :scope > .application-label, :scope > label:not(:has(input))'))
  }

  // Some pages show a question next to a control without linking them.
  function nearbyLabel(control) {
    for (let node = control.parentElement, depth = 0; node && depth < 5; node = node.parentElement, depth++) {
      const others = [...node.querySelectorAll('input:not([type=hidden]), select, textarea, [role=combobox]')]
        .filter(item => item !== control && !(control.type === 'radio' && item.name === control.name))
      if (others.length) return
      const label = [...node.querySelectorAll('label, legend')].find(item => !item.contains(control) && !(item.control && control.type === 'radio'))
      if (label) return labelText(label)
    }
  }

  // A preferred name section repeats the labels of the legal name, such as "First Name".
  function question(control) {
    const key = labelQuestion(control)
    if (!['firstName', 'lastName', 'name', 'suffix'].includes(key)) return key
    const section = control.closest('fieldset, [role=group]')
    if (!/preferred/i.test(`${control.id} ${control.name || ''} ${groupLabel(section) || ''}`)) return key
    return { firstName: 'preferredName', lastName: 'lastName' }[key]
  }

  function labelQuestion(control) {
    const leverLabel = control.closest('.application-question')?.querySelector('.application-label')
    const container = control.closest('[data-automation-id^="formField-"]')
    const group = control.closest(groupSelector)
    const grouped = ['radio', 'checkbox'].includes(control.type) || control.matches('button:not([aria-haspopup], [role=combobox])')
    const label = grouped
      ? groupLabel(group) || labelText(leverLabel || container?.querySelector('label'))
      : labelText(leverLabel) || labelText(control.labels?.[0]) || labelText(container?.querySelector('label')) ||
        control.getAttribute('aria-label') || labelled(control)
    const match = label => {
      const text = canonical(label || '')
      return intents.find(([, pattern]) => pattern.test(text))?.[0] ?? questions.get(text)
    }
    if (label?.trim() && !placeholder(label)) return match(label)
    const nearby = match(labelled(control)) || match(nearbyLabel(control))
    if (nearby) return nearby
    if (grouped) return
    for (const automation of [control.dataset.automationId, container?.dataset.automationId.slice(10), control.id]) {
      if (Object.hasOwn(workday, automation)) return workday[automation]
    }
    if (Object.hasOwn(hints, control.autocomplete)) return hints[control.autocomplete]
    const name = (control.name || control.id).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ')
    return questions.get(canonical(name))
  }

  function eligible(control) {
    if (touched.has(control) || (automatic && control === document.activeElement) ||
        control.matches('[aria-readonly=true], :is(input,select,button)[role]:not([role=textbox], [role=radio], [role=button], [role=combobox])') ||
        control.matches(':disabled, [readonly]:not([role=combobox]), [multiple], [list]') ||
        control.closest('[hidden], [inert], [aria-hidden=true], [aria-disabled=true]') ||
        !control.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false
    // Searchable dropdowns keep a narrow input inside the visible control.
    const rect = (control.matches('[role=combobox]') && control.closest('[class*=control]') || control).getBoundingClientRect()
    // Forms often scroll inside a panel. Only fields placed outside every scroll area are hidden on purpose.
    let scrolled = scrollY
    for (let node = control.parentElement; node && node !== document.documentElement; node = node.parentElement) scrolled += node.scrollTop
    if (rect.width < 4 || rect.height < 4 || rect.right <= 0 || rect.left >= innerWidth ||
        rect.bottom + scrolled <= 0 || getComputedStyle(control).clipPath !== 'none') return false
    return !/password|passcode|secret|token|otp|one-time|username|cc-|captcha|honeypot|signature|attest|consent/i
      .test([control.id, control.name, control.autocomplete].join(' '))
  }

  function fillRadio(control, form, key, answer, raw) {
    if (!control.name) return
    const group = [...form.querySelectorAll('input[type=radio]')].filter(item => item.name === control.name && item.form === control.form)
    if (group.some(item => item.checked || question(item) !== raw || touched.has(item) || (automatic && item === document.activeElement))) return
    const matches = group.filter(item => eligible(item) &&
      matchesAnswer(key, answer, item.getAttribute('aria-label') || labelText(item.labels?.[0]) || ''))
    if (matches.length !== 1 || matches[0] !== control) return
    control.checked = true
    touched.add(control)
    count++
    for (const type of ['input', 'change']) control.dispatchEvent(new Event(type, { bubbles: true }))
  }

  function fillButtons(button, key, answer, raw) {
    if (!binary[key] || !['Yes', 'No'].includes(answer) ||
        clickedQuestions.has(raw)) return
    const container = button.closest(groupSelector)
    if (!container) return
    const pair = [...container.querySelectorAll('button, input, select, a, textarea')]
    if (unsafe.test(container.innerText) || pair.length !== 2 || !pair.every(item => item.matches('button[type=button]') &&
      !unsafeButton(item) && !item.matches('[aria-haspopup], [aria-labelledby], [aria-pressed=true], [aria-checked=true], [aria-selected=true], .selected, .active, [data-selected=true], [data-state=checked]') &&
      eligible(item) && question(item) === raw &&
      (!item.hasAttribute('aria-label') || normalize(item.ariaLabel) === normalize(item.innerText)))) return
    if (pair.map(item => normalize(item.innerText)).sort().join() !== 'no,yes' ||
        normalize(button.innerText) !== normalize(answer)) return
    pair.forEach(item => touched.add(item))
    clickedQuestions.add(raw)
    button.click()
    count++
  }

  async function chooseOption(button, key, answer, raw) {
    if (button.getAttribute('aria-expanded') !== 'false' ||
        !placeholder(button.innerText) || clickedQuestions.has(raw)) return
    clickedQuestions.add(raw)
    touched.add(button)
    button.click()
    for (let i = 0; i < 10; i++) {
      await wait(50)
      if (!active() || !button.isConnected || button.getAttribute('aria-expanded') !== 'true') return
      const id = button.getAttribute('aria-controls') || button.getAttribute('aria-owns')
      const list = id && document.getElementById(id)
      if (!list) continue
      if (!list.matches('[role=listbox]') || list.querySelector('[aria-selected=true]')) break
      const options = [...list.querySelectorAll('[role=option]')]
      if (!options.length) continue
      const matches = options.filter(option => eligible(option) && !unsafeButton(option) && !option.closest('button:not([type=button])')
        && matchesAnswer(key, answer, option.innerText))
      if (matches.length === 1) {
        matches[0].click()
        count++
        return
      }
      break
    }
    if (button.getAttribute('aria-expanded') === 'true') button.click()
  }

  const optionLabel = input => labelText(input.labels?.[0]) || input.getAttribute('aria-label') || ''

  // "The location(s) you selected" refers to the closest earlier list of countries.
  function selectedCountries(form, control) {
    const groups = new Map()
    for (const box of form.querySelectorAll('input[type=checkbox]')) {
      if (!(box.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING)) continue
      groups.set(box.name, [...groups.get(box.name) || [], box])
    }
    const group = [...groups.values()].reverse().find(boxes => boxes.some(box => countries['United States'].test(flat(optionLabel(box)))))
    return (group || []).filter(box => box.checked).map(box => flat(optionLabel(box)))
  }

  const american = /^(us|usa|u\.s\.(a\.?)?|united states( of america)?)$/i
  /** United States, "other", or undefined when the page does not state where the job is. */
  function positionCountry() {
    const places = []
    let abroad = false
    for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        for (const item of [JSON.parse(script.textContent)].flat()) {
          if (item?.['@type'] !== 'JobPosting') continue
          for (const spot of [item.jobLocation].flat()) {
            const name = String(spot?.address?.addressCountry?.name ?? spot?.address?.addressCountry ?? '').trim()
            if (name && !american.test(name)) abroad = true
            places.push(name)
          }
        }
      } catch { /* Not usable metadata. */ }
    }
    for (const node of document.querySelectorAll('[class*=location i], [data-automation-id=locations], [data-testid*=location i]')) {
      const text = node.textContent.trim()
      if (text && text.length < 90 && !node.querySelector('input, select, button') && !node.closest('label, nav, footer')) places.push(text)
    }
    const names = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' })
    const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']
    const foreign = new Set(['uk', 'england', 'scotland', 'south korea', ...letters.flatMap(a => letters.map(b => names.of(a + b)?.toLowerCase()))])
    for (const name of [undefined, 'united states', 'georgia']) foreign.delete(name)
    // Two-letter codes such as DE, IN or CA are both states and countries, so text alone does not decide them.
    const parts = places.flatMap(text => text.split(/[,;|/()\n\u2022\u00b7]|\s-\s/)).map(part => part.trim())
    if (abroad || parts.some(part => foreign.has(part.toLowerCase()) || (part.length > 2 && province.test(part)))) return 'other'
    if (parts.some(part => american.test(part) || (part.length > 2 && !/^georgia$/i.test(part) && usState.test(part)))) return 'United States'
  }

  /** Resolves the saved answer, or records why the question needs the applicant. */
  function answerFor(form, control) {
    const key = question(control)
    if (!key) return []
    if (key === 'anyEmployer') {
      if (!answers.authorized) needs.add('authorized')
      else if (answers.authorized === 'Yes' && !answers.sponsorship) needs.add('sponsorship')
      // Someone who needs sponsorship is usually tied to one employer, so the applicant must decide.
      else if (answers.authorized === 'Yes' && answers.sponsorship === 'Yes') unmatched.add('authorized')
      else return ['authorized', answers.authorized, key]
      return []
    }
    if (key.startsWith('position')) {
      const base = key === 'positionAuthorized' ? 'authorized' : 'sponsorship'
      const where = positionCountry()
      if (where === 'other' || (!where && (!assume || country !== 'United States'))) unmatched.add(base)
      else if (!answers[base]) needs.add(base)
      else {
        if (!where) review.add(base)
        return [base, answers[base], key]
      }
      return []
    }
    if (key.startsWith('selected')) {
      // Saved work permission answers are about the United States only.
      const base = key === 'selectedAuthorized' ? 'authorized' : 'sponsorship'
      const places = selectedCountries(form, control)
      if (!places.length) needs.add('workCountry')
      else if (!places.every(name => countries['United States'].test(name))) unmatched.add(base)
      else if (!answers[base]) needs.add(base)
      else return [base, answers[base], key]
      return []
    }
    if (typeof answers[key] === 'string' && answers[key]) return [key, answers[key], key]
    if (key === 'hasPreferred') return []
    if (key === 'country') needs.add('state')
    else if (key === 'cityState') { if (country !== 'Canada') needs.add(place ? 'location' : 'state') }
    else needs.add(key === 'hispanic' ? 'race' : key)
    return []
  }

  function fillCheckbox(control, form, key, answer) {
    const group = [...form.querySelectorAll('input[type=checkbox]')].filter(box => box.name === control.name && box.form === control.form)
    if (group.length < 2 || group.some(box => box.checked || touched.has(box)) || !matchesAnswer(key, answer, optionLabel(control))) return
    touched.add(control)
    control.click()
    if (control.checked) count++
    if (control.checked && key === 'workCountry' && assumedCountry) review.add(key)
  }

  // A checkbox may be a styled icon with its sentence in a separate element.
  function nearbyText(box) {
    for (let node = box.parentElement, depth = 0; node && depth < 5; node = node.parentElement, depth++) {
      if ([...node.querySelectorAll('input:not([type=hidden]), select, textarea, [role=checkbox]')].some(item => item !== box && item.checkVisibility())) return ''
      const text = labelText(node).trim()
      if (text) return text.length < 600 ? text : ''
    }
    return ''
  }

  // "Check the box to confirm your consent" says nothing itself, so use the statement right above it.
  function statementAbove(box) {
    for (let node = box, depth = 0; node && depth < 6; node = node.parentElement, depth++) {
      const text = labelText(node.previousElementSibling)?.trim()
      if (text && /\b(terms|privacy)\b/i.test(text)) return text.length < 800 ? text : ''
      if (text && depth > 2) return ''
    }
    return ''
  }

  // Only a plain agreement to site terms or privacy, and only after the applicant enabled it in the popup.
  function acceptTerms(form) {
    for (const box of form.querySelectorAll('input[type=checkbox], [role=checkbox]:not(input)')) {
      if (form === loose && box.closest('form, [role=form]')) continue
      const label = box.labels?.[0]
      let text = `${box.getAttribute('aria-label') || ''} ${labelled(box) || ''} ${labelText(label) || nearbyText(box)}`
      const bare = /^(please )?(check|tick|select) (the|this) box to (confirm|give|provide) (your )?consent\W*$/i.test(text.trim())
      if (bare) text += ' ' + statementAbove(box)
      if (!(bare || /\b(agree|accept|acknowledge)\b/i.test(text)) || !/\b(terms|privacy)\b/i.test(text) ||
          /certif|attest|true and|accurate|marketing|newsletter|promotion|sms|text message|whatsapp|background check|arbitrat|signature|contact(ed)? |future|retain|shar(e|ing) .{0,60}\b(with|to)\b|talent (network|community)/i.test(text)) continue
      if (box.checked || box.ariaChecked === 'true' || box.matches(':disabled, [aria-disabled=true]') ||
          ![box, label].some(node => node?.checkVisibility({ opacityProperty: true, visibilityProperty: true }))) continue
      if (!messages?.acceptTerms) { terms = true; continue }
      box.click()
      if (box.checked || box.ariaChecked === 'true') count++
      else terms = true
    }
  }

  // Searchable dropdowns (React Select and similar), used by Greenhouse for School and Degree.
  // The page has no focus while the popup is open, so send the focus events it would normally receive.
  function comboboxParts(input) {
    const box = !input.matches('input') ? input
      : [input.closest('[class*=control]'), input.parentElement].find(node => node && !node.querySelector('label, legend')) || input
    return { box, current: () => box.innerText.trim() || input.value || '' }
  }

  // Some sites set "I have a preferred name" to No by themselves while other fields are filled.
  // A saved preferred name that differs from the legal one answers it, so a manual fill corrects that default.
  const presetNo = (control, value) => !automatic && !advance && answers.hasPreferred === 'Yes' && flat(value) === 'no' && question(control) === 'hasPreferred'

  async function chooseCombobox(input, key, answer) {
    const text = !input.matches('input')
    const { box, current } = comboboxParts(input)
    const before = current()
    if (input.getAttribute('aria-expanded') === 'true' || !(placeholder(before) || presetNo(input, before))) return
    if (automatic && globalThis.bestMeChoosing) return
    for (let i = 0; globalThis.bestMeChoosing && i < 60; i++) await wait(100)
    if (globalThis.bestMeChoosing || !active() || !input.isConnected) return
    globalThis.bestMeChoosing = true
    touched.add(input)
    const type = value => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    const focus = (...types) => types.forEach(name => input.dispatchEvent(new FocusEvent(name, { bubbles: name.startsWith('focus') && name !== 'focus' })))
    const search = !text && !input.readOnly && ['school', 'major', 'location', 'state'].includes(key)
    const earlier = new Set(document.querySelectorAll('[role=listbox]'))
    // Schools with a campus are often listed with different punctuation, so retry with the part before it.
    const attempts = key === 'school' ? [...new Set([answer, answer.split(/\s*[,(\u2013]\s*|\s-\s/)[0]])] : [answer]
    let chosen = false
    try {
      focus('focus', 'focusin')
      await wait(50)
      // Some versions open on mousedown, Greenhouse on the completed click.
      for (const name of ['mousedown', 'mouseup', 'click']) {
        if (name === 'click' && input.getAttribute('aria-expanded') === 'true') break
        (box.matches('[class*=control]') ? box : input).dispatchEvent(new MouseEvent(name, { bubbles: true, cancelable: true, button: 0 }))
        await wait(20)
      }
      let wanted = answer
      if (search) type(key === 'location' && answers.state ? `${answer}, ${answers.state}` : answer)
      // Search results load from the site. A short fixed list settles sooner.
      for (let i = 0; i < 50 && !chosen; i++) {
        await wait(100)
        if (!active() || !input.isConnected) return
        const target = document.getElementById(input.getAttribute('aria-controls') || input.getAttribute('aria-owns') || '')
        const list = target?.matches('[role=listbox]') ? target : target?.querySelector('[role=listbox]') ||
          [...document.querySelectorAll('[role=listbox]')].find(node => !earlier.has(node) && node.checkVisibility())
        if (!list) {
          if (i > 15 && input.getAttribute('aria-expanded') !== 'true') break
          continue
        }
        const options = [...list.querySelectorAll('[role=option]:not([aria-disabled=true])')]
        // The site says the school is not in its list, so use the "Other" entry it offers for that case.
        if (search && key === 'school' && wanted === answer && !options.length && /no (options|results|matches)/i.test(list.innerText)) {
          attempts.shift()
          if (!attempts.length) {
            wanted = 'Other'
            unmatched.add(key)
          }
          type(attempts[0] || wanted)
          await wait(300)
          continue
        }
        const matches = options.filter(option => matchesAnswer(key, wanted, option.innerText))
        // Location services can list the same place twice; different labels are ambiguous.
        if (new Set(matches.map(option => normalize(option.innerText))).size > 1) break
        if (matches.length) {
          matches[0].click()
          chosen = true
          await wait(100)
          const unchanged = () => placeholder(current()) || current() === before
          if (unchanged() && matches[0].isConnected) {
            for (const name of ['mousedown', 'mouseup', 'click']) matches[0].dispatchEvent(new MouseEvent(name, { bubbles: true, cancelable: true, button: 0 }))
            await wait(100)
          }
          if (!unchanged()) count++
          else unmatched.add(key)
        }
      }
    } finally {
      if (!chosen) unmatched.add(key)
      if (!chosen && search && input.isConnected && input.value) type('')
      focus('blur', 'focusout')
      if (!chosen && !search && input.isConnected && input.getAttribute('aria-expanded') === 'true') input.click()
      globalThis.bestMeChoosing = false
    }
  }

  function applications() {
    const workdayPage = '[data-automation-id="jobApplicationPage"], [data-automation-id="jobApplication"], [data-automation-id="applyFlowPage"]'
    const workdayField = '[data-automation-id^="formField-"]'
    const forms = [...document.querySelectorAll('form, [role=form]')]
    for (const page of document.querySelectorAll(workdayPage)) {
      if (!page.closest('form, [role=form]') && !page.querySelector('form, [role=form]')) forms.push(page)
    }
    const path = location.pathname
    const applyPath = /\/(?:[\w-]*apply|job[-_]application|applications?)(?:\/|$)/i.test(path)
    const jobPath = /\/(?:jobs?|careers?|recruiting|positions?)(?:\/|$)/i.test(path)
    const greenhouse = /^(boards|job-boards(?:\.eu)?)\.greenhouse\.io$/.test(location.hostname) &&
      /\/jobs\/\d+\/?$|^\/embed\/job_app\/?$/.test(path)
    const lever = /^jobs\.(eu\.)?lever\.co$/.test(location.hostname) && /^\/[\w-]+\/[\w-]+(?:\/apply)?\/?$/.test(path)
    if (automatic && /\/(?:account|login|sign[-_]?in|checkout|payment|subscribe)(?:\/|$)/i.test(path)) return []
    if (applyPath && document.querySelector(`${workdayField} :is(input,select,button):not(form *)`) &&
        !document.querySelector(workdayPage)) forms.push(document.body)
    const found = forms.filter(form => {
      const identity = [form.id, form.className, form.getAttribute('aria-label'), form.getAttribute('name'),
        form.getAttribute('action'), form.querySelector('legend,h1,h2')?.textContent,
        form.querySelector('button[type=submit],button:not([type])')?.textContent,
        form.querySelector('input[type=submit]')?.value].join(' ')
      if (form.querySelector('input[type=password], input[autocomplete^="cc-"], input[autocomplete=one-time-code]') ||
          /newsletter|subscribe|login|sign[-_ ]?(in|up)|checkout|payment|contact[-_ ]?us|job[-_ ]?alert|(?:^|[^a-z])search/i.test(identity)) return false
      if (form.matches(workdayPage) || form === document.body) return true
      const applicant = form.querySelector(`${workdayField}, input[type=file]:is([name*="resume" i],[id*="resume" i],[name="cv" i]), .application-question, input[name*="linkedin" i]`)
      const explicit = /job[-_ ]?(?:application|form)|apply (?:now|for (?:this|the) (?:job|position))|submit[-_ ]?(?:your )?application|求职|应聘/i.test(identity)
      const application = /applic(ation|ant)|apply|candidate/i.test(identity)
      const context = applyPath || greenhouse || lever || form.closest(workdayPage) || /job application|apply for this job/i.test(document.title)
      if (!automatic && (explicit || application || applicant || ((context || jobPath) && forms.length === 1))) return true
      // The applicant chose Fill, so an unnamed form asking for a name and contact details is enough.
      if (!automatic) {
        const asked = new Set([...form.querySelectorAll('input, select, [role=combobox]')].filter(eligible).map(question))
        if ((asked.has('firstName') || asked.has('name')) && (asked.has('email') || asked.has('phone'))) return true
        // Keep a form recognized earlier in this run after its fields were filled.
        if (known.has(form)) return true
      }
      if (explicit || ((application || applicant) && (context || jobPath))) return true
      if (!context && !jobPath && !applicant) return false
      const keys = new Set([...form.querySelectorAll('input')].filter(eligible).map(question))
      return keys.has('email') && (keys.has('firstName') || keys.has('name')) &&
        (context || !!form.querySelector('input[type=file]:is([name*="resume" i],[id*="resume" i],[name="cv" i])'))
    })
    // Some career sites, including Eightfold, build the application without any form element.
    if (!found.length && !forms.some(form => form.querySelector('input[type=password]')) && (jobPath || applyPath) && !document.querySelector('input[type=password]')) {
      const keys = new Set([...document.querySelectorAll('input, select, [role=combobox]')].filter(item => !item.closest('form, [role=form]') && eligible(item)).map(question).filter(Boolean))
      if (loose || (automatic ? keys.has('email') && (keys.has('firstName') || keys.has('name')) : keys.size >= 2)) {
        loose = document.body
        return [loose]
      }
    }
    return found
  }

  const nameControls = () => [...document.querySelectorAll('input, select, [role=combobox]')]
  const asksPreferred = () => nameControls().some(control => question(control) === 'hasPreferred' ||
    (control.type === 'checkbox' && control.checked && derived.hasPreferred.some(label => canonical(label) === canonical(optionLabel(control)))))
  const showsPreferred = () => nameControls().some(control => question(control) === 'preferredName' && control.checkVisibility())

  async function fill(form) {
    for (const control of form.querySelectorAll('input, select, button[type=button], [role=combobox]:not(input, select)')) {
      if (!active() || !form.isConnected) return
      if (form === loose ? control.form || control.closest('form, [role=form]')
        : form === document.body && (control.form || !control.closest('[data-automation-id^="formField-"]'))) continue
      if (control.form && control.form !== form && !form.contains(control.form)) continue
      if (control.matches('[role=combobox]:not(input, select)')) {
        if (!eligible(control) || !(placeholder(control.innerText) || presetNo(control, control.innerText))) continue
        // An untyped button inside a form would submit it.
        if (control.matches('button') && (automatic || control.type !== 'button' || unsafeButton(control))) continue
        const [key, answer] = answerFor(form, control)
        if (answer && dropdowns.has(key)) await chooseCombobox(control, key, answer)
        continue
      }
      if (control instanceof HTMLButtonElement) {
        if (automatic || !eligible(control) || unsafeButton(control)) continue
        const [key, answer, raw] = answerFor(form, control)
        if (!answer) continue
        if (control.matches('[aria-haspopup=listbox]')) await chooseOption(control, key, answer, raw)
        else fillButtons(control, key, answer, raw)
        continue
      }
      const select = control instanceof HTMLSelectElement
      if (!eligible(control)) continue
      if (select) {
        const chosen = control.selectedOptions[0]?.label ?? ''
        if (control.selectedIndex >= 0 && !placeholder(chosen) && !presetNo(control, chosen)) continue
      } else if (!['text', 'email', 'tel', 'url', 'radio', 'checkbox'].includes(control.type) ||
          (!['radio', 'checkbox'].includes(control.type) && control.value && !(control.matches('[role=combobox]') && placeholder(control.value)))) continue
      if (control.type === 'checkbox' && !automatic && answers.hasPreferred === 'Yes' && !control.checked &&
          derived.hasPreferred.some(label => canonical(label) === canonical(optionLabel(control)))) {
        touched.add(control)
        control.click()
        if (control.checked) count++
        continue
      }
      if (control.type === 'checkbox' && !['workCountry', 'race'].includes(question(control))) continue
      if (control.matches('[role=combobox]') && !placeholder(comboboxParts(control).current())) continue
      if (['radio', 'checkbox'].includes(control.type) && control.name &&
          [...form.querySelectorAll(`input[type=${control.type}]:checked`)].some(item => item.name === control.name)) continue
      const [key, answer, raw] = answerFor(form, control)
      if (!answer) continue
      if (control.type === 'checkbox') {
        fillCheckbox(control, form, key, answer)
        continue
      }
      if (control.type === 'radio') {
        fillRadio(control, form, key, answer, raw)
        continue
      }
      if (!select && control.matches('[role=combobox], [aria-autocomplete], [aria-haspopup]')) {
        if (control.matches('[role=combobox]') && dropdowns.has(key)) await chooseCombobox(control, key, answer)
        continue
      }
      let value = answer
      if (select) {
        const matches = [...control.options].filter(option =>
          option.value && !option.matches(':disabled, [hidden]') && matchesAnswer(key, answer, option.label))
        if (matches.length !== 1 || [...control.options].some(option =>
          option !== matches[0] && option.value === matches[0].value)) {
          unmatched.add(key)
          continue
        }
        value = matches[0].value
      } else if (control.maxLength >= 0 && answer.length > control.maxLength) continue
      touched.add(control)
      const prototype = select ? HTMLSelectElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(prototype, 'value').set.call(control, value)
      for (const type of ['input', 'change']) control.dispatchEvent(new Event(type, { bubbles: true }))
      // Phone inputs often reformat the number as soon as it is entered.
      if (control.value === value || (key === 'phone' && control.value.replace(/\D/g, '').endsWith(value.replace(/\D/g, '')))) count++
    }
  }
  if (!advance) {
    // Answering one question can reveal another, such as race after ethnicity.
    for (let pass = 0, before = -1; pass < 3 && count !== before; pass++) {
      before = count
      for (const form of applications()) {
        known.add(form)
        await fill(form)
      }
      if (count !== before && !automatic) {
        await wait(150)
        // Choosing "I have a preferred name" adds its fields a moment later.
        for (let i = 0; i < 15 && answers.hasPreferred === 'Yes' && asksPreferred() && !showsPreferred(); i++) await wait(150)
      }
    }
    if (!automatic) applications().forEach(acceptTerms)
    // Report derived questions under the saved answer they come from.
    const saved = { hasPreferred: 'preferredName', hispanic: 'race', country: 'state', cityState: 'location' }
    const report = keys => [...new Set([...keys].map(key => saved[key] ?? key))]
    return { count, needs: report(needs), unmatched: report(unmatched), review: report(review), terms }
  }

  const visible = node => node.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
    !!node.getClientRects().length
  const nextLabel = /^(next|continue|save (and|&) continue|下一步|继续|保存并继续)$/i
  const controls = form => [...form.querySelectorAll('input, select, textarea, button, [role=button], [role=combobox], [contenteditable=true]')].filter(visible)

  function manualStep(form) {
    return form === document.body || unsafe.test(form.innerText) ||
      unsafe.test([form.id, form.getAttribute('action'), form.ariaLabel].join(' ')) ||
      form.querySelector('input[type=file], input[type=checkbox], [role=checkbox], iframe') ||
      [...document.querySelectorAll('dialog[open], [role=dialog], [role=alert]')].some(visible)
  }

  function nextButton(form, items) {
    if (form.querySelector('[aria-invalid=true], [aria-busy=true], :invalid') || form.matches('[aria-busy=true], :invalid')) return
    const next = items.filter(item => item.matches('button, input[type=button], [role=button]') &&
      nextLabel.test(normalize(item.innerText || item.value || '')))
    if (next.length !== 1) return
    const button = next[0]
    if (!button.matches('button[type=button]') || !eligible(button) || unsafeButton(button) ||
        button.matches('[aria-labelledby], [aria-haspopup]') || getComputedStyle(button).pointerEvents === 'none' ||
        [button.ariaLabel, button.title].some(label => label && normalize(label) !== normalize(button.innerText))) return

    let recognized = false
    for (const item of items) {
      if (item === button) continue
      if (item.matches('button[type=button]') && /^(back|previous|上一步)$/i.test(item.innerText.trim())) continue
      const key = question(item)
      if (!key || item.matches(':disabled, [aria-disabled=true], [multiple], [list]')) return
      if (item.type === 'radio') {
        if (!items.some(other => other.type === 'radio' && other.name === item.name && other.checked)) return
      } else if (item.matches('button[type=button][aria-haspopup=listbox]')) {
        if (placeholder(item.innerText) || item.ariaExpanded !== 'false') return
      } else if (item.matches('button[type=button]')) {
        if (!touched.has(item) || !item.closest(groupSelector)?.querySelector('button:is([aria-pressed=true], [aria-checked=true])')) return
      } else if (!item.matches('input, select') || !item.value.trim() ||
          (item.matches('select') && placeholder(item.selectedOptions[0].label))) return
      recognized = true
    }
    if (recognized) return button
  }

  // Never rely on the popup remaining open. Each injection owns at most one
  // bounded, document-local run in the extension's isolated world.
  const host = document.createElement('div')
  host.style.cssText = 'all:initial;position:fixed;top:12px;right:12px;z-index:2147483647'
  const panel = host.attachShadow({ mode: 'closed' })
  const stop = document.createElement('button')
  stop.type = 'button'
  stop.style.cssText = 'background:#006250;color:white;padding:12px;border:2px solid white;border-radius:8px;cursor:pointer;font:16px system-ui'
  stop.textContent = messages.stop
  panel.append(stop)
  document.body.append(host)
  const events = new AbortController()
  function finish() {
    if (stopped) return
    stopped = true
    events.abort()
    delete globalThis.bestMeFlow
    stop.textContent = messages.stopped
    stop.onclick = () => host.remove()
    setTimeout(() => host.remove(), 8000)
  }
  globalThis.bestMeFlow = finish
  stop.onclick = finish
  // A mislabeled JS button may call requestSubmit despite type="button".
  window.addEventListener('submit', event => {
    event.preventDefault()
    event.stopImmediatePropagation()
    finish()
  }, { signal: events.signal, capture: true })
  for (const type of ['pointerdown', 'keydown', 'input', 'change', 'visibilitychange', 'pagehide']) {
    window.addEventListener(type, event => {
      if (event.isTrusted && event.target !== host) finish()
    }, { signal: events.signal, capture: true })
  }

  async function watch() {
    const seen = new Set()
    let lastStep, lastButton, stableSince, clickedAt
    while (active() && seen.size < 8 && visible(stop)) {
      const stopRect = stop.getBoundingClientRect()
      if (document.elementFromPoint(stopRect.x + stopRect.width / 2, stopRect.y + stopRect.height / 2) !== host) break
      const forms = applications()
      if (forms.length > 1) break
      const form = forms[0]
      if (!form || !visible(form)) {
        if (Date.now() - (clickedAt || startedAt) > 5000) break
        await wait(200)
        continue
      }
      const items = controls(form)
      if (manualStep(form)) break
      const step = JSON.stringify(items.filter(item => !item.matches('button') || question(item))
        .map(item => [item.type, question(item)]))
      if (seen.has(step)) {
        if (lastStep !== step || Date.now() - clickedAt > 4000) break
        await wait(200)
        continue
      }
      if (step !== lastStep) {
        stableSince = Date.now()
        lastStep = step
        lastButton = null
      }
      const before = count
      await fill(form)
      if (!active() || !form.isConnected || manualStep(form)) break
      const button = nextButton(form, items)
      if (lastButton !== button || count !== before) {
        stableSince = Date.now()
        lastButton = button
      } else if (Date.now() - stableSince >= 1000) {
        if (!button || !visible(stop)) break
        const rect = button.getBoundingClientRect()
        if (!button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))) break
        seen.add(step)
        clickedAt = Date.now()
        button.click()
      }
      await wait(200)
    }
  }
  watch().then(finish, finish)
  return 'started'
}
