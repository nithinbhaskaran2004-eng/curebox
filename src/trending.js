import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/space-grotesk'
import '@fontsource/space-mono/400.css'
import '@fontsource/space-mono/700.css'
import './style.css'
import './trending.css'
import { initReveal, initThemeToggle, initToTop } from './page-common.js'

initThemeToggle()
initReveal()
initToTop()

const $ = (selector) => document.querySelector(selector)
const TOP_COUNT = 10
const MAX_PAGES = 6
const SVG_NS = 'http://www.w3.org/2000/svg'
const numberFormat = new Intl.NumberFormat('en-US')

const state = {
  loading: true,
  error: '',
  posts: [],
}

const els = {
  loading: $('#trend-loading'),
  error: $('#trend-error'),
  errorText: $('#trend-error-text'),
  retry: $('#trend-retry'),
  empty: $('#trend-empty'),
  content: $('#trending-content'),
  ideas: $('#trend-ideas'),
  problems: $('#trend-problems'),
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
  return String(b.createdAt).localeCompare(String(a.createdAt)) || String(b.id).localeCompare(String(a.id))
}

function getTrending(posts, kind) {
  return posts
    .filter((post) => post.kind === kind && (post.recentVotes || 0) > 0)
    .sort(
      (a, b) =>
        (b.recentVotes || 0) - (a.recentVotes || 0) ||
        ratingValue(b) - ratingValue(a) ||
        totalVotes(b) - totalVotes(a) ||
        byNewest(a, b)
    )
    .slice(0, TOP_COUNT)
}

function formatNumber(value) {
  return numberFormat.format(Number(value) || 0)
}

// ---------- API ----------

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

async function loadTrending() {
  state.loading = true
  state.error = ''
  render()

  try {
    const posts = []
    let offset = 0
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const data = await requestJson(`/api/posts?limit=100&offset=${offset}`, {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      })
      if (!data || !Array.isArray(data.posts)) {
        throw new Error('Trending sent an unexpected reply. Please try again.')
      }
      posts.push(...data.posts)
      if (!data.pagination || !data.pagination.hasMore) break
      offset += data.posts.length
      if (data.posts.length === 0) break
    }
    state.posts = posts
  } catch (error) {
    state.posts = []
    state.error = error instanceof Error ? error.message : 'Could not load trending. Please try again.'
  } finally {
    state.loading = false
    render()
  }
}

// ---------- Rendering ----------

function make(tag, className) {
  const node = document.createElement(tag)
  if (className) node.className = className
  return node
}

function icon(id) {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const use = document.createElementNS(SVG_NS, 'use')
  use.setAttribute('href', `#${id}`)
  svg.append(use)
  return svg
}

function renderEmptyGroup(kind) {
  const item = make('li', 'trending-empty-item')
  const title = make('strong')
  const note = make('span')
  if (kind === 'idea') {
    title.textContent = 'No ideas are heating up yet.'
    note.textContent = 'Vote Good idea or Not for me on the board, and the busiest ideas will show up here.'
  } else {
    title.textContent = 'No problems are heating up yet.'
    note.textContent = 'Rate a problem from 1 to 5 on the board, and the most-rated problems will show up here.'
  }
  item.append(title, note)
  return item
}

function buildTrendItem(post, index) {
  const percent = ratingPercent(post)
  const hasScore = percent !== null && percent !== undefined
  const score = hasScore ? Math.max(0, Math.min(100, Number(percent) || 0)) : 0
  const votes = Number(post.recentVotes) || 0
  const kindLabel = post.kind === 'problem' ? 'problem' : 'idea'
  const scoreLabel = hasScore
    ? `${Math.round(score)}% ${post.kind === 'problem' ? 'severity' : 'good'}`
    : 'no rating yet'
  const placeLabel = post.country ? `From ${post.country}` : 'From somewhere in the world'
  const voteLabel = `${formatNumber(votes)} ${votes === 1 ? 'vote' : 'votes'} this week`

  const item = make('li', 'trending-row')
  const link = make('a', 'trending-item')
  link.href = `/?kind=${encodeURIComponent(kindLabel)}&post=${encodeURIComponent(post.id)}#inbox`
  link.setAttribute('aria-label', `${index + 1}. ${post.title}. ${voteLabel}. ${scoreLabel}. Open in the board.`)

  const rank = make('span', 'trending-rank')
  rank.textContent = String(index + 1)
  rank.setAttribute('aria-hidden', 'true')

  const main = make('span', 'trending-main')
  const title = make('span', 'trending-title')
  title.textContent = post.title

  const meta = make('span', 'trending-meta')
  const place = make('span', 'trending-place')
  place.textContent = placeLabel
  const scoreEl = make('span', 'trending-score')
  scoreEl.textContent = scoreLabel
  meta.append(place, scoreEl)

  const bar = make('span', 'trending-bar')
  bar.setAttribute('aria-hidden', 'true')
  const fill = make('span', 'trending-bar-fill')
  fill.style.setProperty('--w', `${score}%`)
  bar.append(fill)
  main.append(title, meta, bar)

  const heat = make('span', 'trending-heat')
  const heatNum = make('strong')
  heatNum.textContent = formatNumber(votes)
  const heatLabel = make('small')
  heatLabel.textContent = votes === 1 ? 'vote this week' : 'votes this week'
  heat.append(heatNum, heatLabel)

  const go = make('span', 'trending-go')
  go.setAttribute('aria-hidden', 'true')
  go.append(icon('i-arrow-right'))

  link.append(rank, main, heat, go)
  item.append(link)
  return item
}

function renderGroup(kind, listEl) {
  if (!listEl) return
  const items = getTrending(state.posts, kind)
  listEl.replaceChildren()
  if (items.length === 0) {
    listEl.append(renderEmptyGroup(kind))
    return
  }
  const fragment = document.createDocumentFragment()
  items.forEach((post, index) => fragment.append(buildTrendItem(post, index)))
  listEl.append(fragment)
}

function render() {
  const hasPosts = state.posts.length > 0
  if (els.loading) els.loading.hidden = !state.loading
  if (els.error) els.error.hidden = !state.error
  if (els.empty) els.empty.hidden = state.loading || Boolean(state.error) || hasPosts
  if (els.content) els.content.hidden = state.loading || Boolean(state.error) || !hasPosts

  if (state.loading) return
  if (state.error) {
    if (els.errorText) els.errorText.textContent = state.error
    return
  }
  if (!hasPosts) return

  renderGroup('idea', els.ideas)
  renderGroup('problem', els.problems)
}

if (els.retry) els.retry.addEventListener('click', () => loadTrending())

loadTrending()
