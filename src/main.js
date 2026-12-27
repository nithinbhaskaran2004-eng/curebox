import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/space-grotesk'
import '@fontsource/space-mono/400.css'
import '@fontsource/space-mono/700.css'
import './style.css'
import { detectAbuse } from '../shared/profanity.js'
import { initSectionGlow } from './section-glow.js'

const KINDS = {
  problem: { label: 'Problems', one: 'problem', many: 'problems', badge: 'Problem' },
  idea: { label: 'Ideas', one: 'idea', many: 'ideas', badge: 'Idea' },
}

const SCALE_LABELS = { 1: 'Mild', 2: 'Noticeable', 3: 'Serious', 4: 'Very serious', 5: 'Extreme' }
const FILTER_LABELS = {
  all: 'All ratings',
  high: '80% and up',
  mid: '50% to 79%',
  low: 'Under 50%',
  unrated: 'Not rated yet',
}
const SORT_LABELS = { new: 'Newest first', old: 'Oldest first', top: 'Top rated', rated: 'Most rated' }
const SORT_VALUES = new Set(['new', 'old', 'top', 'rated'])
const FILTER_VALUES = new Set(['all', 'high', 'mid', 'low', 'unrated'])
const ADDED_LABELS = {
  any: 'Any time',
  week: 'Last 7 days',
  month: 'Last 30 days',
  older: 'Older than 30 days',
}
const ADDED_VALUES = new Set(['any', 'week', 'month', 'older'])
const LINKED_LABELS = {
  any: 'Any',
  with: 'Has linked fixes',
  without: 'No link yet',
}
const LINKED_VALUES = new Set(['any', 'with', 'without'])
const DAY_MS = 86_400_000
const PAGE_SIZE = 10
const VOTER_KEY = 'common-inbox-voter-v1'
const VOTER_RE = /^[A-Za-z0-9-]{16,64}$/
const POST_ID_RE = /^[A-Za-z0-9-]{1,64}$/
const THEME_KEY = 'curebox-theme'
const REPORTED_KEY = 'curebox-reported-v1'
const MAX_SAVED_REPORTS = 300
const FIX_EXPAND_LIMIT = 2

function freshView() {
  return {
    sort: 'new',
    ratingFilter: 'all',
    place: '',
    added: 'any',
    linked: 'any',
    query: '',
    page: 1,
  }
}

function resetFilters(view) {
  view.ratingFilter = 'all'
  view.place = ''
  view.added = 'any'
  view.linked = 'any'
  view.query = ''
}

function hasActiveFilters(view) {
  return (
    view.ratingFilter !== 'all' ||
    view.place !== '' ||
    view.added !== 'any' ||
    view.linked !== 'any'
  )
}

const state = {
  posts: [],
  activeKind: 'problem',
  views: { problem: freshView(), idea: freshView() },
  reported: new Set(),
  expandedFixes: new Set(),
  loading: true,
  error: null,
}

// The post currently highlighted from the URL (?post=…).
let linkedPostId = ''

const $ = (selector, root = document) => root.querySelector(selector)
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector))

const listEl = $('#post-list')
const feedStatus = $('#feed-status')
const errorState = $('#error-state')
const errorText = $('#error-text')
const retryBtn = $('#retry-btn')
const emptyState = $('#empty-state')
const emptyTitle = $('#empty-title')
const emptyText = $('#empty-text')
const emptyClearBtn = $('#empty-clear-btn')
const feedSummary = $('#feed-summary')
const clearFiltersBtn = $('#clear-filters')
const inboxTitle = $('#inbox-title')
const sortSelect = $('#sort-select')
const ratingFilterSelect = $('#rating-filter')
const placeSelect = $('#place-filter')
const addedSelect = $('#added-filter')
const linkedSelect = $('#linked-filter')
const filterFields = $$('.filter-field')
const pagerEl = $('#pager')
const pagerInfo = $('#pager-info')
const pagerPrev = $('#pager-prev')
const pagerNext = $('#pager-next')
const pagerPages = $('#pager-pages')
const inboxEl = $('#inbox')
const shuffleBtn = $('#shuffle-btn')
const searchInput = $('#search-input')
const searchWrap = $('#search-wrap')
const searchClear = $('#search-clear')
const themeToggle = $('#theme-toggle')
const inboxTabs = $$('.inbox-tab')
const postTemplate = $('#post-template')
const trendingEl = $('#trending')
const trendProblemsEl = $('#trend-problems')
const trendIdeasEl = $('#trend-ideas')
const trendProblemsEmpty = $('#trend-problems-empty')
const trendIdeasEmpty = $('#trend-ideas-empty')
const composeDialog = $('#compose-dialog')
const composeForm = $('#compose-form')
const composeSubmit = $('#compose-submit')
const fixField = $('#fix-field')
const fixSelect = $('#post-fix-for')
const formError = $('#form-error')
const draftHint = $('#draft-hint')
const titleInput = $('#post-title')
const descriptionInput = $('#post-description')
const countryInput = $('#post-country')
const titleCount = $('#title-count')
const descriptionCount = $('#description-count')
const toast = $('#toast')
const srAnnouncer = $('#sr-announcer')
const turnstileSlot = $('#compose-turnstile')

let turnstileToken = ''
let turnstileWidgetId = null
let turnstileSiteKey = ''

const numberFormat = new Intl.NumberFormat('en-US')
const formatNumber = (value) => numberFormat.format(Number(value) || 0)

function currentView() {
  return state.views[state.activeKind]
}

// ---------- Browser identity (no account needed) ----------

let memoryVoterId = ''

function makeId() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  return `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`
}

function getVoterId() {
  try {
    const saved = window.localStorage.getItem(VOTER_KEY)
    if (saved && VOTER_RE.test(saved)) return saved
    const fresh = makeId()
    window.localStorage.setItem(VOTER_KEY, fresh)
    return fresh
  } catch {
    if (!memoryVoterId) memoryVoterId = makeId()
    return memoryVoterId
  }
}

const voterId = getVoterId()

function loadReported() {
  let ids = []
  try {
    const raw = window.localStorage.getItem(REPORTED_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    if (Array.isArray(parsed)) {
      ids = parsed.filter((id) => typeof id === 'string' && POST_ID_RE.test(id))
    }
  } catch {
    ids = []
  }
  state.reported = new Set(ids.slice(-MAX_SAVED_REPORTS))
}

function saveReported() {
  try {
    window.localStorage.setItem(
      REPORTED_KEY,
      JSON.stringify(Array.from(state.reported).slice(-MAX_SAVED_REPORTS))
    )
  } catch {
    // Remembering reports is a convenience; the app still works without storage.
  }
}

// ---------- Shareable URLs ----------

function writeUrl() {
  const params = new URLSearchParams()
  const view = currentView()
  if (state.activeKind !== 'problem') params.set('kind', state.activeKind)
  if (view.sort !== 'new') params.set('sort', view.sort)
  if (view.ratingFilter !== 'all') params.set('rating', view.ratingFilter)
  if (view.place) params.set('place', view.place)
  if (view.added !== 'any') params.set('added', view.added)
  if (view.linked !== 'any') params.set('linked', view.linked)
  const query = view.query.trim()
  if (query) params.set('q', query)
  if (view.page > 1) params.set('page', String(view.page))
  if (linkedPostId) params.set('post', linkedPostId)
  const search = params.toString()
  const next = `${location.pathname}${search ? `?${search}` : ''}${location.hash}`
  if (`${location.pathname}${location.search}${location.hash}` !== next) {
    window.history.replaceState(window.history.state, '', next)
  }
}

function readUrl() {
  const params = new URLSearchParams(location.search)
  const kind = params.get('kind')
  state.activeKind = KINDS[kind] ? kind : 'problem'
  state.views = { problem: freshView(), idea: freshView() }

  const view = currentView()
  const sort = params.get('sort')
  if (SORT_VALUES.has(sort)) view.sort = sort
  const rating = params.get('rating')
  if (FILTER_VALUES.has(rating)) view.ratingFilter = rating
  view.place = (params.get('place') || '').trim().slice(0, 80)
  const added = params.get('added')
  if (ADDED_VALUES.has(added)) view.added = added
  const linked = params.get('linked')
  if (LINKED_VALUES.has(linked)) view.linked = linked
  view.query = (params.get('q') || '').slice(0, 200)
  const page = Number(params.get('page'))
  if (Number.isInteger(page) && page > 1) view.page = Math.min(page, 999)

  const post = params.get('post')
  linkedPostId = post && POST_ID_RE.test(post) ? post : ''
}

// ---------- Shared calculations ----------

function ratingPercent(post) {
  return post.kind === 'problem' ? post.severityPercent : post.goodPercent
}

function ratingValue(post) {
  const percent = ratingPercent(post)
  return percent === null || percent === undefined ? -1 : percent
}

function totalVotes(post) {
  if (post.kind === 'problem') return post.severityCount || 0
  return (post.goodCount || 0) + (post.notGoodCount || 0)
}

function byNewest(a, b) {
  return b.createdAt.localeCompare(a.createdAt) || String(b.id).localeCompare(String(a.id))
}

function byOldest(a, b) {
  return a.createdAt.localeCompare(b.createdAt) || String(a.id).localeCompare(String(b.id))
}

function hasLinkedFix(post) {
  if (post.kind === 'problem') {
    return state.posts.some((item) => item.kind === 'idea' && item.fixFor === post.id)
  }
  return Boolean(
    post.fixFor && state.posts.some((item) => item.kind === 'problem' && item.id === post.fixFor)
  )
}

function linkedFilterLabel(value) {
  if (state.activeKind === 'problem') {
    return value === 'with' ? 'Has linked fixes' : 'No fix linked yet'
  }
  return value === 'with' ? 'Linked to a problem' : 'Not linked yet'
}

function matchesRatingFilter(post) {
  const percent = ratingPercent(post)
  switch (currentView().ratingFilter) {
    case 'unrated':
      return percent === null || percent === undefined
    case 'high':
      return percent !== null && percent !== undefined && percent >= 80
    case 'mid':
      return percent !== null && percent !== undefined && percent >= 50 && percent < 80
    case 'low':
      return percent !== null && percent !== undefined && percent < 50
    default:
      return true
  }
}

function matchesQuery(post) {
  const query = currentView().query.trim().toLowerCase()
  if (!query) return true
  return [post.title, post.description, post.country].some((part) =>
    String(part || '').toLowerCase().includes(query)
  )
}

function matchesPlace(post) {
  const place = currentView().place
  return !place || post.country === place
}

function matchesAdded(post) {
  const added = currentView().added
  if (added === 'any') return true
  const created = new Date(post.createdAt).getTime()
  if (!Number.isFinite(created)) return false
  const age = Date.now() - created
  if (added === 'week') return age <= 7 * DAY_MS
  if (added === 'month') return age <= 30 * DAY_MS
  if (added === 'older') return age > 30 * DAY_MS
  return true
}

function matchesLinked(post) {
  const linked = currentView().linked
  if (linked === 'any') return true
  return linked === 'with' ? hasLinkedFix(post) : !hasLinkedFix(post)
}

function matchesFilters(post) {
  return (
    matchesRatingFilter(post) &&
    matchesPlace(post) &&
    matchesAdded(post) &&
    matchesLinked(post) &&
    matchesQuery(post)
  )
}

function getVisiblePosts() {
  const posts = state.posts.filter((post) => post.kind === state.activeKind && matchesFilters(post))
  const sort = currentView().sort
  return posts.sort((a, b) => {
    if (sort === 'top') {
      return ratingValue(b) - ratingValue(a) || totalVotes(b) - totalVotes(a) || byNewest(a, b)
    }
    if (sort === 'rated') {
      return totalVotes(b) - totalVotes(a) || ratingValue(b) - ratingValue(a) || byNewest(a, b)
    }
    if (sort === 'old') return byOldest(a, b)
    return byNewest(a, b)
  })
}

function paginate(posts, page) {
  const pageCount = Math.max(1, Math.ceil(posts.length / PAGE_SIZE))
  const current = Math.min(Math.max(1, Math.floor(Number(page)) || 1), pageCount)
  const start = (current - 1) * PAGE_SIZE
  return { pageCount, current, start, items: posts.slice(start, start + PAGE_SIZE) }
}

function pageForPost(post) {
  const index = getVisiblePosts().findIndex((item) => item.id === post.id)
  return index < 0 ? 1 : Math.floor(index / PAGE_SIZE) + 1
}

function getTrending(kind) {
  return state.posts
    .filter((post) => post.kind === kind && (post.recentVotes || 0) > 0)
    .sort(
      (a, b) =>
        (b.recentVotes || 0) - (a.recentVotes || 0) ||
        ratingValue(b) - ratingValue(a) ||
        totalVotes(b) - totalVotes(a) ||
        byNewest(a, b)
    )
    .slice(0, 3)
}

function postLink(post) {
  const params = new URLSearchParams()
  if (post.kind !== 'problem') params.set('kind', post.kind)
  params.set('post', post.id)
  return `${location.origin}${location.pathname}?${params.toString()}`
}

// ---------- API ----------

async function requestJson(url, options = {}) {
  let response
  try {
    response = await fetch(url, options)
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

async function loadPosts() {
  state.loading = true
  state.error = null
  renderFeed()
  try {
    // Read the board in pages so no single request asks for too much.
    const posts = []
    let offset = 0
    for (let page = 0; page < 6; page += 1) {
      const data = await requestJson(`/api/posts?limit=100&offset=${offset}`, {
        headers: { Accept: 'application/json', 'X-Voter-Id': voterId },
        cache: 'no-store',
      })
      if (!data || !Array.isArray(data.posts)) {
        throw new Error('The inbox sent an unexpected reply. Please try again.')
      }
      posts.push(...data.posts)
      if (!data.pagination || !data.pagination.hasMore) break
      offset += data.posts.length
      if (data.posts.length === 0) break
    }
    state.posts = posts
  } catch (error) {
    state.error = error instanceof Error ? error.message : 'Could not open the inbox.'
  } finally {
    state.loading = false
    renderFeed()

    if (!state.error && linkedPostId) {
      const target = state.posts.find((post) => post.id === linkedPostId)
      if (target) {
        openPost(target, { initial: true })
      } else {
        // The post was removed or hidden since the link was shared.
        linkedPostId = ''
        writeUrl()
      }
    }
  }
}

async function ratePost(post, value) {
  const card = findCard(post.id)
  const hadFocus = Boolean(card && card.contains(document.activeElement))
  if (card) setCardBusy(card, true)

  try {
    const data = await requestJson(`/api/posts/${encodeURIComponent(post.id)}/rate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Voter-Id': voterId,
      },
      body: JSON.stringify({ value }),
    })
    if (!data.post) throw new Error('The inbox sent an unexpected reply. Please try again.')

    const updated = data.post
    state.posts = state.posts.map((item) => (item.id === updated.id ? updated : item))
    renderFeed()

    const newCard = findCard(updated.id)
    if (newCard) {
      newCard.classList.add('just-rated')
      window.setTimeout(() => newCard.classList.remove('just-rated'), 650)
      if (value !== null) {
        const pressedSelector =
          updated.kind === 'problem' ? `.scale-btn[data-value="${value}"]` : `.vote-btn[data-vote="${value}"]`
        const pressedButton = $(pressedSelector, newCard)
        if (pressedButton) burst(pressedButton)
      }
    }

    if (hadFocus) {
      const wanted = value ?? post.userRating
      let target = null
      if (newCard) {
        if (updated.kind === 'problem') {
          target =
            (wanted && newCard.querySelector(`.scale-btn[data-value="${wanted}"]`)) ||
            newCard.querySelector('.scale-btn')
        } else {
          target =
            (wanted !== null && wanted !== undefined
              ? newCard.querySelector(`.vote-btn[data-vote="${wanted}"]`)
              : null) || newCard.querySelector('.vote-btn')
        }
      }
      if (target) target.focus({ preventScroll: true })
    }

    let message
    if (updated.kind === 'problem') {
      message = value === null ? 'Rating removed.' : 'Rating saved. Thanks for weighing in.'
    } else if (value === 1) {
      message = 'Good idea counted.'
    } else if (value === 0) {
      message = 'Noted — not for you.'
    } else {
      message = 'Vote removed.'
    }
    showToast(message)
    srAnnouncer.textContent = message
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not save your rating. Try again.'
    showToast(message)
    srAnnouncer.textContent = message
    if (card) setCardBusy(card, false)
  }
}

async function toggleMeToo(post) {
  const card = findCard(post.id)
  const hadFocus = Boolean(card && card.contains(document.activeElement))
  if (card) setCardBusy(card, true)

  try {
    const data = await requestJson(`/api/posts/${encodeURIComponent(post.id)}/metoo`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Voter-Id': voterId,
      },
      body: JSON.stringify({ value: !post.userMeToo }),
    })
    if (!data.post) throw new Error('The inbox sent an unexpected reply. Please try again.')

    const updated = data.post
    state.posts = state.posts.map((item) => (item.id === updated.id ? updated : item))
    renderFeed()

    const newCard = findCard(updated.id)
    const button = newCard ? $('.metoo-btn', newCard) : null
    if (button && updated.userMeToo) burst(button)
    if (hadFocus && button) button.focus({ preventScroll: true })

    const count = updated.meTooCount || 0
    const message = updated.userMeToo
      ? `Me too counted. ${formatNumber(count)} ${count === 1 ? 'person has' : 'people have'} this problem.`
      : 'Me too removed.'
    showToast(message)
    srAnnouncer.textContent = message
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not save that. Try again.'
    showToast(message)
    srAnnouncer.textContent = message
    if (card) setCardBusy(card, false)
  }
}

async function reportPostCard(post, button) {
  if (button.disabled) return
  const card = findCard(post.id)
  const hadFocus = Boolean(card && card.contains(document.activeElement))
  button.disabled = true

  try {
    const data = await requestJson(`/api/posts/${encodeURIComponent(post.id)}/report`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'X-Voter-Id': voterId },
    })
    state.reported.add(post.id)
    saveReported()

    if (data.hidden) {
      state.posts = state.posts.filter((item) => item.id !== post.id)
      state.expandedFixes.delete(post.id)
      if (linkedPostId === post.id) {
        linkedPostId = ''
        writeUrl()
      }
      renderFeed()
      if (hadFocus) focusAfterRemoval()
      const message = 'Thanks. We hid this post for review.'
      showToast(message)
      srAnnouncer.textContent = message
      return
    }

    renderFeed()
    const newCard = findCard(post.id)
    if (hadFocus && newCard) {
      const target = $('.link-btn', newCard) || newCard
      target.focus({ preventScroll: true })
    }
    const message = 'Thanks. We will take a look.'
    showToast(message)
    srAnnouncer.textContent = message
  } catch (error) {
    button.disabled = false
    resetConfirm(button)
    const message = error instanceof Error ? error.message : 'Could not send the report. Try again.'
    showToast(message)
    srAnnouncer.textContent = message
  }
}

async function copyPostLink(post, button) {
  const url = postLink(post)
  let copied = false
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(url)
      copied = true
    }
  } catch {
    copied = false
  }
  if (!copied) {
    try {
      const helper = document.createElement('textarea')
      helper.value = url
      helper.setAttribute('readonly', '')
      helper.className = 'copy-helper'
      helper.setAttribute('aria-hidden', 'true')
      document.body.appendChild(helper)
      helper.select()
      copied = document.execCommand('copy')
      helper.remove()
    } catch {
      copied = false
    }
  }

  if (copied) {
    const message = 'Link copied. Share it anywhere.'
    showToast(message)
    srAnnouncer.textContent = message
    const labelEl = $('.link-label', button)
    if (labelEl) labelEl.textContent = 'Copied'
    button.classList.add('is-copied')
    window.setTimeout(() => {
      button.classList.remove('is-copied')
      if (labelEl && labelEl.isConnected) labelEl.textContent = 'Link'
    }, 1600)
  } else {
    window.prompt('Copy this link:', url)
  }
}

// ---------- Two-step confirmation for report and delete ----------

const confirmTimers = new WeakMap()

function setButtonFace(button, label, aria) {
  const labelEl = $('.report-label, .delete-label', button)
  if (labelEl && label) labelEl.textContent = label
  if (aria) button.setAttribute('aria-label', aria)
}

function resetConfirm(button) {
  const timer = confirmTimers.get(button)
  if (timer) window.clearTimeout(timer)
  confirmTimers.delete(button)
  delete button.dataset.confirm
  button.classList.remove('is-confirming')
  setButtonFace(button, button.dataset.idleLabel, button.dataset.idleAria)
}

function confirmClick(button, run) {
  if (button.dataset.confirm === '1') {
    const timer = confirmTimers.get(button)
    if (timer) window.clearTimeout(timer)
    confirmTimers.delete(button)
    delete button.dataset.confirm
    button.classList.remove('is-confirming')
    run()
    return
  }
  button.dataset.confirm = '1'
  button.classList.add('is-confirming')
  setButtonFace(button, button.dataset.confirmLabel, button.dataset.confirmAria)
  srAnnouncer.textContent = 'Click again to confirm.'
  const timer = window.setTimeout(() => resetConfirm(button), 4000)
  confirmTimers.set(button, timer)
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
    },
    'expired-callback': () => {
      turnstileToken = ''
    },
    'error-callback': () => {
      turnstileToken = ''
    },
  })
}

function resetTurnstile() {
  turnstileToken = ''
  if (window.turnstile && turnstileWidgetId !== null) {
    try {
      window.turnstile.reset(turnstileWidgetId)
    } catch {
      // The next form open renders a fresh widget.
    }
  }
}

async function initTurnstile() {
  if (!turnstileSlot) return
  try {
    const data = await requestJson('/api/config', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    })
    const key = data && typeof data.turnstileSiteKey === 'string' ? data.turnstileSiteKey.trim() : ''
    if (!key) return
    turnstileSiteKey = key
    await loadTurnstileScript()
    renderTurnstile()
  } catch {
    // If the check cannot load, the server still guards new entries.
  }
}

// ---------- Compose form ----------

async function handleComposeSubmit(event) {
  event.preventDefault()
  hideFormError()
  hideDraftHint()

  if (!composeForm.checkValidity()) {
    composeForm.reportValidity()
    return
  }
  if (refreshComposeLanguage()) return

  const formData = new FormData(composeForm)
  const payload = {
    kind: String(formData.get('kind') || ''),
    title: String(formData.get('title') || ''),
    description: String(formData.get('description') || ''),
    country: String(formData.get('country') || ''),
    fixFor: String(formData.get('fixFor') || ''),
    website: String(formData.get('website') || ''),
    turnstileToken,
  }

  if (turnstileSiteKey && !turnstileToken) {
    showFormError('Wait for the bot check to finish, then try again.')
    return
  }

  setComposeBusy(true)
  try {
    const data = await requestJson('/api/posts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Voter-Id': voterId,
      },
      body: JSON.stringify(payload),
    })
    if (!data.post) throw new Error('The inbox sent an unexpected reply. Please try again.')

    const post = data.post
    state.posts = [post, ...state.posts.filter((item) => item.id !== post.id)]
    state.activeKind = KINDS[post.kind] ? post.kind : 'problem'
    const view = currentView()
    view.sort = 'new'
    resetFilters(view)
    view.page = 1
    linkedPostId = post.id
    composeForm.reset()
    resetTurnstile()
    populateFixOptions('')
    syncFixField()
    syncCounters()
    composeDialog.close()
    renderFeed({ animate: 'fade' })
    writeUrl()

    const message = `In the box! Added to ${KINDS[state.activeKind].label}.`
    showToast(message)
    srAnnouncer.textContent = message

    $('#inbox').scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })
    const newCard = findCard(post.id)
    if (newCard) newCard.focus({ preventScroll: true })
  } catch (error) {
    resetTurnstile()
    showFormError(error instanceof Error ? error.message : 'Could not send this. Please try again.')
  } finally {
    setComposeBusy(false)
  }
}

// ---------- Rendering ----------

function summaryStrong(text) {
  const el = document.createElement('strong')
  el.textContent = text
  return el
}

function summarySep() {
  const el = document.createElement('span')
  el.className = 'sep'
  el.textContent = ' · '
  return el
}

const FEED_CONTROLS = [
  searchInput,
  sortSelect,
  ratingFilterSelect,
  placeSelect,
  addedSelect,
  linkedSelect,
]

function setFeedControlsDisabled(disabled) {
  for (const control of FEED_CONTROLS) control.disabled = disabled
}

// Places come from the posts in the current inbox; the chosen place is kept unless it disappears.
function syncPlaceOptions(view) {
  const places = Array.from(
    new Set(
      state.posts
        .filter((post) => post.kind === state.activeKind && post.country)
        .map((post) => post.country)
    )
  ).sort((a, b) => a.localeCompare(b))
  const signature = places.join('\n')
  if (placeSelect.dataset.options !== signature) {
    placeSelect.dataset.options = signature
    const fragment = document.createDocumentFragment()
    const all = document.createElement('option')
    all.value = ''
    all.textContent = 'All places'
    fragment.appendChild(all)
    for (const place of places) {
      const option = document.createElement('option')
      option.value = place
      option.textContent = place
      fragment.appendChild(option)
    }
    placeSelect.replaceChildren(fragment)
  }
  const previous = view.place
  if (view.place && !places.includes(view.place)) view.place = ''
  if (placeSelect.value !== view.place) placeSelect.value = view.place
  return previous !== view.place
}

function syncFilterFields(view) {
  const active = {
    place: view.place !== '',
    rating: view.ratingFilter !== 'all',
    sort: view.sort !== 'new',
    added: view.added !== 'any',
    linked: view.linked !== 'any',
  }
  for (const field of filterFields) {
    field.classList.toggle('is-active', Boolean(active[field.dataset.filter]))
  }
  for (const option of $$('option', linkedSelect)) {
    if (option.value === 'with' || option.value === 'without') {
      option.textContent = linkedFilterLabel(option.value)
    }
  }
}

function syncControls() {
  const view = currentView()
  let urlChanged = false
  if (sortSelect.value !== view.sort) sortSelect.value = view.sort
  if (ratingFilterSelect.value !== view.ratingFilter) ratingFilterSelect.value = view.ratingFilter
  if (addedSelect.value !== view.added) addedSelect.value = view.added
  if (linkedSelect.value !== view.linked) linkedSelect.value = view.linked
  if (!state.loading && !state.error) urlChanged = syncPlaceOptions(view)
  else if (placeSelect.value !== view.place) placeSelect.value = view.place
  if (searchInput.value !== view.query) searchInput.value = view.query
  searchClear.hidden = view.query.trim().length === 0
  searchWrap.classList.toggle('has-value', searchInput.value !== '')
  const placeholder = state.activeKind === 'problem' ? 'Search problems…' : 'Search ideas…'
  if (searchInput.placeholder !== placeholder) searchInput.placeholder = placeholder
  syncFilterFields(view)
  return urlChanged
}

function pageItems(current, count) {
  if (count <= 7) return Array.from({ length: count }, (_, index) => index + 1)
  const pages = Array.from(new Set([1, current - 1, current, current + 1, count]))
    .filter((page) => page >= 1 && page <= count)
    .sort((a, b) => a - b)
  const items = []
  let previous = 0
  for (const page of pages) {
    if (previous && page - previous > 1) items.push('gap')
    items.push(page)
    previous = page
  }
  return items
}

function renderPager(pagination, totalVisible) {
  const { pageCount, current, start, items } = pagination
  if (pageCount <= 1) {
    pagerEl.hidden = true
    return
  }
  pagerEl.hidden = false
  const from = start + 1
  const to = start + items.length
  pagerInfo.textContent = `Page ${current} of ${pageCount} · Showing ${from}–${to} of ${totalVisible}`
  pagerPrev.disabled = current <= 1
  pagerNext.disabled = current >= pageCount
  const fragment = document.createDocumentFragment()
  for (const item of pageItems(current, pageCount)) {
    const cell = document.createElement('li')
    if (item === 'gap') {
      cell.className = 'pager-gap'
      cell.setAttribute('aria-hidden', 'true')
      cell.textContent = '…'
    } else {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'pager-page'
      button.dataset.page = String(item)
      button.textContent = String(item)
      button.setAttribute('aria-label', `Page ${item}${item === current ? ', current page' : ''}`)
      if (item === current) button.setAttribute('aria-current', 'page')
      cell.appendChild(button)
    }
    fragment.appendChild(cell)
  }
  pagerPages.replaceChildren(fragment)
}

// Cards ease in one after another when the page, tab or filter view changes.
function animateCard(card, index, animate) {
  if (!animate || prefersReducedMotion()) return
  const direction = animate === 'next' || animate === 'prev' ? animate : 'fade'
  const className = `page-enter-${direction}`
  card.classList.add('page-enter', className)
  card.style.setProperty('--enter-index', String(Math.min(index, 8)))
  card.addEventListener('animationend', () => card.classList.remove('page-enter', className), {
    once: true,
  })
}

function scrollToInboxTop() {
  inboxEl.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })
}

function onFilterChange() {
  currentView().page = 1
  linkedPostId = ''
  renderFeed({ animate: 'fade' })
  writeUrl()
  announceSummary()
}

function goToPage(page, options = {}) {
  const view = currentView()
  const target = paginate(getVisiblePosts(), page).current
  if (target === view.page) return
  const direction = target > view.page ? 'next' : 'prev'
  view.page = target
  linkedPostId = ''
  renderFeed({ animate: direction })
  writeUrl()
  srAnnouncer.textContent = `${pagerInfo.textContent}. ${feedSummary.textContent}`
  if (options.scroll !== false) scrollToInboxTop()
  if (options.source) {
    const active = $('.pager-page[aria-current="page"]', pagerPages)
    if (options.source.isConnected && !options.source.disabled) {
      options.source.focus({ preventScroll: true })
    } else if (active) {
      active.focus({ preventScroll: true })
    }
  }
}

function renderFeed(options = {}) {
  const view = currentView()
  for (const tab of inboxTabs) {
    tab.setAttribute('aria-pressed', String(tab.dataset.kind === state.activeKind))
  }
  inboxTitle.textContent = state.activeKind === 'problem' ? 'Problems inbox' : 'Ideas inbox'
  const placePruned = syncControls()
  if (placePruned) writeUrl()
  listEl.textContent = ''
  renderTrending()

  if (state.loading) {
    setFeedControlsDisabled(true)
    feedStatus.hidden = false
    errorState.hidden = true
    emptyState.hidden = true
    listEl.hidden = true
    pagerEl.hidden = true
    clearFiltersBtn.hidden = true
    feedSummary.textContent = 'Opening the box…'
    return
  }

  setFeedControlsDisabled(false)

  if (state.error) {
    feedStatus.hidden = true
    errorState.hidden = false
    emptyState.hidden = true
    listEl.hidden = true
    pagerEl.hidden = true
    clearFiltersBtn.hidden = true
    feedSummary.textContent = 'Inbox unavailable'
    errorText.textContent = state.error
    return
  }

  feedStatus.hidden = true
  errorState.hidden = true

  const kindInfo = KINDS[state.activeKind]
  const allVisible = getVisiblePosts()
  const pagination = paginate(allVisible, view.page)
  if (pagination.current !== view.page) {
    view.page = pagination.current
    writeUrl()
  }
  const posts = pagination.items
  const total = state.posts.filter((post) => post.kind === state.activeKind).length

  const query = view.query.trim()
  const filtering = hasActiveFilters(view)
  const narrowed = Boolean(query || filtering)
  const sortLabel = SORT_LABELS[view.sort] || SORT_LABELS.new
  const totalNoun = total === 1 ? kindInfo.one : kindInfo.many
  if (!narrowed) {
    if (total === 0) {
      feedSummary.textContent = `No ${kindInfo.many} yet`
    } else {
      feedSummary.replaceChildren(
        summaryStrong(formatNumber(total)),
        ` ${totalNoun}`,
        summarySep(),
        sortLabel
      )
    }
  } else {
    const parts = []
    if (query) parts.push(`Search: “${query}”`)
    if (view.ratingFilter !== 'all') parts.push(FILTER_LABELS[view.ratingFilter])
    if (view.place) parts.push(`Place: ${view.place}`)
    if (view.added !== 'any') parts.push(`Added: ${ADDED_LABELS[view.added]}`)
    if (view.linked !== 'any') parts.push(linkedFilterLabel(view.linked))
    feedSummary.replaceChildren(
      'Showing ',
      summaryStrong(formatNumber(allVisible.length)),
      ` of ${formatNumber(total)} ${totalNoun}`,
      summarySep(),
      parts.join(' · '),
      summarySep(),
      sortLabel
    )
  }

  if (allVisible.length === 0) {
    emptyState.hidden = false
    listEl.hidden = true
    pagerEl.hidden = true
    clearFiltersBtn.hidden = true
    emptyClearBtn.hidden = !narrowed
    if (total === 0) {
      emptyTitle.textContent = 'This box is empty'
      emptyText.textContent =
        state.activeKind === 'problem'
          ? 'Got a daily annoyance worth fixing? Drop the first problem in here.'
          : 'Got a bright spark? Drop the first idea in here.'
    } else {
      emptyTitle.textContent = 'No matches here'
      emptyText.textContent = query
        ? 'Try another word, loosen a filter, or drop something new in the box.'
        : 'Loosen a filter, or drop something new in the box.'
    }
    return
  }

  emptyState.hidden = true
  listEl.hidden = false
  emptyClearBtn.hidden = true
  clearFiltersBtn.hidden = !narrowed

  const fragment = document.createDocumentFragment()
  posts.forEach((post, index) => {
    const card = buildPostCard(post)
    animateCard(card, index, options.animate)
    fragment.appendChild(card)
  })
  listEl.appendChild(fragment)
  renderPager(pagination, allVisible.length)
}

function buildPostCard(post) {
  const kindInfo = KINDS[post.kind] || KINDS.idea
  const card = postTemplate.content.firstElementChild.cloneNode(true)
  card.dataset.id = post.id
  card.dataset.kind = post.kind

  const isProblem = post.kind === 'problem'
  const pillUse = $('.kind-pill use', card)
  if (pillUse) pillUse.setAttribute('href', isProblem ? '#i-alert' : '#i-bulb')
  $('.kind-label', card).textContent = kindInfo.badge
  $('.sample-tag', card).hidden = !post.isSample
  $('.owner-tag', card).hidden = !post.isOwner
  $('.post-title', card).textContent = post.title
  $('.post-body', card).textContent = post.description
  $('.place-text', card).textContent = post.country
    ? `From ${post.country}`
    : 'From somewhere in the world'

  const timeEl = $('.post-time', card)
  timeEl.dateTime = post.createdAt
  timeEl.textContent = relativeTime(post.createdAt)
  timeEl.title = formatFullDate(post.createdAt)

  const percent = ratingPercent(post)
  const hasScore = percent !== null && percent !== undefined
  const badge = scoreBadge(post, percent)
  const verdictLabelText = isProblem ? 'Severity' : 'Good idea score'
  $('.verdict-label', card).textContent = verdictLabelText
  const badgeEl = $('.lv', card)
  badgeEl.className = `lv ${badge.cls}`
  badgeEl.textContent = badge.label
  $('.verdict-score .num', card).textContent = hasScore ? String(percent) : '—'
  $('.verdict-score .pct', card).hidden = !hasScore
  const meter = $('.meter', card)
  meter.setAttribute('aria-label', verdictLabelText)
  meter.setAttribute('aria-valuenow', String(hasScore ? percent : 0))
  const meterFill = $('.meter-fill', card)
  meterFill.style.width = `${hasScore ? percent : 0}%`
  const verdictSub = $('.verdict-sub', card)
  const scaleWrap = $('.scale-wrap', card)
  const scale = $('.scale', card)
  const ideaVotes = $('.idea-votes', card)

  if (isProblem) {
    scaleWrap.hidden = false
    ideaVotes.hidden = true

    const count = post.severityCount || 0
    let summary
    if (count === 0) {
      summary = 'No ratings yet — be the first.'
    } else {
      summary = `${formatNumber(count)} ${count === 1 ? 'rating' : 'ratings'} so far`
      if (post.userRating) summary += ` · You rated ${post.userRating}/5`
    }
    verdictSub.textContent = summary

    for (const value of [1, 2, 3, 4, 5]) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'scale-btn'
      button.dataset.value = String(value)
      button.textContent = String(value)
      button.setAttribute('aria-pressed', String(post.userRating === value))
      button.setAttribute('aria-label', `${value} out of 5: ${SCALE_LABELS[value]}`)
      button.title = `${value} — ${SCALE_LABELS[value]}`
      scale.appendChild(button)
    }
  } else {
    scaleWrap.hidden = true
    ideaVotes.hidden = false

    const good = post.goodCount || 0
    const notGood = post.notGoodCount || 0
    const total = good + notGood

    let summary
    if (total === 0) {
      summary = 'No votes yet — be the first.'
    } else {
      summary = `${formatNumber(total)} ${total === 1 ? 'vote' : 'votes'} so far`
      if (post.userRating === 1) summary += ' · You voted good idea'
      else if (post.userRating === 0) summary += ' · You voted not for me'
    }
    verdictSub.textContent = summary

    for (const button of $$('.vote-btn', ideaVotes)) {
      const voteValue = Number(button.dataset.vote)
      button.setAttribute('aria-pressed', String(post.userRating === voteValue))
    }
  }

  const meTooBtn = $('.metoo-btn', card)
  if (post.kind === 'problem') {
    const count = post.meTooCount || 0
    meTooBtn.hidden = false
    $('.metoo-label', meTooBtn).textContent = post.userMeToo ? 'Me too ✓' : 'Me too'
    $('.metoo-count', meTooBtn).textContent = formatNumber(count)
    meTooBtn.setAttribute('aria-pressed', String(Boolean(post.userMeToo)))
    meTooBtn.setAttribute(
      'aria-label',
      `Me too. ${formatNumber(count)} ${count === 1 ? 'person has' : 'people have'} this problem.`
    )
  } else {
    meTooBtn.hidden = true
  }

  const fixList = $('.fix-list', card)
  const fixBtn = $('.fix-btn', card)
  const metaNote = $('.meta-note', card)
  if (isProblem) {
    fixBtn.hidden = false
    fixBtn.dataset.problemId = post.id
    const fixes = state.posts
      .filter((item) => item.kind === 'idea' && item.fixFor === post.id)
      .sort(byNewest)
    if (fixes.length) {
      metaNote.hidden = false
      $('.meta-note-text', metaNote).textContent = `${formatNumber(fixes.length)} linked ${
        fixes.length === 1 ? 'fix' : 'fixes'
      }`
    }
    const expanded = state.expandedFixes.has(post.id)
    const visibleFixes = expanded ? fixes : fixes.slice(0, FIX_EXPAND_LIMIT)
    for (const fix of visibleFixes) {
      fixList.appendChild(
        makeFixChip({
          text: fix.title,
          targetId: fix.id,
          ariaLabel: `Open fix idea: ${fix.title}`,
          iconName: 'wrench',
        })
      )
    }
    if (fixes.length > FIX_EXPAND_LIMIT) {
      const hiddenCount = fixes.length - FIX_EXPAND_LIMIT
      const noun = hiddenCount === 1 ? 'fix' : 'fixes'
      if (expanded) {
        fixList.appendChild(
          makeFixChip({
            text: 'Show fewer fixes',
            targetId: post.id,
            ariaLabel: 'Show fewer fixes',
            action: 'collapse-fixes',
            iconName: 'chevron-up',
            more: true,
          })
        )
      } else {
        fixList.appendChild(
          makeFixChip({
            text: `${hiddenCount} more ${noun}`,
            targetId: post.id,
            ariaLabel: `Show ${hiddenCount} more ${noun}`,
            action: 'expand-fixes',
            iconName: 'chevron-down',
            more: true,
          })
        )
      }
    }
  } else {
    fixBtn.hidden = true
    if (post.fixFor) {
      const problem = state.posts.find((item) => item.id === post.fixFor && item.kind === 'problem')
      if (problem) {
        fixList.appendChild(
          makeFixChip({
            text: problem.title,
            lead: 'Fixes',
            targetId: problem.id,
            ariaLabel: `Open problem: ${problem.title}`,
            iconName: 'jump',
          })
        )
      }
    }
  }

  const linkBtn = $('.link-btn', card)
  linkBtn.classList.remove('is-copied')
  linkBtn.setAttribute('aria-label', `Copy link to this ${kindInfo.one}`)

  const reportBtn = $('.report-btn', card)
  const reported = state.reported.has(post.id)
  resetConfirm(reportBtn)
  reportBtn.hidden = Boolean(post.isOwner)
  reportBtn.disabled = reported
  reportBtn.dataset.idleLabel = reported ? 'Reported' : 'Report'
  reportBtn.dataset.confirmLabel = 'Really report?'
  reportBtn.dataset.idleAria = reported ? 'You reported this post' : `Report this ${kindInfo.one}`
  reportBtn.dataset.confirmAria = 'Click again to confirm the report'
  $('.report-label', reportBtn).textContent = reported ? 'Reported' : 'Report'
  reportBtn.setAttribute(
    'aria-label',
    reported ? 'You reported this post' : `Report this ${kindInfo.one}`
  )

  return card
}

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use')
  use.setAttribute('href', `#i-${name}`)
  svg.appendChild(use)
  return svg
}

function scoreBadge(post, percent) {
  if (percent === null || percent === undefined) {
    return { label: post.kind === 'problem' ? 'Not rated' : 'No votes', cls: 'lv-none' }
  }
  if (post.kind === 'problem') {
    if (percent < 20) return { label: 'Mild', cls: 'lv-low' }
    if (percent < 40) return { label: 'Low', cls: 'lv-low' }
    if (percent < 60) return { label: 'Moderate', cls: 'lv-moderate' }
    if (percent < 80) return { label: 'High', cls: 'lv-high' }
    return { label: 'Extreme', cls: 'lv-severe' }
  }
  if (percent >= 60) return { label: 'Good idea', cls: 'lv-strong' }
  if (percent >= 40) return { label: 'Mixed', cls: 'lv-mixed' }
  return { label: 'Not yet', cls: 'lv-low' }
}

function makeFixChip({ text, targetId, ariaLabel, action = '', iconName = 'wrench', more = false, lead = '' }) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = more ? 'fix-chip is-more' : 'fix-chip'
  button.dataset.targetId = targetId
  if (action) button.dataset.action = action
  button.setAttribute('aria-label', ariaLabel)
  button.appendChild(icon(iconName))
  if (lead) {
    const leadEl = document.createElement('span')
    leadEl.className = 'chip-lead'
    leadEl.textContent = lead
    button.appendChild(leadEl)
  }
  const textEl = document.createElement('span')
  textEl.className = 'chip-text'
  textEl.textContent = text
  button.appendChild(textEl)
  return button
}

function renderTrending() {
  renderTrendGroup('problem', trendProblemsEl, trendProblemsEmpty)
  renderTrendGroup('idea', trendIdeasEl, trendIdeasEmpty)
}

function renderTrendGroup(kind, listEl, emptyEl) {
  listEl.textContent = ''

  if (state.loading) {
    emptyEl.textContent = "Checking what's hot…"
    emptyEl.hidden = false
    return
  }
  if (state.error) {
    emptyEl.textContent = 'Trending is unavailable right now.'
    emptyEl.hidden = false
    return
  }

  const posts = getTrending(kind)
  if (posts.length === 0) {
    emptyEl.textContent =
      kind === 'problem'
        ? "Nothing's hot yet. Rate a problem and start the spark."
        : "Nothing's hot yet. Vote on an idea and start the spark."
    emptyEl.hidden = false
    return
  }

  emptyEl.hidden = true

  posts.forEach((post, index) => {
    const item = document.createElement('li')
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'trend-item'
    button.dataset.id = post.id
    button.dataset.kind = post.kind

    const rank = document.createElement('span')
    rank.className = 'trend-rank'
    rank.textContent = String(index + 1)
    rank.setAttribute('aria-hidden', 'true')

    const body = document.createElement('span')
    body.className = 'trend-body'

    const title = document.createElement('span')
    title.className = 'trend-title'
    title.textContent = post.title

    const meta = document.createElement('span')
    meta.className = 'trend-meta'
    const rawPercent = ratingPercent(post)
    const hasScore = rawPercent !== null && rawPercent !== undefined
    const percent = hasScore ? rawPercent : 0
    const votes = post.recentVotes || 0
    const scoreText = document.createElement('span')
    scoreText.textContent =
      kind === 'problem'
        ? `${hasScore ? `${percent}%` : '—'} severity`
        : `${hasScore ? `${percent}%` : '—'} good`
    const voteText = document.createElement('span')
    voteText.textContent = `${formatNumber(votes)} ${votes === 1 ? 'vote' : 'votes'} this week`
    meta.append(scoreText, voteText)

    const bar = document.createElement('span')
    bar.className = 'trend-bar'
    bar.setAttribute('aria-hidden', 'true')
    const fill = document.createElement('span')
    fill.style.width = `${percent}%`
    bar.appendChild(fill)

    body.append(title, meta, bar)
    button.append(rank, body)
    item.appendChild(button)
    listEl.appendChild(item)
  })
}

function openPost(post, options = {}) {
  state.activeKind = post.kind
  const view = currentView()
  const visibleHere = matchesFilters(post)
  if (!options.initial || !visibleHere) {
    resetFilters(view)
  }
  if (options.top) view.sort = 'top'
  linkedPostId = post.id
  view.page = pageForPost(post)
  renderFeed()
  writeUrl()

  const card = findCard(post.id)
  if (!card) return
  card.scrollIntoView({
    behavior: options.initial || prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'start',
  })
  card.classList.add('is-picked')
  window.setTimeout(() => card.classList.remove('is-picked'), 1300)
  card.focus({ preventScroll: true })
}

function findCard(id) {
  return Array.from(listEl.children).find((card) => card.dataset.id === id) || null
}

function setCardBusy(card, busy) {
  for (const button of $$('button', card)) {
    if (busy) {
      if (!button.disabled) {
        button.dataset.busyDisabled = '1'
        button.disabled = true
      }
    } else if (button.dataset.busyDisabled) {
      delete button.dataset.busyDisabled
      button.disabled = false
    }
  }
  card.setAttribute('aria-busy', String(busy))
}

function focusAfterRemoval() {
  if (!listEl.hidden) {
    const first = listEl.querySelector('.post')
    if (first) {
      first.focus({ preventScroll: true })
      return
    }
  }
  feedSummary.focus({ preventScroll: true })
}

function announceSummary(prefix = '') {
  srAnnouncer.textContent = `${prefix}${feedSummary.textContent}`
}

function clearFilters() {
  const view = currentView()
  resetFilters(view)
  view.page = 1
  linkedPostId = ''
  renderFeed({ animate: 'fade' })
  writeUrl()
  searchInput.focus()
  srAnnouncer.textContent = 'Search and filters cleared.'
}

// ---------- Sparks, counters and random picks ----------

function prefersReducedMotion() {
  return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
}

function burst(button) {
  if (!button || prefersReducedMotion()) return
  const colors = ['#2f6ea8', '#c4d166', '#7c872b', '#8cc1f0']
  for (let index = 0; index < 8; index += 1) {
    const spark = document.createElement('span')
    spark.className = 'spark'
    spark.setAttribute('aria-hidden', 'true')
    const angle = (Math.PI * 2 * index) / 8 + Math.random() * 0.5
    const distance = 24 + Math.random() * 18
    spark.style.setProperty('--dx', `${Math.cos(angle) * distance}px`)
    spark.style.setProperty('--dy', `${Math.sin(angle) * distance}px`)
    spark.style.setProperty('--rot', `${Math.round(Math.random() * 160 - 80)}deg`)
    spark.style.background = colors[index % colors.length]
    button.appendChild(spark)
    spark.addEventListener('animationend', () => spark.remove(), { once: true })
    window.setTimeout(() => spark.remove(), 900)
  }
}

function updateCounter(input, counter, max) {
  const used = Array.from(input.value).length
  counter.textContent = `${used}/${max}`
  counter.classList.toggle('is-near', used >= max * 0.9)
}

function syncCounters() {
  updateCounter(titleInput, titleCount, 100)
  updateCounter(descriptionInput, descriptionCount, 800)
}

function surpriseMe(button) {
  let kind = state.activeKind
  let pool = state.posts.filter((post) => post.kind === kind)
  let note = "Here's a random one from this box."

  if (pool.length === 0) {
    const otherKind = kind === 'problem' ? 'idea' : 'problem'
    const otherPool = state.posts.filter((post) => post.kind === otherKind)
    if (otherPool.length === 0) {
      showToast('The box is empty. Drop something in first.')
      return
    }
    kind = otherKind
    pool = otherPool
    note = `Nothing in ${KINDS[state.activeKind].label} yet. Here's one from ${KINDS[kind].label}.`
  }

  const post = pool[Math.floor(Math.random() * pool.length)]
  state.activeKind = kind
  const view = currentView()
  resetFilters(view)
  linkedPostId = post.id
  view.page = pageForPost(post)
  renderFeed()
  writeUrl()

  const card = findCard(post.id)
  if (!card) return
  burst(button)
  card.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' })
  card.classList.add('is-picked')
  window.setTimeout(() => card.classList.remove('is-picked'), 1300)
  card.focus({ preventScroll: true })
  showToast(note)
}

// ---------- Small helpers ----------

function relativeTime(iso) {
  const date = new Date(iso)
  const then = date.getTime()
  if (Number.isNaN(then)) return ''
  const seconds = Math.round((then - Date.now()) / 1000)
  const abs = Math.abs(seconds)
  if (abs < 45) return 'Just now'

  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), 'minute')
  if (abs < 86400) return rtf.format(Math.round(seconds / 3600), 'hour')
  if (abs < 604800) return rtf.format(Math.round(seconds / 86400), 'day')

  const now = new Date()
  const options = { month: 'short', day: 'numeric' }
  if (now.getFullYear() !== date.getFullYear()) options.year = 'numeric'
  return new Intl.DateTimeFormat('en', options).format(date)
}

function formatFullDate(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  try {
    return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
  } catch {
    return ''
  }
}

let toastTimer = 0
function showToast(message) {
  toast.textContent = message
  toast.classList.add('is-visible')
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 3400)
}

// ---------- Compose dialog ----------

function populateFixOptions(selectedId = '') {
  const problems = state.posts.filter((post) => post.kind === 'problem').sort(byNewest)
  fixSelect.textContent = ''
  const none = document.createElement('option')
  none.value = ''
  none.textContent = 'Not linked to a problem'
  fixSelect.appendChild(none)
  for (const problem of problems) {
    const option = document.createElement('option')
    option.value = problem.id
    option.textContent = problem.title
    fixSelect.appendChild(option)
  }
  fixSelect.value = problems.some((problem) => problem.id === selectedId) ? selectedId : ''
}

function syncFixField() {
  const checked = composeForm.querySelector('input[name="kind"]:checked')
  const isIdea = Boolean(checked && checked.value === 'idea')
  fixField.hidden = !isIdea
  if (!isIdea) fixSelect.value = ''
}

function openCompose(kind, options = {}) {
  composeForm.reset()
  hideFormError()
  hideDraftHint()
  syncCounters()
  const chosen = KINDS[kind] ? kind : 'problem'
  const radio = composeForm.querySelector(`input[name="kind"][value="${chosen}"]`)
  if (radio) radio.checked = true
  populateFixOptions(chosen === 'idea' ? options.fixFor || '' : '')
  syncFixField()
  refreshComposeLanguage()
  resetTurnstile()
  renderTurnstile()
  composeDialog.showModal()
  document.body.classList.add('modal-open')
  window.requestAnimationFrame(() => titleInput.focus())
}

function showFormError(message) {
  formError.textContent = message
  formError.hidden = false
}

function hideFormError() {
  formError.hidden = true
  formError.textContent = ''
}

let draftHintTimer = 0

function isComposeDirty() {
  return Boolean(
    titleInput.value.trim() || descriptionInput.value.trim() || countryInput.value.trim()
  )
}

function hideDraftHint() {
  window.clearTimeout(draftHintTimer)
  draftHintTimer = 0
  draftHint.hidden = true
  composeDialog.classList.remove('nudge')
}

function showDraftHint() {
  draftHint.hidden = false
  window.clearTimeout(draftHintTimer)
  draftHintTimer = window.setTimeout(() => {
    draftHint.hidden = true
  }, 5000)
  composeDialog.classList.remove('nudge')
  // Restart the small shake animation each time the hint is triggered.
  void composeDialog.offsetWidth
  composeDialog.classList.add('nudge')
}

let composeBusy = false
let composeBlocked = false

function refreshComposeLanguage() {
  let blocked = false
  for (const field of [titleInput, descriptionInput, countryInput]) {
    const bad = Boolean(detectAbuse(field.value))
    if (bad) {
      field.setAttribute('aria-invalid', 'true')
      blocked = true
    } else {
      field.removeAttribute('aria-invalid')
    }
  }
  composeBlocked = blocked
  composeSubmit.disabled = composeBusy || composeBlocked
  if (blocked) {
    showFormError('Please remove rude, vulgar or abusive words. Keep entries respectful.')
  } else {
    hideFormError()
  }
  return blocked
}

function setComposeBusy(busy) {
  composeBusy = busy
  composeSubmit.disabled = busy || composeBlocked
  $('.submit-label', composeSubmit).textContent = busy ? 'Sending…' : 'Drop it in'
}

// ---------- Theme ----------

function currentTheme() {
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
  const label = `Switch to ${nextTheme === 'dark' ? 'light' : 'dark'} mode`
  themeToggle.setAttribute('aria-label', label)
  themeToggle.title = label
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', nextTheme === 'dark' ? '#0e1b2a' : '#e8f1f9')
}

function initTheme() {
  let saved = ''
  try {
    saved = window.localStorage.getItem(THEME_KEY) || ''
  } catch {
    saved = ''
  }
  if (saved !== 'dark' && saved !== 'light') {
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
    saved = prefersDark ? 'dark' : 'light'
  }
  applyTheme(saved, false)
}

// ---------- Events ----------

function bindEvents() {
  for (const tab of inboxTabs) {
    tab.addEventListener('click', () => {
      const kind = tab.dataset.kind
      if (!KINDS[kind] || state.activeKind === kind) return
      state.activeKind = kind
      currentView().page = 1
      linkedPostId = ''
      renderFeed({ animate: 'fade' })
      writeUrl()
      announceSummary(`${KINDS[kind].label} inbox. `)
    })
  }

  sortSelect.addEventListener('change', () => {
    currentView().sort = SORT_VALUES.has(sortSelect.value) ? sortSelect.value : 'new'
    onFilterChange()
  })

  ratingFilterSelect.addEventListener('change', () => {
    currentView().ratingFilter = FILTER_VALUES.has(ratingFilterSelect.value)
      ? ratingFilterSelect.value
      : 'all'
    onFilterChange()
  })

  placeSelect.addEventListener('change', () => {
    currentView().place = placeSelect.value.slice(0, 80)
    onFilterChange()
  })

  addedSelect.addEventListener('change', () => {
    currentView().added = ADDED_VALUES.has(addedSelect.value) ? addedSelect.value : 'any'
    onFilterChange()
  })

  linkedSelect.addEventListener('change', () => {
    currentView().linked = LINKED_VALUES.has(linkedSelect.value) ? linkedSelect.value : 'any'
    onFilterChange()
  })

  pagerEl.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('button') : null
    if (!button || !pagerEl.contains(button) || button.disabled) return
    const view = currentView()
    if (button === pagerPrev) goToPage(view.page - 1, { source: button })
    else if (button === pagerNext) goToPage(view.page + 1, { source: button })
    else if (button.dataset.page) goToPage(Number(button.dataset.page), { source: button })
  })

  for (const button of $$('[data-open-compose]')) {
    button.addEventListener('click', () => openCompose(state.activeKind))
  }

  for (const button of $$('[data-close-compose]')) {
    button.addEventListener('click', () => composeDialog.close())
  }

  composeDialog.addEventListener('click', (event) => {
    if (event.target !== composeDialog) return
    if (isComposeDirty()) {
      showDraftHint()
      return
    }
    composeDialog.close()
  })

  composeDialog.addEventListener('cancel', (event) => {
    if (isComposeDirty()) {
      event.preventDefault()
      showDraftHint()
    }
  })

  composeDialog.addEventListener('animationend', (event) => {
    if (event.animationName === 'dialog-nudge') composeDialog.classList.remove('nudge')
  })

  composeDialog.addEventListener('close', () => {
    document.body.classList.remove('modal-open')
    hideDraftHint()
  })

  composeForm.addEventListener('submit', handleComposeSubmit)
  composeForm.addEventListener('input', () => {
    hideDraftHint()
    refreshComposeLanguage()
  })
  composeForm.addEventListener('change', hideDraftHint)
  retryBtn.addEventListener('click', loadPosts)
  shuffleBtn.addEventListener('click', () => surpriseMe(shuffleBtn))
  titleInput.addEventListener('input', syncCounters)
  descriptionInput.addEventListener('input', syncCounters)
  emptyClearBtn.addEventListener('click', clearFilters)
  clearFiltersBtn.addEventListener('click', clearFilters)

  const toTopBtn = $('#to-top')
  if (toTopBtn) {
    toTopBtn.addEventListener('click', () => {
      const keyboard = toTopBtn.matches(':focus-visible')
      window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
      if (keyboard) $('.brand')?.focus({ preventScroll: true })
    })
  }

  for (const radio of $$('input[name="kind"]', composeForm)) {
    radio.addEventListener('change', syncFixField)
  }

  searchInput.addEventListener('input', () => {
    const view = currentView()
    view.query = searchInput.value
    view.page = 1
    linkedPostId = ''
    renderFeed()
    writeUrl()
  })

  searchInput.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !searchInput.value) return
    event.preventDefault()
    const view = currentView()
    view.query = ''
    view.page = 1
    searchInput.value = ''
    linkedPostId = ''
    renderFeed()
    writeUrl()
  })

  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) {
      return
    }
    if (composeDialog.open || searchInput.disabled) return
    const target = event.target
    const tag = target && target.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (target && target.isContentEditable)) {
      return
    }
    event.preventDefault()
    searchInput.focus()
    if (searchInput.select) searchInput.select()
  })

  searchClear.addEventListener('click', () => {
    const view = currentView()
    view.query = ''
    view.page = 1
    searchInput.value = ''
    linkedPostId = ''
    renderFeed()
    writeUrl()
    searchInput.focus()
  })

  themeToggle.addEventListener('click', () => {
    applyTheme(currentTheme() === 'dark' ? 'light' : 'dark', true)
  })

  listEl.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('button') : null
    if (!target || !listEl.contains(target)) return

    if (target.classList.contains('fix-chip')) {
      const action = target.dataset.action
      if (action === 'expand-fixes' || action === 'collapse-fixes') {
        const problemId = target.dataset.targetId
        const expanding = action === 'expand-fixes'
        if (expanding) state.expandedFixes.add(problemId)
        else state.expandedFixes.delete(problemId)
        renderFeed()
        const card = findCard(problemId)
        const wantedAction = expanding ? 'collapse-fixes' : 'expand-fixes'
        const focusTarget = card
          ? Array.from(card.querySelectorAll('.fix-chip')).find(
              (chip) => chip.dataset.action === wantedAction
            )
          : null
        if (focusTarget) focusTarget.focus({ preventScroll: true })
        else if (card) card.focus({ preventScroll: true })
        return
      }
      const linked = state.posts.find((item) => item.id === target.dataset.targetId)
      if (linked) openPost(linked)
      return
    }

    const card = target.closest('.post')
    if (!card) return
    const post = state.posts.find((item) => item.id === card.dataset.id)
    if (!post) return

    if (target.classList.contains('vote-btn')) {
      const value = Number(target.dataset.vote)
      if (value === 0 || value === 1) {
        ratePost(post, post.userRating === value ? null : value)
      }
    } else if (target.classList.contains('scale-btn')) {
      const value = Number(target.dataset.value)
      if (Number.isInteger(value)) ratePost(post, post.userRating === value ? null : value)
    } else if (target.classList.contains('metoo-btn')) {
      toggleMeToo(post)
    } else if (target.classList.contains('link-btn')) {
      copyPostLink(post, target)
    } else if (target.classList.contains('report-btn')) {
      if (!target.disabled) confirmClick(target, () => reportPostCard(post, target))
    } else if (target.classList.contains('fix-btn')) {
      openCompose('idea', { fixFor: post.id })
    }
  })

  trendingEl.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('.trend-item') : null
    if (!target) return
    const post = state.posts.find((item) => item.id === target.dataset.id)
    if (post) openPost(post, { top: true })
  })

  window.addEventListener('popstate', () => {
    readUrl()
    const linked = linkedPostId ? state.posts.find((post) => post.id === linkedPostId) : null
    if (linked) openPost(linked, { initial: true })
    else renderFeed({ animate: 'fade' })
  })
}

readUrl()
loadReported()
syncControls()
syncCounters()
initTheme()
bindEvents()
initSectionGlow(prefersReducedMotion)
initTurnstile()
loadPosts()
