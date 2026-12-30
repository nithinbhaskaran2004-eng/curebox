import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/space-grotesk'
import '@fontsource/space-mono/400.css'
import '@fontsource/space-mono/700.css'
import './style.css'
import './feedback.css'
import { initReveal, initThemeToggle, initToTop, prefersReducedMotion } from './page-common.js'

initThemeToggle()
initReveal()
initToTop()

const $ = (selector) => document.querySelector(selector)

const form = $('#feedback-form')
const successPanel = $('#feedback-success')
const againButton = $('#feedback-again')
const submitButton = $('#feedback-submit')
const submitLabel = submitButton ? submitButton.querySelector('.submit-label') : null
const errorBox = $('#feedback-error')
const messageInput = $('#feedback-message')
const nameInput = $('#feedback-name')
const emailInput = $('#feedback-email')
const countEl = $('#feedback-count')
const turnstileSlot = $('#feedback-turnstile')
const srAnnouncer = $('#sr-announcer')

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

let turnstileSiteKey = ''
let turnstileWidgetId = null
let turnstileToken = ''
let busy = false

function currentTheme() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

async function requestJson(url, options = {}) {
  let response
  try {
    response = await fetch(url, { credentials: 'same-origin', ...options })
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.')
  }
  let data = null
  try {
    data = await response.json()
  } catch {
    // Non-JSON replies fall through to the status check below.
  }
  if (!response.ok) {
    let message =
      data && typeof data.error === 'string' ? data.error : 'Something went wrong. Please try again.'
    if (response.status === 429) {
      const retryAfter = Math.ceil(Number(response.headers.get('retry-after')))
      if (Number.isFinite(retryAfter) && retryAfter > 0) {
        message = `Too many requests. Try again in ${retryAfter} second${retryAfter === 1 ? '' : 's'}.`
      }
    }
    throw new Error(message)
  }
  if (data === null) throw new Error('The server sent an unexpected reply. Please try again.')
  return data
}

function showError(message) {
  if (!errorBox) return
  errorBox.textContent = message
  errorBox.hidden = false
}

function hideError() {
  if (!errorBox) return
  errorBox.hidden = true
  errorBox.textContent = ''
}

function announce(message) {
  if (srAnnouncer) srAnnouncer.textContent = message
  const toast = $('#toast')
  if (!toast) return
  toast.textContent = message
  toast.classList.add('is-visible')
  window.clearTimeout(announce.timer)
  announce.timer = window.setTimeout(() => toast.classList.remove('is-visible'), 3600)
}

function updateCount() {
  if (!messageInput || !countEl) return
  const length = messageInput.value.length
  countEl.textContent = `${length}/1000`
  countEl.classList.toggle('is-near', length >= 900)
}

function clearInvalid(field) {
  if (!field) return
  field.setCustomValidity('')
  field.removeAttribute('aria-invalid')
}

function markInvalid(field, message) {
  field.setCustomValidity(message)
  field.setAttribute('aria-invalid', 'true')
  field.reportValidity()
}

function setBusy(next) {
  busy = next
  if (submitButton) submitButton.disabled = next
  if (submitButton) submitButton.classList.toggle('is-busy', next)
  if (submitLabel) submitLabel.textContent = next ? 'Sending…' : 'Send feedback'
}

// ---------- Turnstile bot check ----------

function loadTurnstileScript() {
  return new Promise((resolve, reject) => {
    if (window.turnstile) {
      resolve()
      return
    }
    const existing = document.querySelector('script[data-turnstile]')
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => reject(new Error('Turnstile failed to load.')), { once: true })
      return
    }
    const script = document.createElement('script')
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.async = true
    script.defer = true
    script.dataset.turnstile = '1'
    script.addEventListener('load', () => resolve(), { once: true })
    script.addEventListener('error', () => reject(new Error('Turnstile failed to load.')), { once: true })
    document.head.appendChild(script)
  })
}

function renderTurnstile() {
  if (!window.turnstile || !turnstileSlot || !turnstileSiteKey || turnstileWidgetId !== null) return
  turnstileSlot.hidden = false
  turnstileWidgetId = window.turnstile.render(turnstileSlot, {
    sitekey: turnstileSiteKey,
    theme: currentTheme() === 'dark' ? 'dark' : 'light',
    callback: (token) => {
      turnstileToken = token || ''
      if (turnstileToken) hideError()
    },
    'expired-callback': () => {
      turnstileToken = ''
    },
    'timeout-callback': () => {
      turnstileToken = ''
    },
    'error-callback': () => {
      turnstileToken = ''
      showError('The browser check had a problem. Refresh the page and try again.')
    },
  })
}

function resetTurnstile() {
  turnstileToken = ''
  if (window.turnstile && turnstileWidgetId !== null) {
    try {
      window.turnstile.reset(turnstileWidgetId)
    } catch {
      // A fresh widget is rendered the next time it is needed.
    }
  }
}

async function initTurnstile() {
  try {
    const data = await requestJson('/api/config', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    })
    turnstileSiteKey = data && typeof data.turnstileSiteKey === 'string' ? data.turnstileSiteKey.trim() : ''
    if (turnstileSiteKey) {
      await loadTurnstileScript()
      renderTurnstile()
    }
  } catch {
    // The form still works when the check is not configured locally. On a public
    // host the server explains if browser checks are unavailable.
  }
}

// ---------- Form flow ----------

function validateBeforeSend() {
  clearInvalid(messageInput)
  clearInvalid(emailInput)
  clearInvalid(nameInput)

  const message = messageInput.value.trim()
  if (Array.from(message).length < 10) {
    markInvalid(messageInput, 'Write a message with at least 10 characters.')
    return false
  }
  const email = emailInput.value.trim()
  if (email && !EMAIL_RE.test(email)) {
    markInvalid(emailInput, 'Enter a valid email address, or leave it blank.')
    return false
  }
  if (!form.checkValidity()) {
    form.reportValidity()
    return false
  }
  return true
}

async function handleSubmit(event) {
  event.preventDefault()
  if (busy) return
  hideError()

  if (!validateBeforeSend()) return

  if (turnstileSiteKey && !turnstileToken) {
    showError('Wait for the browser check to finish, then send your note again.')
    return
  }

  const data = new FormData(form)
  const payload = {
    category: String(data.get('category') || 'general'),
    name: String(data.get('name') || '').trim(),
    email: String(data.get('email') || '').trim(),
    message: String(data.get('message') || ''),
    website: String(data.get('website') || ''),
    turnstileToken,
  }

  setBusy(true)
  try {
    await requestJson('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    })
    form.reset()
    updateCount()
    resetTurnstile()
    form.hidden = true
    successPanel.hidden = false
    successPanel.focus({ preventScroll: true })
    successPanel.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' })
    announce('Feedback sent. Thank you!')
  } catch (error) {
    resetTurnstile()
    const message = error instanceof Error ? error.message : 'Could not send feedback. Please try again.'
    showError(message)
    announce(message)
  } finally {
    setBusy(false)
  }
}

function handleAgain() {
  successPanel.hidden = true
  form.hidden = false
  hideError()
  updateCount()
  resetTurnstile()
  const card = form.closest('.feedback-card')
  if (card) card.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' })
  const first = form.querySelector('input[name="category"]:checked') || nameInput
  if (first) first.focus({ preventScroll: true })
}

if (form) {
  form.addEventListener('submit', handleSubmit)
  form.addEventListener('input', (event) => {
    const field = event.target
    if (field === messageInput) updateCount()
    if (field instanceof HTMLElement) clearInvalid(field)
    hideError()
  })
  form.addEventListener('change', () => hideError())
  updateCount()
}
if (againButton) againButton.addEventListener('click', handleAgain)
initTurnstile()
