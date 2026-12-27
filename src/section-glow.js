// Flash a soft glow ring on the section an in-page link points to.

export function initSectionGlow(prefersReducedMotion = () => false) {
  const timers = new WeakMap()

  function flash(target) {
    if (!target || !(target instanceof Element) || prefersReducedMotion()) return
    const oldTimer = timers.get(target)
    if (oldTimer) window.clearTimeout(oldTimer)
    target.classList.remove('is-glowing')
    void target.offsetWidth
    target.classList.add('is-glowing')
    timers.set(
      target,
      window.setTimeout(() => {
        target.classList.remove('is-glowing')
        timers.delete(target)
      }, 2000)
    )
  }

  function targetForHash(hash) {
    if (!hash || hash.length < 2) return null
    let id = hash.slice(1)
    try {
      id = decodeURIComponent(id)
    } catch {
      // Keep the raw id if it is not valid URL encoding.
    }
    // The board section keeps plain scrolling with no glow.
    if (id === 'inbox') return null
    return document.getElementById(id)
  }

  function flashHash() {
    flash(targetForHash(window.location.hash))
  }

  document.addEventListener('click', (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return
    }
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null
    if (!link) return
    const href = link.getAttribute('href') || ''
    if (!href.startsWith('#') || href === '#') return
    const target = targetForHash(href)
    if (target) window.setTimeout(() => flash(target), 0)
  })

  window.addEventListener('hashchange', flashHash)
  if (window.location.hash) window.setTimeout(flashHash, 80)

  return { flash, flashHash }
}
