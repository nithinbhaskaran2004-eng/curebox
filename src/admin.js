import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/space-grotesk'
import '@fontsource/space-mono/400.css'
import '@fontsource/space-mono/700.css'
import './style.css'
import './admin.css'
import { prefersReducedMotion, initThemeToggle } from './page-common.js'

initThemeToggle()

const SVG_NS = 'http://www.w3.org/2000/svg'
const PAGE_SIZE = 20
const VIEWS = new Set(['overview', 'reports', 'posts', 'feedback', 'activity'])
const FEEDBACK_LABELS = {
  general: 'General note',
  idea: 'Site idea',
  bug: 'Something broke',
  praise: 'Kind words',
}
const ACTION_META = {
  login: { label: 'Signed in', icon: 'i-shield', tone: 'ok' },
  logout: { label: 'Signed out', icon: 'i-logout', tone: 'muted' },
  post_update: { label: 'Edited an entry', icon: 'i-pencil', tone: 'denim' },
  post_hide: { label: 'Hid an entry', icon: 'i-eye-off', tone: 'warn' },
  post_unhide: { label: 'Showed an entry', icon: 'i-eye', tone: 'ok' },
  post_delete: { label: 'Deleted an entry', icon: 'i-trash', tone: 'danger' },
  reports_clear: { label: 'Cleared reports', icon: 'i-flag', tone: 'denim' },
  feedback_read: { label: 'Marked feedback read', icon: 'i-check', tone: 'ok' },
  feedback_unread: { label: 'Marked feedback unread', icon: 'i-mail', tone: 'warn' },
  feedback_delete: { label: 'Deleted feedback', icon: 'i-trash', tone: 'danger' },
}

const $ = (selector, root = document) => root.querySelector(selector)
const byId = (id) => document.getElementById(id)

const els = {
  boot: byId('admin-boot'),
  loginView: byId('login-view'),
  loginForm: byId('login-form'),
  loginPassword: byId('admin-password'),
  loginError: byId('login-error'),
  loginSubmit: byId('login-submit'),
  loginSubmitLabel: $('#login-submit .submit-label'),
  passwordToggle: byId('password-toggle'),
  dashboardView: byId('dashboard-view'),
  logoutBtn: byId('logout-btn'),
  refreshBtn: byId('refresh-btn'),
  tabs: Array.from(document.querySelectorAll('.admin-tab')),
  panels: Array.from(document.querySelectorAll('.admin-panel')),
  tabsNav: $('.admin-tabs'),
  overviewStatus: byId('overview-status'),
  overviewStats: byId('overview-stats'),
  overviewReported: byId('overview-reported'),
  overviewFeedback: byId('overview-feedback'),
  overviewActivity: byId('overview-activity'),
  tabReportsCount: byId('tab-reports-count'),
  tabFeedbackCount: byId('tab-feedback-count'),
  reportsStatus: byId('reports-status'),
  reportsList: byId('reports-list'),
  postsForm: byId('posts-filters'),
  postsSearch: byId('posts-search'),
  postsKind: byId('posts-kind'),
  postsStatusSelect: byId('posts-status'),
  postsSource: byId('posts-source'),
  postsSort: byId('posts-sort'),
  postsReset: byId('posts-reset'),
  postsSummary: byId('posts-summary'),
  postsStatusBox: byId('posts-status-box'),
  postsList: byId('posts-list'),
  feedbackForm: byId('feedback-filters'),
  feedbackSearch: byId('feedback-search'),
  feedbackStatusSelect: byId('feedback-status'),
  feedbackCategory: byId('feedback-category'),
  feedbackSort: byId('feedback-sort'),
  feedbackReset: byId('feedback-reset'),
  feedbackSummary: byId('feedback-summary'),
  feedbackStatusBox: byId('feedback-status-box'),
  feedbackList: byId('feedback-list'),
  activityStatus: byId('activity-status'),
  activityList: byId('activity-list'),
  pagers: {
    reports: {
      pager: byId('reports-pager'),
      info: byId('reports-info'),
      prev: byId('reports-prev'),
      next: byId('reports-next'),
    },
    posts: {
      pager: byId('posts-pager'),
      info: byId('posts-info'),
      prev: byId('posts-prev'),
      next: byId('posts-next'),
    },
    feedback: {
      pager: byId('feedback-pager'),
      info: byId('feedback-info'),
      prev: byId('feedback-prev'),
      next: byId('feedback-next'),
    },
    activity: {
      pager: byId('activity-pager'),
      info: byId('activity-info'),
      prev: byId('activity-prev'),
      next: byId('activity-next'),
    },
  },
  editDialog: byId('edit-dialog'),
  editForm: byId('edit-form'),
  editClose: byId('edit-close'),
  editCancel: byId('edit-cancel'),
  editTitleInput: byId('edit-post-title'),
  editDescInput: byId('edit-post-description'),
  editCountryInput: byId('edit-post-country'),
  editTitleCount: byId('edit-title-count'),
  editDescCount: byId('edit-desc-count'),
  editError: byId('edit-error'),
  editSave: byId('edit-save'),
  confirmDialog: byId('confirm-dialog'),
  confirmTitle: byId('confirm-title'),
  confirmMessage: byId('confirm-message'),
  confirmIcon: byId('confirm-icon'),
  confirmCancel: byId('confirm-cancel'),
  confirmAccept: byId('confirm-accept'),
  toast: byId('toast'),
  srAnnouncer: byId('sr-announcer'),
}

function emptyList() {
  return { items: [], offset: 0, total: 0, hasMore: false }
}

const state = {
  view: 'overview',
  authenticated: false,
  loadSeq: { overview: 0, reports: 0, posts: 0, feedback: 0, activity: 0 },
  reports: emptyList(),
  posts: emptyList(),
  feedback: emptyList(),
  activity: emptyList(),
  editingId: null,
  confirmResolve: null,
  expiryTimer: 0,
}

let toastTimer = 0
let loginBusy = false
let postsSearchTimer = 0
let feedbackSearchTimer = 0

// ---------- Small DOM helpers ----------

function el(tag, className = '', text = '') {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== '') node.textContent = text
  return node
}

function icon(name, className = '') {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  if (className) svg.setAttribute('class', className)
  const use = document.createElementNS(SVG_NS, 'use')
  use.setAttribute('href', `#${name}`)
  svg.append(use)
  return svg
}

function clearNode(node) {
  node.replaceChildren()
}

function pill(text, kind) {
  return el('span', `admin-pill admin-pill-${kind}`, text)
}

function kindLabel(kind) {
  return kind === 'problem' ? 'Problem' : 'Idea'
}

function shortId(id) {
  const raw = String(id || '')
  return raw.length > 10 ? `${raw.slice(0, 8)}…` : raw
}

function plural(count, singular, pluralForm = `${singular}s`) {
  return Number(count) === 1 ? singular : pluralForm
}

const numberFormatter = new Intl.NumberFormat()
const dateFormatter = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})
const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})
const relativeFormatter =
  typeof Intl.RelativeTimeFormat === 'function'
    ? new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
    : null

function formatNumber(value) {
  const number = Number(value)
  return numberFormatter.format(Number.isFinite(number) ? number : 0)
}

function parseDate(iso) {
  if (!iso) return null
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : date
}

function formatDate(iso) {
  const date = parseDate(iso)
  return date ? dateFormatter.format(date) : 'Unknown date'
}

function formatDateTime(iso) {
  const date = parseDate(iso)
  return date ? dateTimeFormatter.format(date) : 'Unknown date'
}

function relativeTime(iso) {
  const date = parseDate(iso)
  if (!date) return 'Unknown'
  const diff = date.getTime() - Date.now()
  const abs = Math.abs(diff)
  if (abs < 45_000) return 'just now'
  if (relativeFormatter) {
    const units = [
      ['year', 31_536_000_000],
      ['month', 2_592_000_000],
      ['week', 604_800_000],
      ['day', 86_400_000],
      ['hour', 3_600_000],
      ['minute', 60_000],
    ]
    for (const [unit, ms] of units) {
      if (abs >= ms) return relativeFormatter.format(Math.round(diff / ms), unit)
    }
  }
  return formatDate(iso)
}

function excerpt(value, max = 96) {
  const flat = String(value || '').replace(/\s+/g, ' ').trim()
  if (!flat) return ''
  const chars = Array.from(flat)
  return chars.length > max ? `${chars.slice(0, max - 1).join('').trimEnd()}…` : flat
}

function actionLabel(action) {
  const text = String(action || 'action').replace(/_/g, ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function readHashView() {
  const raw = location.hash.replace(/^#/, '').toLowerCase()
  return VIEWS.has(raw) ? raw : null
}

function scrollToTabs() {
  if (!els.tabsNav) return
  const top = els.tabsNav.getBoundingClientRect().top + window.scrollY - 82
  window.scrollTo({ top: Math.max(0, top), behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
}

function scrollToPanel(view) {
  const panel = els.panels.find((item) => item.dataset.panel === view)
  if (!panel) return
  const top = panel.getBoundingClientRect().top + window.scrollY - 82
  window.scrollTo({ top: Math.max(0, top), behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
}

// ---------- API and notifications ----------

class ApiError extends Error {
  constructor(message, status = 0) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

async function requestJson(url, options = {}) {
  let response
  try {
    response = await fetch(url, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...options,
      headers: {
        Accept: 'application/json',
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
    })
  } catch {
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0)
  }
  let data = null
  try {
    data = await response.json()
  } catch {
    // Non-JSON replies fall through to the status checks below.
  }
  if (!response.ok) {
    let message =
      data && typeof data.error === 'string' ? data.error : 'Something went wrong. Please try again.'
    if (response.status === 429) {
      const retryAfter = Math.ceil(Number(response.headers.get('retry-after')))
      if (Number.isFinite(retryAfter) && retryAfter > 0) {
        message = `Too many requests. Try again in ${retryAfter} second${retryAfter === 1 ? '' : 's'}.`
      }
    } else if (response.status === 401) {
      message =
        data && typeof data.error === 'string' && data.error ? data.error : 'Sign in to continue.'
    }
    throw new ApiError(message, response.status)
  }
  if (data === null) {
    throw new ApiError('The server sent an unexpected reply. Please try again.', response.status)
  }
  return data
}

function notify(message, tone = 'ok') {
  if (!els.toast) return
  els.toast.textContent = message
  els.toast.classList.toggle('is-error', tone === 'error')
  els.toast.classList.add('is-visible')
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(
    () => {
      els.toast.classList.remove('is-visible')
      els.toast.classList.remove('is-error')
    },
    tone === 'error' ? 4600 : 3200
  )
  if (els.srAnnouncer) els.srAnnouncer.textContent = message
}

function showStatus(node, message, { tone = 'loading', onRetry = null } = {}) {
  if (!node) return
  node.replaceChildren()
  node.hidden = false
  node.classList.toggle('is-error', tone === 'error')
  node.setAttribute('role', tone === 'error' ? 'alert' : 'status')
  if (tone === 'loading') {
    const spinner = el('span', 'spinner')
    spinner.setAttribute('aria-hidden', 'true')
    node.append(spinner)
  }
  node.append(el('span', 'admin-state-text', message))
  if (onRetry) {
    const retry = el('button', 'btn btn-ghost admin-small-btn', 'Try again')
    retry.type = 'button'
    retry.addEventListener('click', onRetry)
    node.append(retry)
  }
}

function hideStatus(node) {
  if (!node) return
  node.hidden = true
  node.replaceChildren()
  node.classList.remove('is-error')
}

function emptyBlock({ iconName = 'i-spark', title, message, actionLabel = '', onAction = null }) {
  const wrap = el('div', 'admin-empty')
  const iconWrap = el('span', 'admin-empty-icon')
  iconWrap.append(icon(iconName))
  wrap.append(iconWrap, el('h3', '', title), el('p', '', message))
  if (actionLabel && onAction) {
    const button = el('button', 'btn btn-ghost admin-small-btn', actionLabel)
    button.type = 'button'
    button.addEventListener('click', onAction)
    wrap.append(button)
  }
  return wrap
}

function statusButton(label, { action, id, iconName, danger = false, title = '' }) {
  const button = el(
    'button',
    `btn btn-ghost admin-small-btn admin-action${danger ? ' admin-action-danger' : ''}`
  )
  button.type = 'button'
  if (action) button.dataset.action = action
  if (id) button.dataset.id = id
  if (title) button.title = title
  if (iconName) button.append(icon(iconName))
  button.append(el('span', '', label))
  return button
}

function boardLink(id) {
  const link = el('a', 'btn btn-ghost admin-small-btn admin-action')
  link.href = `/?post=${encodeURIComponent(id)}`
  link.target = '_blank'
  link.rel = 'noopener'
  link.title = 'Open this entry on the public board in a new tab'
  link.append(icon('i-arrow-right'), el('span', '', 'View'))
  return link
}

async function runBusy(button, task) {
  if (button) {
    if (button.disabled) return
    button.disabled = true
    button.classList.add('is-busy')
    button.setAttribute('aria-busy', 'true')
  }
  try {
    await task()
  } catch (error) {
    if (error && error.status === 401) {
      handleUnauthorized()
      return
    }
    notify(error && error.message ? error.message : 'Something went wrong. Please try again.', 'error')
  } finally {
    if (button) {
      button.disabled = false
      button.classList.remove('is-busy')
      button.removeAttribute('aria-busy')
    }
  }
}

// ---------- Auth and view switching ----------

function setLoginError(message = '') {
  els.loginError.textContent = message
  els.loginError.hidden = !message
}

function resetPasswordVisibility() {
  els.loginPassword.type = 'password'
  els.passwordToggle.classList.remove('is-visible')
  els.passwordToggle.setAttribute('aria-label', 'Show password')
  els.passwordToggle.title = 'Show password'
}

function setLoginPending(pending) {
  loginBusy = pending
  els.loginSubmit.disabled = pending
  els.loginPassword.disabled = pending
  els.loginSubmit.classList.toggle('is-busy', pending)
  els.loginSubmitLabel.textContent = pending ? 'Checking…' : 'Enter admin'
}

function invalidateRequests() {
  for (const key of Object.keys(state.loadSeq)) state.loadSeq[key] += 1
}

function syncModalClass() {
  const anyOpen = els.editDialog.open || els.confirmDialog.open
  document.body.classList.toggle('modal-open', anyOpen)
}

function closeDialogs() {
  if (state.confirmResolve) {
    const resolve = state.confirmResolve
    state.confirmResolve = null
    resolve(false)
  }
  if (els.confirmDialog.open) els.confirmDialog.close()
  else els.confirmDialog.removeAttribute('open')
  if (els.editDialog.open) els.editDialog.close()
  else els.editDialog.removeAttribute('open')
  state.editingId = null
  syncModalClass()
}

function clearAdminData() {
  state.reports = emptyList()
  state.posts = emptyList()
  state.feedback = emptyList()
  state.activity = emptyList()
  for (const node of [
    els.overviewStats,
    els.overviewReported,
    els.overviewFeedback,
    els.overviewActivity,
    els.reportsList,
    els.postsList,
    els.feedbackList,
    els.activityList,
  ]) {
    clearNode(node)
  }
  for (const node of [
    els.overviewStatus,
    els.reportsStatus,
    els.postsStatusBox,
    els.feedbackStatusBox,
    els.activityStatus,
  ]) {
    hideStatus(node)
  }
  for (const refs of Object.values(els.pagers)) {
    refs.pager.hidden = true
    refs.info.textContent = ''
    refs.prev.disabled = true
    refs.next.disabled = true
  }
  els.postsSummary.textContent = ''
  els.feedbackSummary.textContent = ''
  els.tabReportsCount.hidden = true
  els.tabReportsCount.textContent = '0'
  els.tabFeedbackCount.hidden = true
  els.tabFeedbackCount.textContent = '0'
  els.postsForm.reset()
  els.feedbackForm.reset()
  els.editForm.reset()
  els.editTitleCount.textContent = '0/100'
  els.editDescCount.textContent = '0/800'
  els.editError.hidden = true
  els.editError.textContent = ''
}

function showLogin(message = '') {
  window.clearTimeout(state.expiryTimer)
  state.authenticated = false
  invalidateRequests()
  closeDialogs()
  clearAdminData()
  els.boot.hidden = true
  els.dashboardView.hidden = true
  els.logoutBtn.hidden = true
  els.loginView.hidden = false
  document.title = 'Admin — Curebox'
  setLoginError(message)
  resetPasswordVisibility()
  els.loginPassword.value = ''
  setLoginPending(false)
  window.setTimeout(() => {
    if (!els.loginView.hidden) els.loginPassword.focus({ preventScroll: false })
  }, 0)
}

function handleUnauthorized(message = 'Your admin session has ended. Sign in again.') {
  if (!state.authenticated && !els.loginView.hidden) {
    setLoginError(message)
    return
  }
  showLogin(message)
}

function scheduleExpiry(expiresAt) {
  window.clearTimeout(state.expiryTimer)
  const when = Date.parse(expiresAt || '')
  if (!Number.isFinite(when)) return
  const delay = when - Date.now()
  if (delay <= 0) {
    handleUnauthorized()
    return
  }
  if (delay < 2_147_000_000) {
    state.expiryTimer = window.setTimeout(() => {
      if (state.authenticated) handleUnauthorized()
    }, delay + 1000)
  }
}

function showDashboard(expiresAt = null) {
  state.authenticated = true
  els.boot.hidden = true
  els.loginView.hidden = true
  els.dashboardView.hidden = false
  els.logoutBtn.hidden = false
  setLoginError('')
  resetPasswordVisibility()
  els.loginPassword.value = ''
  setLoginPending(false)
  scheduleExpiry(expiresAt)
  const hashView = readHashView()
  state.view = hashView || 'overview'
  activateView(state.view, { updateHash: false })
  if (state.view !== 'overview') loadOverview({ background: true })
}

async function checkSession() {
  try {
    const data = await requestJson('/api/admin/session')
    if (data.authenticated) showDashboard(data.expiresAt)
    else showLogin()
  } catch (error) {
    if (error && error.status === 0) showLogin(error.message)
    else showLogin('Could not check your admin session. Try signing in again.')
  }
}

function activateView(view, { updateHash = true } = {}) {
  if (!VIEWS.has(view) || !state.authenticated) return
  state.view = view
  for (const tab of els.tabs) {
    if (tab.dataset.view === view) tab.setAttribute('aria-current', 'page')
    else tab.removeAttribute('aria-current')
  }
  for (const panel of els.panels) {
    panel.hidden = panel.dataset.panel !== view
  }
  if (updateHash) {
    const next = `${location.pathname}${location.search}${view === 'overview' ? '' : `#${view}`}`
    if (`${location.pathname}${location.search}${location.hash}` !== next) {
      window.history.replaceState(window.history.state, '', next)
    }
  }
  loadView(view)
}

function loadView(view) {
  if (view === 'overview') return loadOverview()
  if (view === 'reports') return loadReports()
  if (view === 'posts') return loadPosts()
  if (view === 'feedback') return loadFeedback()
  if (view === 'activity') return loadActivity()
  return Promise.resolve()
}

async function refreshActive() {
  const tasks = [loadView(state.view)]
  if (state.view !== 'overview') tasks.push(loadOverview({ background: true }))
  await Promise.allSettled(tasks)
}

// ---------- Overview ----------

function normalizeList(data, fallbackOffset) {
  const items = Array.isArray(data && data.items) ? data.items : []
  const pagination = data && data.pagination && typeof data.pagination === 'object' ? data.pagination : {}
  const offset = Number(pagination.offset)
  const total = Number(pagination.total)
  return {
    items,
    offset: Number.isFinite(offset) ? offset : fallbackOffset,
    total: Number.isFinite(total) ? total : items.length,
    hasMore: Boolean(pagination.hasMore),
  }
}

async function loadOverview({ background = false } = {}) {
  const seq = ++state.loadSeq.overview
  if (!background) showStatus(els.overviewStatus, 'Loading the overview…')
  try {
    const data = await requestJson('/api/admin/overview')
    if (seq !== state.loadSeq.overview || !state.authenticated) return
    renderOverview(data)
    hideStatus(els.overviewStatus)
  } catch (error) {
    if (!state.authenticated) return
    if (error && error.status === 401) {
      handleUnauthorized()
      return
    }
    if (seq !== state.loadSeq.overview || background) return
    showStatus(els.overviewStatus, error.message, {
      tone: 'error',
      onRetry: () => loadOverview(),
    })
  }
}

function miniRow({ jump = '', title, meta = '', side = '', sideTone = '', iconName = '', when = '', whenTitle = '' }) {
  const row = el(jump ? 'button' : 'div', `admin-mini-row${jump ? '' : ' is-static'}`)
  if (jump) {
    row.type = 'button'
    row.dataset.jump = jump
  }
  if (iconName) {
    const iconWrap = el('span', 'admin-mini-icon')
    iconWrap.append(icon(iconName))
    row.append(iconWrap)
  }
  const main = el('span', 'admin-mini-main')
  main.append(el('span', 'admin-mini-title', title))
  if (meta) main.append(el('span', 'admin-mini-meta', meta))
  row.append(main)
  if (side || when) {
    const right = el('span', 'admin-mini-side')
    if (side) right.append(el('span', `admin-mini-stat${sideTone ? ` is-${sideTone}` : ''}`, side))
    if (when) {
      const time = el('span', 'admin-mini-when', when)
      if (whenTitle) time.title = whenTitle
      right.append(time)
    }
    row.append(right)
  }
  if (jump) {
    const arrow = el('span', 'admin-mini-arrow')
    arrow.append(icon('i-arrow-right'))
    row.append(arrow)
  }
  return row
}

function renderOverview(data) {
  const c = data.counts || {}
  const counts = {
    posts: Number(c.posts) || 0,
    problems: Number(c.problems) || 0,
    ideas: Number(c.ideas) || 0,
    visiblePosts: Number(c.visiblePosts) || 0,
    hiddenPosts: Number(c.hiddenPosts) || 0,
    samplePosts: Number(c.samplePosts) || 0,
    customPosts: Number(c.customPosts) || 0,
    reports: Number(c.reports) || 0,
    reportedPosts: Number(c.reportedPosts) || 0,
    feedback: Number(c.feedback) || 0,
    unreadFeedback: Number(c.unreadFeedback) || 0,
    ratings: Number(c.ratings) || 0,
    meToos: Number(c.meToos) || 0,
    recentVotes: Number(c.recentVotes) || 0,
  }
  const topReported = Array.isArray(data.topReported) ? data.topReported : []
  const unreadFeedback = Array.isArray(data.unreadFeedback) ? data.unreadFeedback : []
  const recentActivity = Array.isArray(data.recentActivity) ? data.recentActivity : []

  els.tabReportsCount.hidden = counts.reportedPosts === 0
  els.tabReportsCount.textContent = formatNumber(counts.reportedPosts)
  els.tabReportsCount.title = `${formatNumber(counts.reportedPosts)} flagged ${plural(counts.reportedPosts, 'entry', 'entries')}`
  els.tabFeedbackCount.hidden = counts.unreadFeedback === 0
  els.tabFeedbackCount.textContent = formatNumber(counts.unreadFeedback)
  els.tabFeedbackCount.title = `${formatNumber(counts.unreadFeedback)} unread ${plural(counts.unreadFeedback, 'note')}`

  const cards = [
    {
      label: 'Total entries',
      value: counts.posts,
      note: `${formatNumber(counts.visiblePosts)} visible · ${formatNumber(counts.hiddenPosts)} hidden`,
      iconName: 'i-list',
      tone: 'denim',
    },
    {
      label: 'Problems',
      value: counts.problems,
      note: `${formatNumber(counts.ideas)} ideas · ${formatNumber(counts.samplePosts)} samples`,
      iconName: 'i-alert',
      tone: 'denim',
    },
    {
      label: 'Reports open',
      value: counts.reports,
      note: `${formatNumber(counts.reportedPosts)} flagged ${plural(counts.reportedPosts, 'entry', 'entries')}`,
      iconName: 'i-flag',
      tone: counts.reports > 0 ? 'amber' : 'muted',
    },
    {
      label: 'Unread feedback',
      value: counts.unreadFeedback,
      note: `${formatNumber(counts.feedback)} ${plural(counts.feedback, 'note')} in total`,
      iconName: 'i-mail',
      tone: counts.unreadFeedback > 0 ? 'pistachio' : 'muted',
    },
    {
      label: 'Ratings',
      value: counts.ratings,
      note: `${formatNumber(counts.recentVotes)} in the last 7 days`,
      iconName: 'i-chart',
      tone: 'denim',
    },
    {
      label: 'Me toos',
      value: counts.meToos,
      note: `${formatNumber(counts.customPosts)} visitor ${plural(counts.customPosts, 'entry', 'entries')}`,
      iconName: 'i-spark',
      tone: 'idea',
    },
  ]
  clearNode(els.overviewStats)
  for (const card of cards) {
    const article = el('article', 'admin-stat-card')
    const iconWrap = el('span', `admin-stat-icon tone-${card.tone}`)
    iconWrap.append(icon(card.iconName))
    const body = el('div', 'admin-stat-body')
    body.append(
      el('p', 'admin-stat-label', card.label),
      el('p', 'admin-stat-value', formatNumber(card.value)),
      el('p', 'admin-stat-note', card.note)
    )
    article.append(iconWrap, body)
    els.overviewStats.append(article)
  }

  clearNode(els.overviewReported)
  if (!topReported.length) {
    els.overviewReported.append(el('p', 'admin-mini-empty', 'No reported entries right now. The board is clear.'))
  } else {
    for (const item of topReported) {
      els.overviewReported.append(
        miniRow({
          jump: 'reports',
          iconName: 'i-flag',
          title: item.title || 'Untitled entry',
          meta: `${kindLabel(item.kind)} · Last report ${relativeTime(item.lastReportedAt)}`,
          side: `${formatNumber(item.reportCount)} ${plural(item.reportCount, 'report')}`,
          sideTone: 'danger',
        })
      )
    }
  }

  clearNode(els.overviewFeedback)
  if (!unreadFeedback.length) {
    els.overviewFeedback.append(el('p', 'admin-mini-empty', 'No unread notes. The private inbox is tidy.'))
  } else {
    for (const item of unreadFeedback) {
      els.overviewFeedback.append(
        miniRow({
          jump: 'feedback',
          iconName: 'i-mail',
          title: excerpt(item.message, 92) || 'Empty note',
          meta: `${item.name || 'Anonymous'} · ${FEEDBACK_LABELS[item.category] || 'General note'} · ${relativeTime(item.createdAt)}`,
          side: 'Unread',
        })
      )
    }
  }

  clearNode(els.overviewActivity)
  if (!recentActivity.length) {
    els.overviewActivity.append(el('p', 'admin-mini-empty', 'No admin activity yet. Actions you take here will be logged.'))
  } else {
    for (const item of recentActivity) {
      const meta = ACTION_META[item.action] || {
        label: actionLabel(item.action),
        icon: 'i-clock',
        tone: 'muted',
      }
      const detail = item.detail && item.detail !== meta.label ? item.detail : ''
      els.overviewActivity.append(
        miniRow({
          iconName: meta.icon,
          title: meta.label,
          meta: detail || 'No extra details',
          when: relativeTime(item.createdAt),
          whenTitle: formatDateTime(item.createdAt),
        })
      )
    }
  }
}

// ---------- Shared pager ----------

function updatePager(name, list) {
  const refs = els.pagers[name]
  if (!refs) return
  const total = Number(list.total) || 0
  const shown = list.items.length
  if (total <= PAGE_SIZE || (shown === 0 && total === 0)) {
    refs.pager.hidden = true
    refs.info.textContent = ''
    refs.prev.disabled = true
    refs.next.disabled = true
    return
  }
  const from = shown ? list.offset + 1 : 0
  const to = list.offset + shown
  const page = Math.floor(list.offset / PAGE_SIZE) + 1
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  refs.info.textContent = `Showing ${formatNumber(from)}–${formatNumber(to)} of ${formatNumber(total)} · Page ${formatNumber(page)} of ${formatNumber(pages)}`
  refs.pager.hidden = false
  refs.prev.disabled = list.offset <= 0
  refs.next.disabled = !list.hasMore || page >= pages
}

// ---------- Reports ----------

async function loadReports() {
  const seq = ++state.loadSeq.reports
  showStatus(els.reportsStatus, 'Loading reports…')
  try {
    const params = new URLSearchParams({
      limit: String(PAGE_SIZE),
      offset: String(state.reports.offset),
    })
    const data = await requestJson(`/api/admin/reports?${params.toString()}`)
    if (seq !== state.loadSeq.reports || !state.authenticated) return
    const list = normalizeList(data, state.reports.offset)
    if (list.offset > 0 && (list.total === 0 || list.items.length === 0)) {
      const nextOffset =
        list.total > 0 ? Math.max(0, Math.floor((list.total - 1) / PAGE_SIZE) * PAGE_SIZE) : 0
      if (nextOffset !== list.offset) {
        state.reports.offset = nextOffset
        return await loadReports()
      }
    }
    state.reports = list
    renderReports()
    hideStatus(els.reportsStatus)
  } catch (error) {
    if (!state.authenticated) return
    if (error && error.status === 401) {
      handleUnauthorized()
      return
    }
    if (seq !== state.loadSeq.reports) return
    showStatus(els.reportsStatus, error.message, {
      tone: 'error',
      onRetry: () => loadReports(),
    })
  }
}

function buildReportItem(item) {
  const article = el(
    'article',
    `admin-item admin-item--${item.kind}${item.isHidden ? ' is-hidden-post' : ''}`
  )
  article.dataset.id = item.id

  const main = el('div', 'admin-item-main')
  const top = el('div', 'admin-item-top')
  top.append(pill(kindLabel(item.kind), item.kind === 'problem' ? 'problem' : 'idea'))
  if (item.isSample) top.append(pill('Sample', 'sample'))
  if (item.isHidden) top.append(pill('Hidden', 'hidden'))
  top.append(el('span', 'admin-item-id', `#${shortId(item.id)}`))
  const reportedAt = item.lastReportedAt || item.createdAt
  const date = el('span', 'admin-item-date', `Last report ${relativeTime(reportedAt)}`)
  date.title = formatDateTime(reportedAt)
  top.append(date)
  main.append(top, el('h3', 'admin-item-title', item.title || 'Untitled entry'))
  main.append(el('p', 'admin-item-desc', item.description || ''))

  const meta = el('div', 'admin-item-meta')
  const reportStat = el('span', 'admin-meta-strong')
  reportStat.append(
    icon('i-flag'),
    document.createTextNode(`${formatNumber(item.reportCount)} ${plural(item.reportCount, 'report')}`)
  )
  meta.append(reportStat)
  meta.append(el('span', '', `First report ${formatDate(item.firstReportedAt)}`))
  if (item.country) meta.append(el('span', '', `Place: ${item.country}`))
  const voteText = `${formatNumber(item.voteCount)} ${plural(item.voteCount, 'vote')}${
    item.scorePercent !== null && item.scorePercent !== undefined ? ` · ${item.scorePercent}%` : ''
  }`
  meta.append(el('span', '', voteText))
  main.append(meta)

  const actions = el('div', 'admin-item-actions')
  if (!item.isHidden) actions.append(boardLink(item.id))
  actions.append(
    statusButton(item.isHidden ? 'Show' : 'Hide', {
      action: 'toggle-visibility',
      id: item.id,
      iconName: item.isHidden ? 'i-eye' : 'i-eye-off',
      title: item.isHidden ? 'Show this entry on the public board' : 'Hide this entry from the public board',
    })
  )
  actions.append(
    statusButton('Clear reports', {
      action: 'clear-reports',
      id: item.id,
      iconName: 'i-check',
      title: 'Remove reports without hiding the entry',
    })
  )
  actions.append(
    statusButton('Delete', {
      action: 'delete-post',
      id: item.id,
      iconName: 'i-trash',
      danger: true,
      title: 'Delete this entry permanently',
    })
  )
  article.append(main, actions)
  return article
}

function renderReports() {
  clearNode(els.reportsList)
  if (!state.reports.items.length) {
    els.reportsList.append(
      emptyBlock({
        iconName: 'i-flag',
        title: 'Nothing reported',
        message:
          'When a visitor flags an entry, it will wait for you here. Reports never hide anything on their own.',
      })
    )
    updatePager('reports', state.reports)
    return
  }
  const fragment = document.createDocumentFragment()
  for (const item of state.reports.items) fragment.append(buildReportItem(item))
  els.reportsList.append(fragment)
  updatePager('reports', state.reports)
}

// ---------- Posts ----------

function readPostsFilters() {
  return {
    q: els.postsSearch.value.trim(),
    kind: els.postsKind.value,
    status: els.postsStatusSelect.value,
    source: els.postsSource.value,
    sort: els.postsSort.value,
  }
}

function hasActivePostFilters() {
  const filters = readPostsFilters()
  return Boolean(
    filters.q ||
      filters.kind ||
      filters.status ||
      filters.source ||
      filters.sort !== 'new'
  )
}

async function loadPosts() {
  const seq = ++state.loadSeq.posts
  showStatus(els.postsStatusBox, 'Loading entries…')
  try {
    const params = new URLSearchParams({
      limit: String(PAGE_SIZE),
      offset: String(state.posts.offset),
    })
    for (const [key, value] of Object.entries(readPostsFilters())) {
      if (value) params.set(key, value)
    }
    const data = await requestJson(`/api/admin/posts?${params.toString()}`)
    if (seq !== state.loadSeq.posts || !state.authenticated) return
    const list = normalizeList(data, state.posts.offset)
    if (list.offset > 0 && (list.total === 0 || list.items.length === 0)) {
      const nextOffset =
        list.total > 0 ? Math.max(0, Math.floor((list.total - 1) / PAGE_SIZE) * PAGE_SIZE) : 0
      if (nextOffset !== list.offset) {
        state.posts.offset = nextOffset
        return await loadPosts()
      }
    }
    state.posts = list
    els.postsSummary.textContent = `${formatNumber(list.total)} ${plural(list.total, 'entry', 'entries')} found`
    renderPosts()
    hideStatus(els.postsStatusBox)
  } catch (error) {
    if (!state.authenticated) return
    if (error && error.status === 401) {
      handleUnauthorized()
      return
    }
    if (seq !== state.loadSeq.posts) return
    showStatus(els.postsStatusBox, error.message, {
      tone: 'error',
      onRetry: () => loadPosts(),
    })
  }
}

function buildPostItem(item) {
  const article = el(
    'article',
    `admin-item admin-item--${item.kind}${item.isHidden ? ' is-hidden-post' : ''}`
  )
  article.dataset.id = item.id

  const main = el('div', 'admin-item-main')
  const top = el('div', 'admin-item-top')
  top.append(pill(kindLabel(item.kind), item.kind === 'problem' ? 'problem' : 'idea'))
  top.append(pill(item.isSample ? 'Sample' : 'Visitor', item.isSample ? 'sample' : 'custom'))
  if (item.isHidden) top.append(pill('Hidden', 'hidden'))
  top.append(el('span', 'admin-item-id', `#${shortId(item.id)}`))
  const added = el('span', 'admin-item-date', `Added ${formatDate(item.createdAt)}`)
  added.title = formatDateTime(item.createdAt)
  top.append(added)
  main.append(top, el('h3', 'admin-item-title', item.title || 'Untitled entry'))
  main.append(el('p', 'admin-item-desc', item.description || ''))

  const meta = el('div', 'admin-item-meta')
  if (item.reportCount > 0) {
    const reportStat = el('span', 'admin-meta-strong')
    reportStat.append(
      icon('i-flag'),
      document.createTextNode(`${formatNumber(item.reportCount)} ${plural(item.reportCount, 'report')}`)
    )
    meta.append(reportStat)
  } else {
    meta.append(el('span', '', 'No reports'))
  }
  const voteText = `${formatNumber(item.voteCount)} ${plural(item.voteCount, 'vote')}${
    item.scorePercent !== null && item.scorePercent !== undefined ? ` · ${item.scorePercent}%` : ''
  }`
  meta.append(el('span', '', voteText))
  if (item.country) meta.append(el('span', '', `Place: ${item.country}`))
  if (item.isHidden) meta.append(el('span', 'admin-meta-hidden', 'Hidden from the board'))
  main.append(meta)

  const actions = el('div', 'admin-item-actions')
  if (!item.isHidden) actions.append(boardLink(item.id))
  actions.append(
    statusButton('Edit', {
      action: 'edit-post',
      id: item.id,
      iconName: 'i-pencil',
      title: 'Edit this entry',
    })
  )
  actions.append(
    statusButton(item.isHidden ? 'Show' : 'Hide', {
      action: 'toggle-visibility',
      id: item.id,
      iconName: item.isHidden ? 'i-eye' : 'i-eye-off',
      title: item.isHidden ? 'Show this entry on the public board' : 'Hide this entry from the public board',
    })
  )
  if (item.reportCount > 0) {
    actions.append(
      statusButton('Clear reports', {
        action: 'clear-reports',
        id: item.id,
        iconName: 'i-check',
        title: 'Remove reports without hiding the entry',
      })
    )
  }
  actions.append(
    statusButton('Delete', {
      action: 'delete-post',
      id: item.id,
      iconName: 'i-trash',
      danger: true,
      title: 'Delete this entry permanently',
    })
  )
  article.append(main, actions)
  return article
}

function renderPosts() {
  clearNode(els.postsList)
  if (!state.posts.items.length) {
    const filtered = hasActivePostFilters()
    els.postsList.append(
      emptyBlock({
        iconName: filtered ? 'i-search' : 'i-list',
        title: filtered ? 'No entries match those filters' : 'No entries yet',
        message: filtered
          ? 'Try a different search or clear the filters to see every entry.'
          : 'Problems and ideas from the public board will appear here once they are posted.',
        actionLabel: filtered ? 'Clear filters' : '',
        onAction: () => {
          els.postsForm.reset()
          state.posts.offset = 0
          loadPosts()
        },
      })
    )
    updatePager('posts', state.posts)
    return
  }
  const fragment = document.createDocumentFragment()
  for (const item of state.posts.items) fragment.append(buildPostItem(item))
  els.postsList.append(fragment)
  updatePager('posts', state.posts)
}

// ---------- Feedback ----------

function readFeedbackFilters() {
  return {
    q: els.feedbackSearch.value.trim(),
    status: els.feedbackStatusSelect.value,
    category: els.feedbackCategory.value,
    sort: els.feedbackSort.value,
  }
}

function hasActiveFeedbackFilters() {
  const filters = readFeedbackFilters()
  return Boolean(filters.q || filters.status || filters.category || filters.sort !== 'new')
}

async function loadFeedback() {
  const seq = ++state.loadSeq.feedback
  showStatus(els.feedbackStatusBox, 'Loading feedback…')
  try {
    const params = new URLSearchParams({
      limit: String(PAGE_SIZE),
      offset: String(state.feedback.offset),
    })
    for (const [key, value] of Object.entries(readFeedbackFilters())) {
      if (value) params.set(key, value)
    }
    const data = await requestJson(`/api/admin/feedback?${params.toString()}`)
    if (seq !== state.loadSeq.feedback || !state.authenticated) return
    const list = normalizeList(data, state.feedback.offset)
    if (list.offset > 0 && (list.total === 0 || list.items.length === 0)) {
      const nextOffset =
        list.total > 0 ? Math.max(0, Math.floor((list.total - 1) / PAGE_SIZE) * PAGE_SIZE) : 0
      if (nextOffset !== list.offset) {
        state.feedback.offset = nextOffset
        return await loadFeedback()
      }
    }
    state.feedback = list
    els.feedbackSummary.textContent = `${formatNumber(list.total)} ${plural(list.total, 'note')} found`
    renderFeedback()
    hideStatus(els.feedbackStatusBox)
  } catch (error) {
    if (!state.authenticated) return
    if (error && error.status === 401) {
      handleUnauthorized()
      return
    }
    if (seq !== state.loadSeq.feedback) return
    showStatus(els.feedbackStatusBox, error.message, {
      tone: 'error',
      onRetry: () => loadFeedback(),
    })
  }
}

function buildFeedbackItem(item) {
  const article = el('article', `admin-item admin-feedback-item${item.isRead ? '' : ' is-unread'}`)
  article.dataset.id = item.id

  const main = el('div', 'admin-item-main')
  const top = el('div', 'admin-item-top')
  top.append(pill(FEEDBACK_LABELS[item.category] || 'General note', 'category'))
  top.append(pill(item.isRead ? 'Read' : 'Unread', item.isRead ? 'read' : 'unread'))
  const date = el('span', 'admin-item-date', relativeTime(item.createdAt))
  date.title = formatDateTime(item.createdAt)
  top.append(date)
  main.append(top, el('h3', 'admin-item-title', item.name || 'Anonymous'))

  const contact = el('p', 'admin-feedback-contact')
  if (item.email) {
    contact.append(document.createTextNode('Reply to '))
    const link = el('a', '', item.email)
    link.href = `mailto:${item.email}`
    contact.append(link)
  } else {
    contact.textContent = 'No email left'
  }
  main.append(contact, el('p', 'admin-feedback-message', item.message || ''))

  const actions = el('div', 'admin-item-actions')
  if (item.email) {
    const reply = el('a', 'btn btn-ghost admin-small-btn admin-action')
    reply.href = `mailto:${item.email}`
    reply.append(icon('i-mail'), el('span', '', 'Reply'))
    actions.append(reply)
  }
  actions.append(
    statusButton(item.isRead ? 'Mark unread' : 'Mark read', {
      action: 'toggle-read',
      id: item.id,
      iconName: item.isRead ? 'i-mail' : 'i-check',
    })
  )
  actions.append(
    statusButton('Delete', {
      action: 'delete-feedback',
      id: item.id,
      iconName: 'i-trash',
      danger: true,
      title: 'Delete this feedback note permanently',
    })
  )
  article.append(main, actions)
  return article
}

function renderFeedback() {
  clearNode(els.feedbackList)
  if (!state.feedback.items.length) {
    const filtered = hasActiveFeedbackFilters()
    els.feedbackList.append(
      emptyBlock({
        iconName: filtered ? 'i-search' : 'i-mail',
        title: filtered ? 'No notes match those filters' : 'The inbox is empty',
        message: filtered
          ? 'Try a different search or clear the filters to see every note.'
          : 'Notes sent from the public Feedback page will land here privately.',
        actionLabel: filtered ? 'Clear filters' : '',
        onAction: () => {
          els.feedbackForm.reset()
          state.feedback.offset = 0
          loadFeedback()
        },
      })
    )
    updatePager('feedback', state.feedback)
    return
  }
  const fragment = document.createDocumentFragment()
  for (const item of state.feedback.items) fragment.append(buildFeedbackItem(item))
  els.feedbackList.append(fragment)
  updatePager('feedback', state.feedback)
}

// ---------- Activity ----------

async function loadActivity() {
  const seq = ++state.loadSeq.activity
  showStatus(els.activityStatus, 'Loading activity…')
  try {
    const params = new URLSearchParams({
      limit: String(PAGE_SIZE),
      offset: String(state.activity.offset),
    })
    const data = await requestJson(`/api/admin/activity?${params.toString()}`)
    if (seq !== state.loadSeq.activity || !state.authenticated) return
    const list = normalizeList(data, state.activity.offset)
    if (list.offset > 0 && (list.total === 0 || list.items.length === 0)) {
      const nextOffset =
        list.total > 0 ? Math.max(0, Math.floor((list.total - 1) / PAGE_SIZE) * PAGE_SIZE) : 0
      if (nextOffset !== list.offset) {
        state.activity.offset = nextOffset
        return await loadActivity()
      }
    }
    state.activity = list
    renderActivity()
    hideStatus(els.activityStatus)
  } catch (error) {
    if (!state.authenticated) return
    if (error && error.status === 401) {
      handleUnauthorized()
      return
    }
    if (seq !== state.loadSeq.activity) return
    showStatus(els.activityStatus, error.message, {
      tone: 'error',
      onRetry: () => loadActivity(),
    })
  }
}

function renderActivity() {
  clearNode(els.activityList)
  if (!state.activity.items.length) {
    els.activityList.append(
      emptyBlock({
        iconName: 'i-clock',
        title: 'Nothing logged yet',
        message: 'Admin actions like signing in, hiding entries and handling reports will show up here.',
      })
    )
    updatePager('activity', state.activity)
    return
  }
  const fragment = document.createDocumentFragment()
  for (const item of state.activity.items) {
    const meta = ACTION_META[item.action] || {
      label: actionLabel(item.action),
      icon: 'i-clock',
      tone: 'muted',
    }
    const card = el('article', 'admin-activity-item')
    const iconWrap = el('span', `admin-activity-icon tone-${meta.tone}`)
    iconWrap.append(icon(meta.icon))
    const main = el('div', 'admin-activity-main')
    const head = el('div', 'admin-activity-head')
    head.append(el('span', 'admin-activity-label', meta.label))
    const when = el('span', 'admin-item-date', relativeTime(item.createdAt))
    when.title = formatDateTime(item.createdAt)
    head.append(when)
    main.append(head)
    const detail = item.detail && item.detail !== meta.label ? item.detail : ''
    if (detail) main.append(el('p', 'admin-activity-detail', detail))
    const target =
      item.targetType && item.targetType !== 'admin'
        ? `${item.targetType}${item.targetId ? ` · ${shortId(item.targetId)}` : ''}`
        : ''
    if (target) main.append(el('p', 'admin-activity-meta', target))
    card.append(iconWrap, main)
    fragment.append(card)
  }
  els.activityList.append(fragment)
  updatePager('activity', state.activity)
}

// ---------- Confirm and edit dialogs ----------

function resolveConfirm(value) {
  const resolve = state.confirmResolve
  state.confirmResolve = null
  if (els.confirmDialog.open) els.confirmDialog.close()
  else els.confirmDialog.removeAttribute('open')
  syncModalClass()
  if (resolve) resolve(value)
}

function askConfirm({ title, message, confirmLabel = 'Confirm', tone = 'danger' }) {
  if (state.confirmResolve) resolveConfirm(false)
  els.confirmTitle.textContent = title
  els.confirmMessage.textContent = message
  els.confirmAccept.textContent = confirmLabel
  els.confirmAccept.classList.toggle('btn-danger', tone === 'danger')
  els.confirmAccept.classList.toggle('btn-primary', tone !== 'danger')
  els.confirmIcon.classList.toggle('is-normal', tone !== 'danger')
  const use = els.confirmIcon.querySelector('use')
  if (use) use.setAttribute('href', tone === 'danger' ? '#i-alert' : '#i-flag')
  return new Promise((resolve) => {
    state.confirmResolve = resolve
    if (typeof els.confirmDialog.showModal === 'function') els.confirmDialog.showModal()
    else els.confirmDialog.setAttribute('open', '')
    syncModalClass()
  })
}

function updateEditCounts() {
  const titleLength = Array.from(els.editTitleInput.value).length
  const descLength = Array.from(els.editDescInput.value).length
  els.editTitleCount.textContent = `${titleLength}/100`
  els.editDescCount.textContent = `${descLength}/800`
}

function showEditError(message) {
  els.editError.textContent = message
  els.editError.hidden = !message
}

function setEditSaving(saving) {
  els.editSave.disabled = saving
  els.editSave.textContent = saving ? 'Saving…' : 'Save changes'
  els.editSave.setAttribute('aria-busy', saving ? 'true' : 'false')
}

function openEdit(item) {
  if (!item) return
  if (els.editDialog.open) return
  state.editingId = item.id
  els.editTitleInput.value = item.title || ''
  els.editDescInput.value = item.description || ''
  els.editCountryInput.value = item.country || ''
  updateEditCounts()
  showEditError('')
  setEditSaving(false)
  if (typeof els.editDialog.showModal === 'function') els.editDialog.showModal()
  else els.editDialog.setAttribute('open', '')
  syncModalClass()
  els.editTitleInput.focus()
  els.editTitleInput.setSelectionRange(els.editTitleInput.value.length, els.editTitleInput.value.length)
}

function closeEditDialog() {
  if (els.editDialog.open) els.editDialog.close()
  else els.editDialog.removeAttribute('open')
  state.editingId = null
  syncModalClass()
}

async function submitEdit(event) {
  event.preventDefault()
  if (!state.editingId || els.editSave.disabled) return
  showEditError('')
  const title = els.editTitleInput.value.trim()
  const description = els.editDescInput.value.trim()
  const country = els.editCountryInput.value.trim()
  const titleLength = Array.from(title).length
  const descLength = Array.from(description).length
  const countryLength = Array.from(country).length
  if (titleLength < 5 || titleLength > 100) {
    showEditError('Add a title with 5 to 100 characters.')
    els.editTitleInput.focus()
    return
  }
  if (descLength < 15 || descLength > 800) {
    showEditError('Add a description with 15 to 800 characters.')
    els.editDescInput.focus()
    return
  }
  if (countryLength > 60) {
    showEditError('Keep the place name under 60 characters.')
    els.editCountryInput.focus()
    return
  }
  const postId = state.editingId
  setEditSaving(true)
  try {
    await requestJson(`/api/admin/posts/${encodeURIComponent(postId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ title, description, country }),
    })
    closeEditDialog()
    notify('Entry updated.')
    await refreshActive()
  } catch (error) {
    if (error && error.status === 401) {
      handleUnauthorized()
      return
    }
    showEditError(error && error.message ? error.message : 'Could not save the entry. Try again.')
  } finally {
    setEditSaving(false)
  }
}

// ---------- Item actions ----------

async function toggleVisibility(item, button) {
  const hidden = !item.isHidden
  await runBusy(button, async () => {
    await requestJson(`/api/admin/posts/${encodeURIComponent(item.id)}/visibility`, {
      method: 'POST',
      body: JSON.stringify({ hidden }),
    })
    notify(hidden ? 'Entry hidden from the public board.' : 'Entry is visible on the public board again.')
    await refreshActive()
  })
}

async function clearReports(item, button) {
  const count = Number(item.reportCount) || 0
  const confirmed = await askConfirm({
    title: 'Clear these reports?',
    message: `Remove all ${formatNumber(count)} ${plural(count, 'report')} from “${item.title}”. The entry itself stays exactly as it is on the public board.`,
    confirmLabel: 'Clear reports',
    tone: 'normal',
  })
  if (!confirmed) return
  await runBusy(button, async () => {
    const data = await requestJson(`/api/admin/posts/${encodeURIComponent(item.id)}/reports`, {
      method: 'DELETE',
    })
    const cleared = Number(data.cleared) || 0
    notify(`Cleared ${formatNumber(cleared)} ${plural(cleared, 'report')}.`)
    await refreshActive()
  })
}

async function deletePost(item, button) {
  const confirmed = await askConfirm({
    title: 'Delete this entry?',
    message: `“${item.title}” and all of its votes, “me too” marks and reports will be removed permanently. This cannot be undone.`,
    confirmLabel: 'Delete entry',
    tone: 'danger',
  })
  if (!confirmed) return
  await runBusy(button, async () => {
    await requestJson(`/api/admin/posts/${encodeURIComponent(item.id)}`, { method: 'DELETE' })
    notify('Entry deleted permanently.')
    await refreshActive()
  })
}

async function toggleFeedbackRead(item, button) {
  const isRead = !item.isRead
  await runBusy(button, async () => {
    await requestJson(`/api/admin/feedback/${encodeURIComponent(item.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ isRead }),
    })
    notify(isRead ? 'Feedback marked as read.' : 'Feedback marked as unread.')
    await refreshActive()
  })
}

async function deleteFeedback(item, button) {
  const kind = (FEEDBACK_LABELS[item.category] || 'feedback').toLowerCase()
  const sender = item.name || 'Anonymous'
  const confirmed = await askConfirm({
    title: 'Delete this feedback note?',
    message: `The ${kind} note from ${sender} will be deleted permanently. This cannot be undone.`,
    confirmLabel: 'Delete note',
    tone: 'danger',
  })
  if (!confirmed) return
  await runBusy(button, async () => {
    await requestJson(`/api/admin/feedback/${encodeURIComponent(item.id)}`, { method: 'DELETE' })
    notify('Feedback note deleted.')
    await refreshActive()
  })
}

// ---------- Event wiring ----------

function handlePostAction(button, items) {
  const item = items.find((entry) => entry.id === button.dataset.id)
  if (!item) return
  if (button.dataset.action === 'toggle-visibility') toggleVisibility(item, button)
  else if (button.dataset.action === 'clear-reports') clearReports(item, button)
  else if (button.dataset.action === 'delete-post') deletePost(item, button)
}

function setupEvents() {
  els.loginForm.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (loginBusy) return
    const password = els.loginPassword.value
    if (!password) {
      setLoginError('Enter your admin password.')
      els.loginPassword.focus()
      return
    }
    setLoginError('')
    setLoginPending(true)
    try {
      const data = await requestJson('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ password }),
      })
      setLoginPending(false)
      notify('Signed in.')
      showDashboard(data.expiresAt)
    } catch (error) {
      setLoginPending(false)
      setLoginError(
        error && error.status === 401
          ? 'That password is not right. Try again.'
          : error && error.message
            ? error.message
            : 'Could not sign in. Please try again.'
      )
      els.loginPassword.focus()
      els.loginPassword.select()
    }
  })

  els.passwordToggle.addEventListener('click', () => {
    const show = els.loginPassword.type === 'password'
    els.loginPassword.type = show ? 'text' : 'password'
    els.passwordToggle.classList.toggle('is-visible', show)
    const label = show ? 'Hide password' : 'Show password'
    els.passwordToggle.setAttribute('aria-label', label)
    els.passwordToggle.title = label
    els.loginPassword.focus()
  })

  els.logoutBtn.addEventListener('click', async () => {
    if (els.logoutBtn.disabled) return
    els.logoutBtn.disabled = true
    try {
      await requestJson('/api/admin/logout', { method: 'POST' })
      showLogin()
      notify('Signed out.')
    } catch (error) {
      notify(error && error.message ? error.message : 'Could not sign out. Try again.', 'error')
    } finally {
      els.logoutBtn.disabled = false
    }
  })

  els.refreshBtn.addEventListener('click', async () => {
    if (els.refreshBtn.disabled || !state.authenticated) return
    els.refreshBtn.disabled = true
    els.refreshBtn.classList.add('is-busy')
    try {
      await refreshActive()
    } finally {
      els.refreshBtn.disabled = false
      els.refreshBtn.classList.remove('is-busy')
    }
  })

  for (const tab of els.tabs) {
    tab.addEventListener('click', () => {
      const view = tab.dataset.view
      if (!VIEWS.has(view) || !state.authenticated) return
      activateView(view)
      scrollToTabs()
    })
  }

  document.addEventListener('click', async (event) => {
    const refreshButton = event.target.closest('button[data-refresh]')
    if (refreshButton) {
      const view = refreshButton.dataset.refresh
      if (!VIEWS.has(view) || !state.authenticated || refreshButton.disabled) return
      refreshButton.disabled = true
      refreshButton.classList.add('is-busy')
      try {
        if (state.view === view) await refreshActive()
        else await Promise.allSettled([loadView(view), loadOverview({ background: true })])
      } finally {
        refreshButton.disabled = false
        refreshButton.classList.remove('is-busy')
      }
      return
    }
    const jump = event.target.closest('[data-jump]')
    if (jump) {
      const view = jump.dataset.jump
      if (VIEWS.has(view) && state.authenticated) {
        activateView(view)
        scrollToTabs()
      }
    }
  })

  els.reportsList.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]')
    if (!button || !state.authenticated) return
    handlePostAction(button, state.reports.items)
  })

  els.postsList.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]')
    if (!button || !state.authenticated) return
    if (button.dataset.action === 'edit-post') {
      const item = state.posts.items.find((entry) => entry.id === button.dataset.id)
      if (item) openEdit(item)
      return
    }
    handlePostAction(button, state.posts.items)
  })

  els.feedbackList.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]')
    if (!button || !state.authenticated) return
    const item = state.feedback.items.find((entry) => entry.id === button.dataset.id)
    if (!item) return
    if (button.dataset.action === 'toggle-read') toggleFeedbackRead(item, button)
    else if (button.dataset.action === 'delete-feedback') deleteFeedback(item, button)
  })

  const pagerLoaders = {
    reports: () => loadReports(),
    posts: () => loadPosts(),
    feedback: () => loadFeedback(),
    activity: () => loadActivity(),
  }
  for (const [name, loader] of Object.entries(pagerLoaders)) {
    const refs = els.pagers[name]
    refs.prev.addEventListener('click', () => {
      if (!state.authenticated || state.view !== name || refs.prev.disabled) return
      state[name].offset = Math.max(0, state[name].offset - PAGE_SIZE)
      scrollToPanel(name)
      loader()
    })
    refs.next.addEventListener('click', () => {
      if (!state.authenticated || state.view !== name || refs.next.disabled) return
      state[name].offset += PAGE_SIZE
      scrollToPanel(name)
      loader()
    })
  }

  els.postsForm.addEventListener('submit', (event) => {
    event.preventDefault()
    if (!state.authenticated) return
    window.clearTimeout(postsSearchTimer)
    state.posts.offset = 0
    loadPosts()
  })
  els.postsSearch.addEventListener('input', () => {
    window.clearTimeout(postsSearchTimer)
    postsSearchTimer = window.setTimeout(() => {
      if (!state.authenticated || state.view !== 'posts') return
      state.posts.offset = 0
      loadPosts()
    }, 260)
  })
  for (const select of [els.postsKind, els.postsStatusSelect, els.postsSource, els.postsSort]) {
    select.addEventListener('change', () => {
      if (!state.authenticated) return
      window.clearTimeout(postsSearchTimer)
      state.posts.offset = 0
      loadPosts()
    })
  }
  els.postsReset.addEventListener('click', () => {
    if (!state.authenticated) return
    window.clearTimeout(postsSearchTimer)
    els.postsForm.reset()
    state.posts.offset = 0
    loadPosts()
  })

  els.feedbackForm.addEventListener('submit', (event) => {
    event.preventDefault()
    if (!state.authenticated) return
    window.clearTimeout(feedbackSearchTimer)
    state.feedback.offset = 0
    loadFeedback()
  })
  els.feedbackSearch.addEventListener('input', () => {
    window.clearTimeout(feedbackSearchTimer)
    feedbackSearchTimer = window.setTimeout(() => {
      if (!state.authenticated || state.view !== 'feedback') return
      state.feedback.offset = 0
      loadFeedback()
    }, 260)
  })
  for (const select of [els.feedbackStatusSelect, els.feedbackCategory, els.feedbackSort]) {
    select.addEventListener('change', () => {
      if (!state.authenticated) return
      window.clearTimeout(feedbackSearchTimer)
      state.feedback.offset = 0
      loadFeedback()
    })
  }
  els.feedbackReset.addEventListener('click', () => {
    if (!state.authenticated) return
    window.clearTimeout(feedbackSearchTimer)
    els.feedbackForm.reset()
    state.feedback.offset = 0
    loadFeedback()
  })

  els.editForm.addEventListener('submit', submitEdit)
  els.editTitleInput.addEventListener('input', updateEditCounts)
  els.editDescInput.addEventListener('input', updateEditCounts)
  els.editClose.addEventListener('click', closeEditDialog)
  els.editCancel.addEventListener('click', closeEditDialog)
  els.editDialog.addEventListener('close', () => {
    state.editingId = null
    syncModalClass()
  })

  els.confirmCancel.addEventListener('click', () => resolveConfirm(false))
  els.confirmAccept.addEventListener('click', () => resolveConfirm(true))
  els.confirmDialog.addEventListener('close', () => {
    if (state.confirmResolve) {
      const resolve = state.confirmResolve
      state.confirmResolve = null
      resolve(false)
    }
    syncModalClass()
  })

  window.addEventListener('hashchange', () => {
    if (!state.authenticated) return
    const view = readHashView() || 'overview'
    if (view !== state.view) activateView(view, { updateHash: false })
  })
}

setupEvents()
checkSession()
