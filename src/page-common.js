// Small shared helpers for the goal, feedback, stats and trending pages.

const THEME_KEY = 'curebox-theme'

export function prefersReducedMotion() {
  return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
}

export function currentTheme() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

function applyTheme(theme, persist) {
  const nextTheme = theme === 'dark' ? 'dark' : 'light'
  document.documentElement.dataset.theme = nextTheme
  if (persist) {
    try {
      window.localStorage.setItem(THEME_KEY, nextTheme)
    } catch {
      // Theme still applies for this visit when storage is blocked.
    }
  }
  const toggle = document.querySelector('#theme-toggle')
  if (toggle) {
    const label = `Switch to ${nextTheme === 'dark' ? 'light' : 'dark'} mode`
    toggle.setAttribute('aria-label', label)
    toggle.title = label
  }
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', nextTheme === 'dark' ? '#0e1b2a' : '#e8f1f9')
}

export function initThemeToggle() {
  applyTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light', false)
  const toggle = document.querySelector('#theme-toggle')
  if (!toggle) return
  toggle.addEventListener('click', () => {
    applyTheme(currentTheme() === 'dark' ? 'light' : 'dark', true)
  })
}

// Fade-and-rise elements marked with [data-reveal] as they scroll into view.
export function initReveal() {
  const elements = Array.from(document.querySelectorAll('[data-reveal]'))
  if (!elements.length) return
  if (prefersReducedMotion() || typeof IntersectionObserver !== 'function') {
    for (const element of elements) element.classList.add('is-visible')
    return
  }
  document.documentElement.classList.add('has-reveal')
  elements.forEach((element, index) => {
    const delay = Number(element.dataset.revealDelay)
    element.style.setProperty('--reveal-delay', `${Number.isFinite(delay) ? delay : (index % 4) * 70}ms`)
  })
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        entry.target.classList.add('is-visible')
        observer.unobserve(entry.target)
      }
    },
    { threshold: 0.12, rootMargin: '0px 0px -6% 0px' }
  )
  for (const element of elements) observer.observe(element)
}

export function initToTop() {
  const button = document.querySelector('#to-top')
  if (!button) return
  button.addEventListener('click', () => {
    const keyboard = button.matches(':focus-visible')
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
    if (keyboard) document.querySelector('.brand')?.focus({ preventScroll: true })
  })
}
