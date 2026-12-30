import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/space-grotesk'
import '@fontsource/space-mono/400.css'
import '@fontsource/space-mono/700.css'
import './style.css'
import './goal.css'
import { initReveal, initThemeToggle, initToTop, prefersReducedMotion } from './page-common.js'

initThemeToggle()
initReveal()
initToTop()

// Gentle pointer parallax on the orbit card. It only nudges the decorative
// diagram, so it is skipped for touch screens and reduced-motion visitors.
const orbit = document.querySelector('.goal-orbit')
const loop = document.querySelector('.goal-loop')
if (orbit && loop && !prefersReducedMotion() && window.matchMedia('(pointer: fine)').matches) {
  orbit.addEventListener('pointermove', (event) => {
    const rect = orbit.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width - 0.5
    const y = (event.clientY - rect.top) / rect.height - 0.5
    loop.style.setProperty('--px', x.toFixed(3))
    loop.style.setProperty('--py', y.toFixed(3))
  })
  orbit.addEventListener('pointerleave', () => {
    loop.style.setProperty('--px', '0')
    loop.style.setProperty('--py', '0')
  })
}
