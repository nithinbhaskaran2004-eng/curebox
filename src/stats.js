import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/space-grotesk'
import '@fontsource/space-mono/400.css'
import '@fontsource/space-mono/700.css'
import './style.css'
import './stats.css'
import { initSectionGlow } from './section-glow.js'

const THEME_KEY = 'curebox-theme'
const SVG_NS = 'http://www.w3.org/2000/svg'
const DONUT_LEN = 100
const DONUT_GAP = 0.8

const REGION_ORDER = ['Asia', 'Europe', 'Africa', 'North America', 'South America', 'Oceania', 'Other']
const REGION_CLASS = {
  Asia: 'asia',
  Europe: 'europe',
  Africa: 'africa',
  'North America': 'north',
  'South America': 'south',
  Oceania: 'oceania',
  Other: 'other',
}

const SEVERITY_BANDS = [
  { key: 'mild', label: 'Mild', range: 'under 20%' },
  { key: 'low', label: 'Low', range: '20–39%' },
  { key: 'moderate', label: 'Medium', range: '40–59%' },
  { key: 'high', label: 'High', range: '60–79%' },
  { key: 'extreme', label: 'Extreme', range: '80% and up' },
  { key: 'none', label: 'Unrated', range: 'no ratings yet' },
]

const TIERS = [
  { key: 'good', label: 'Good idea', rule: '60%+ good votes' },
  { key: 'mixed', label: 'Mixed', rule: '40–59% good' },
  { key: 'low', label: 'Not yet', rule: 'under 40% good' },
  { key: 'none', label: 'No votes', rule: 'waiting for votes' },
]

// Country or place name -> world region. Anything not listed lands in "Other".
const REGION_BY_COUNTRY = {
  // Asia
  'india': 'Asia', 'vietnam': 'Asia', 'viet nam': 'Asia', 'bangladesh': 'Asia', 'pakistan': 'Asia',
  'philippines': 'Asia', 'indonesia': 'Asia', 'turkey': 'Asia', 'türkiye': 'Asia', 'turkiye': 'Asia',
  'thailand': 'Asia', 'japan': 'Asia', 'china': 'Asia', 'south korea': 'Asia', 'korea': 'Asia',
  'north korea': 'Asia', 'malaysia': 'Asia', 'singapore': 'Asia', 'sri lanka': 'Asia', 'nepal': 'Asia',
  'bhutan': 'Asia', 'myanmar': 'Asia', 'burma': 'Asia', 'cambodia': 'Asia', 'laos': 'Asia',
  'mongolia': 'Asia', 'kazakhstan': 'Asia', 'uzbekistan': 'Asia', 'afghanistan': 'Asia', 'iran': 'Asia',
  'iraq': 'Asia', 'israel': 'Asia', 'palestine': 'Asia', 'jordan': 'Asia', 'lebanon': 'Asia',
  'syria': 'Asia', 'saudi arabia': 'Asia', 'united arab emirates': 'Asia', 'uae': 'Asia', 'qatar': 'Asia',
  'kuwait': 'Asia', 'bahrain': 'Asia', 'oman': 'Asia', 'yemen': 'Asia', 'azerbaijan': 'Asia',
  'armenia': 'Asia', 'georgia': 'Asia', 'taiwan': 'Asia', 'hong kong': 'Asia',
  // Europe
  'united kingdom': 'Europe', 'uk': 'Europe', 'england': 'Europe', 'scotland': 'Europe', 'wales': 'Europe',
  'ireland': 'Europe', 'germany': 'Europe', 'italy': 'Europe', 'france': 'Europe', 'spain': 'Europe',
  'portugal': 'Europe', 'netherlands': 'Europe', 'belgium': 'Europe', 'switzerland': 'Europe',
  'austria': 'Europe', 'sweden': 'Europe', 'norway': 'Europe', 'denmark': 'Europe', 'finland': 'Europe',
  'iceland': 'Europe', 'poland': 'Europe', 'czechia': 'Europe', 'czech republic': 'Europe',
  'slovakia': 'Europe', 'hungary': 'Europe', 'romania': 'Europe', 'bulgaria': 'Europe', 'greece': 'Europe',
  'croatia': 'Europe', 'serbia': 'Europe', 'ukraine': 'Europe', 'russia': 'Europe', 'belarus': 'Europe',
  'lithuania': 'Europe', 'latvia': 'Europe', 'estonia': 'Europe', 'slovenia': 'Europe', 'albania': 'Europe',
  'bosnia and herzegovina': 'Europe',
  // Africa
  'egypt': 'Africa', 'south africa': 'Africa', 'nigeria': 'Africa', 'kenya': 'Africa', 'ethiopia': 'Africa',
  'ghana': 'Africa', 'morocco': 'Africa', 'algeria': 'Africa', 'tunisia': 'Africa', 'libya': 'Africa',
  'sudan': 'Africa', 'uganda': 'Africa', 'tanzania': 'Africa', 'rwanda': 'Africa', 'senegal': 'Africa',
  'zimbabwe': 'Africa', 'zambia': 'Africa', 'mozambique': 'Africa', 'angola': 'Africa', 'cameroon': 'Africa',
  'ivory coast': 'Africa', "côte d'ivoire": 'Africa', 'madagascar': 'Africa', 'mali': 'Africa',
  'niger': 'Africa', 'somalia': 'Africa', 'botswana': 'Africa', 'namibia': 'Africa', 'malawi': 'Africa',
  'democratic republic of the congo': 'Africa', 'dr congo': 'Africa', 'congo': 'Africa',
  // North America
  'united states': 'North America', 'united states of america': 'North America', 'usa': 'North America',
  'us': 'North America', 'u.s.': 'North America', 'u.s.a.': 'North America', 'canada': 'North America',
  'mexico': 'North America', 'guatemala': 'North America', 'honduras': 'North America',
  'el salvador': 'North America', 'nicaragua': 'North America', 'costa rica': 'North America',
  'panama': 'North America', 'cuba': 'North America', 'jamaica': 'North America', 'haiti': 'North America',
  'dominican republic': 'North America', 'puerto rico': 'North America', 'trinidad and tobago': 'North America',
  'bahamas': 'North America',
  // South America
  'peru': 'South America', 'colombia': 'South America', 'brazil': 'South America', 'brasil': 'South America',
  'argentina': 'South America', 'chile': 'South America', 'bolivia': 'South America', 'ecuador': 'South America',
  'venezuela': 'South America', 'paraguay': 'South America', 'uruguay': 'South America', 'guyana': 'South America',
  'suriname': 'South America',
  // Oceania
  'australia': 'Oceania', 'new zealand': 'Oceania', 'fiji': 'Oceania', 'papua new guinea': 'Oceania',
  'samoa': 'Oceania', 'tonga': 'Oceania', 'vanuatu': 'Oceania', 'solomon islands': 'Oceania',
}

// ---------- DOM helpers ----------

function $(selector, root = document) {
  return root.querySelector(selector)
}

function setText(selector, text) {
  const node = $(selector)
  if (node) node.textContent = text
}

function make(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined && text !== null) node.textContent = text
  return node
}

function svgNode(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag)
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value))
  return node
}

function icon(name, className = '') {
  const svg = svgNode('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' })
  if (className) svg.setAttribute('class', className)
  const use = svgNode('use')
  use.setAttribute('href', `#i-${name}`)
  svg.appendChild(use)
  return svg
}

function srTable(caption, headers, rows) {
  const table = make('table')
  table.append(make('caption', '', caption))
  const thead = make('thead')
  const headRow = make('tr')
  for (const header of headers) {
    const th = make('th', '', String(header))
    th.scope = 'col'
    headRow.append(th)
  }
  thead.append(headRow)
  const tbody = make('tbody')
  for (const row of rows) {
    const tr = make('tr')
    for (const cell of row) tr.append(make('td', '', String(cell)))
    tbody.append(tr)
  }
  table.append(thead, tbody)
  return table
}

// ---------- Formatting & utilities ----------

const numberFormatter = new Intl.NumberFormat('en-US')

function formatNumber(value) {
  const n = Number(value)
  return numberFormatter.format(Number.isFinite(n) ? n : 0)
}

function num(value) {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

function plural(count, one, many) {
  return count === 1 ? one : many
}

function sharePct(part, total) {
  return total > 0 ? (part / total) * 100 : 0
}

function normalizedKey(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ')
}

function prefersReducedMotion() {
  return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
}

function announce(message) {
  const node = $('#sr-announcer')
  if (node) node.textContent = message
}

function mondayOf(date) {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const offset = (day.getDay() + 6) % 7
  day.setDate(day.getDate() - offset)
  return day
}

function shortDay(date) {
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function weekEndDisplay(week) {
  return new Date(week.end.getFullYear(), week.end.getMonth(), week.end.getDate() - 1)
}

function weekRange(week) {
  return `${shortDay(week.start)} – ${shortDay(weekEndDisplay(week))}`
}

function compactWeekRange(week) {
  const end = weekEndDisplay(week)
  return week.start.getMonth() === end.getMonth()
    ? `${shortDay(week.start)}–${end.getDate()}`
    : weekRange(week)
}

function timeLabel() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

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
    const message =
      data && typeof data.error === 'string' && data.error
        ? data.error
        : `The board replied with an error (${response.status}). Please try again.`
    throw new Error(message)
  }
  return data
}

// ---------- Statistics ----------

function computeStats(posts) {
  const list = Array.isArray(posts) ? posts.filter((post) => post && (post.kind === 'problem' || post.kind === 'idea')) : []
  const problems = list.filter((post) => post.kind === 'problem')
  const ideas = list.filter((post) => post.kind === 'idea')
  const problemCount = problems.length
  const ideaCount = ideas.length
  const total = problemCount + ideaCount

  // Linked fixes: ideas pointing at a problem that still exists.
  const problemIds = new Set(problems.map((post) => post.id))
  const linkedIdeas = ideas.filter((idea) => idea.fixFor && problemIds.has(idea.fixFor))
  const fixedIds = new Set(linkedIdeas.map((idea) => idea.fixFor))
  const fixedCount = fixedIds.size
  const waitingCount = problemCount - fixedCount
  const fixRate = problemCount > 0 ? Math.round((fixedCount / problemCount) * 100) : null

  // Severity mix across problems.
  const severity = { mild: 0, low: 0, moderate: 0, high: 0, extreme: 0, none: 0 }
  let ratedProblemCount = 0
  let ratingCount = 0
  let severitySum = 0
  for (const problem of problems) {
    const count = num(problem.severityCount)
    if (count > 0 && problem.severityPercent !== null && problem.severityPercent !== undefined) {
      const percent = num(problem.severityPercent)
      ratedProblemCount += 1
      ratingCount += count
      severitySum += num(problem.severitySum)
      if (percent < 20) severity.mild += 1
      else if (percent < 40) severity.low += 1
      else if (percent < 60) severity.moderate += 1
      else if (percent < 80) severity.high += 1
      else severity.extreme += 1
    } else {
      severity.none += 1
    }
  }
  const avgSeverity = ratingCount > 0 ? Math.round((severitySum / (ratingCount * 5)) * 100) : null

  // Idea votes and verdict tiers.
  const tiers = { good: 0, mixed: 0, low: 0, none: 0 }
  let votedIdeaCount = 0
  let goodVotes = 0
  let notGoodVotes = 0
  for (const idea of ideas) {
    const good = num(idea.goodCount)
    const notGood = num(idea.notGoodCount)
    goodVotes += good
    notGoodVotes += notGood
    if (good + notGood > 0 && idea.goodPercent !== null && idea.goodPercent !== undefined) {
      votedIdeaCount += 1
      const percent = num(idea.goodPercent)
      if (percent >= 60) tiers.good += 1
      else if (percent >= 40) tiers.mixed += 1
      else tiers.low += 1
    } else {
      tiers.none += 1
    }
  }
  const voteCount = goodVotes + notGoodVotes
  const goodVotePct = voteCount > 0 ? Math.round((goodVotes / voteCount) * 100) : null

  // Places and world regions.
  const placeMap = new Map()
  const regionMap = new Map()
  for (const post of list) {
    const placeName = String(post.country || '').trim().replace(/\s+/g, ' ')
    const placeKey = placeName.toLowerCase()
    if (!placeMap.has(placeKey)) {
      placeMap.set(placeKey, {
        key: placeKey,
        name: placeName || 'Not given',
        linkable: Boolean(placeName),
        problems: 0,
        ideas: 0,
        total: 0,
      })
    }
    const place = placeMap.get(placeKey)
    place[post.kind === 'problem' ? 'problems' : 'ideas'] += 1
    place.total += 1

    const regionName = REGION_BY_COUNTRY[normalizedKey(placeName)] || 'Other'
    if (!regionMap.has(regionName)) {
      regionMap.set(regionName, { name: regionName, problems: 0, ideas: 0, total: 0 })
    }
    const region = regionMap.get(regionName)
    region[post.kind === 'problem' ? 'problems' : 'ideas'] += 1
    region.total += 1
  }

  const regions = REGION_ORDER.filter((name) => regionMap.has(name)).map((name) => {
    const region = regionMap.get(name)
    return { ...region, pct: Math.round(sharePct(region.total, total)) }
  })

  const places = Array.from(placeMap.values()).sort(
    (a, b) => b.total - a.total || a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })
  )
  const leadPlace = places.find((place) => place.linkable) || null

  // Weekly activity from the Monday of the first entry to the Monday of the last.
  const dated = list
    .map((post) => ({ post, time: new Date(post.createdAt).getTime() }))
    .filter((entry) => Number.isFinite(entry.time))
  const weeks = []
  if (dated.length) {
    const minTime = Math.min(...dated.map((entry) => entry.time))
    const maxTime = Math.max(...dated.map((entry) => entry.time))
    let cursor = mondayOf(new Date(minTime))
    const lastMonday = mondayOf(new Date(maxTime))
    let guard = 0
    while (cursor.getTime() <= lastMonday.getTime() && guard < 520) {
      const start = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate())
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7)
      weeks.push({ key: String(start.getTime()), start, end, problems: 0, ideas: 0, total: 0 })
      cursor = end
      guard += 1
    }
    for (const entry of dated) {
      let bucket = weeks.find((week) => entry.time >= week.start.getTime() && entry.time < week.end.getTime())
      if (!bucket && weeks.length) {
        bucket = entry.time < weeks[0].start.getTime() ? weeks[0] : weeks[weeks.length - 1]
      }
      if (!bucket) continue
      bucket[entry.post.kind === 'problem' ? 'problems' : 'ideas'] += 1
      bucket.total += 1
    }
  }
  let busiestWeek = null
  for (const week of weeks) {
    if (week.total > 0 && (!busiestWeek || week.total > busiestWeek.total)) busiestWeek = week
  }

  // Leaderboards.
  const byNewest = (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  const topProblems = problems
    .filter((post) => num(post.severityCount) > 0 && post.severityPercent !== null && post.severityPercent !== undefined)
    .slice()
    .sort(
      (a, b) =>
        num(b.severityPercent) - num(a.severityPercent) ||
        num(b.severityCount) - num(a.severityCount) ||
        byNewest(a, b)
    )
    .slice(0, 5)
  const topIdeas = ideas
    .filter((post) => num(post.goodCount) + num(post.notGoodCount) > 0 && post.goodPercent !== null && post.goodPercent !== undefined)
    .slice()
    .sort(
      (a, b) =>
        num(b.goodPercent) - num(a.goodPercent) ||
        num(b.goodCount) + num(b.notGoodCount) - (num(a.goodCount) + num(a.notGoodCount)) ||
        byNewest(a, b)
    )
    .slice(0, 5)

  return {
    total,
    problemCount,
    ideaCount,
    fixedCount,
    waitingCount,
    fixRate,
    linkedIdeaCount: linkedIdeas.length,
    severity,
    ratedProblemCount,
    ratingCount,
    avgSeverity,
    tiers,
    votedIdeaCount,
    goodVotes,
    notGoodVotes,
    voteCount,
    goodVotePct,
    regions,
    places,
    leadPlace,
    weeks,
    busiestWeek,
    topProblems,
    topIdeas,
  }
}

// ---------- Spotlight interactions ----------

// Shared hover / focus preview + click / Enter pin behaviour for chart items.
function bindSpotlight(refs, onChange) {
  let pinned = null
  let preview = null

  const render = () => {
    const active = preview !== null ? preview : pinned
    for (const ref of refs) {
      const isActive = active === ref.key
      const dim = active !== null && !isActive
      for (const node of ref.marks) {
        node.classList.toggle('is-active', isActive)
        node.classList.toggle('is-dim', dim)
        if (node.hasAttribute('aria-pressed')) node.setAttribute('aria-pressed', String(pinned === ref.key))
      }
    }
    onChange(active)
  }

  const togglePin = (key) => {
    pinned = pinned === key ? null : key
    render()
  }

  for (const ref of refs) {
    for (const node of ref.triggers) {
      const isSvg = node.namespaceURI === SVG_NS
      node.addEventListener('pointerenter', () => {
        preview = ref.key
        render()
      })
      node.addEventListener('pointerleave', () => {
        if (preview === ref.key) {
          preview = null
          render()
        }
      })
      node.addEventListener('focus', () => {
        preview = ref.key
        render()
      })
      node.addEventListener('blur', () => {
        if (preview === ref.key) {
          preview = null
          render()
        }
      })
      node.addEventListener('click', () => togglePin(ref.key))
      if (isSvg) {
        node.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            togglePin(ref.key)
          }
        })
      }
    }
  }
  render()
}

function makeLegendButton(item) {
  const btn = make('button', 'legend-row legend-btn')
  btn.type = 'button'
  btn.setAttribute('aria-pressed', 'false')
  btn.setAttribute('aria-label', item.ariaLabel)
  btn.append(
    make('span', `legend-dot c-${item.cls}`),
    make('span', 'legend-name', item.name),
    make('span', 'legend-count', formatNumber(item.count)),
    make('span', 'legend-pct', `${item.pct}%`)
  )
  return btn
}

function legendList(legendEl, items) {
  legendEl.replaceChildren()
  const buttons = new Map()
  for (const item of items) {
    const li = make('li')
    const btn = makeLegendButton(item)
    li.append(btn)
    legendEl.append(li)
    buttons.set(item.key, btn)
  }
  return buttons
}

function paintDonut(svg, items, options = {}) {
  const radius = options.radius ?? 70
  const width = options.width ?? 27
  const center = 100
  const gap = options.gap ?? DONUT_GAP
  svg.replaceChildren()
  svg.append(svgNode('circle', { class: 'donut-track', cx: center, cy: center, r: radius, 'stroke-width': width }))
  const sum = items.reduce((acc, item) => acc + item.count, 0)
  const segments = new Map()
  let offset = 0
  for (const item of items) {
    const share = sharePct(item.count, sum)
    if (share > 0) {
      const dash = Math.max(share - gap, 0.25)
      const seg = svgNode('circle', {
        class: `donut-seg c-${item.cls}`,
        cx: center,
        cy: center,
        r: radius,
        'stroke-width': width,
        pathLength: DONUT_LEN,
        'stroke-dasharray': `${dash} ${DONUT_LEN - dash}`,
        'stroke-dashoffset': -offset,
        transform: `rotate(-90 ${center} ${center})`,
        tabindex: 0,
        role: 'button',
        'aria-pressed': 'false',
        'aria-label': item.ariaLabel,
      })
      svg.append(seg)
      segments.set(item.key, seg)
    }
    offset += share
  }
  return segments
}

// ---------- Panel renderers ----------

function renderKpis(s) {
  setText('#kpi-total', formatNumber(s.total))
  setText(
    '#kpi-total-sub',
    `${formatNumber(s.problemCount)} ${plural(s.problemCount, 'problem', 'problems')} · ${formatNumber(s.ideaCount)} ${plural(s.ideaCount, 'idea', 'ideas')}`
  )
  const totalMeter = $('#kpi-total-meter')
  totalMeter.style.setProperty('--p', String(sharePct(s.problemCount, s.total)))
  totalMeter.style.setProperty('--i', String(sharePct(s.ideaCount, s.total)))

  setText('#kpi-problems', formatNumber(s.problemCount))
  setText(
    '#kpi-problems-sub',
    s.ratingCount > 0
      ? `${s.ratedProblemCount} of ${formatNumber(s.problemCount)} rated · ${s.avgSeverity}% average severity`
      : s.problemCount > 0
        ? 'Not rated yet'
        : 'No problems yet'
  )
  $('#kpi-problems-meter').style.setProperty('--w', String(s.avgSeverity ?? 0))

  setText('#kpi-ideas', formatNumber(s.ideaCount))
  setText(
    '#kpi-ideas-sub',
    s.voteCount > 0
      ? `${s.goodVotePct}% of ${formatNumber(s.voteCount)} votes say “Good idea”`
      : s.ideaCount > 0
        ? 'No votes yet'
        : 'No ideas yet'
  )
  $('#kpi-ideas-meter').style.setProperty('--w', String(s.goodVotePct ?? 0))

  setText('#kpi-fixes', formatNumber(s.fixedCount))
  setText(
    '#kpi-fixes-sub',
    s.problemCount > 0
      ? `${s.fixRate}% of problems have a solution attached`
      : 'No problems yet'
  )
  $('#kpi-fixes-meter').style.setProperty('--w', String(s.fixRate ?? 0))
}

function pulseRow({ href, iconName, kicker, main, aside }) {
  const link = make('a', 'pulse-row')
  link.href = href
  const iconWrap = make('span', 'pulse-icon')
  iconWrap.append(icon(iconName))
  const text = make('span', 'pulse-text')
  text.append(make('span', 'pulse-kicker', kicker), make('strong', 'pulse-main', main))
  link.append(iconWrap, text, make('span', 'pulse-aside', aside))
  return link
}

function renderPulse(s) {
  const list = $('#pulse-list')
  list.replaceChildren()
  const rows = []
  if (s.busiestWeek) {
    rows.push(
      pulseRow({
        href: '#activity',
        iconName: 'spark',
        kicker: 'Busiest week',
        main: compactWeekRange(s.busiestWeek),
        aside: `${formatNumber(s.busiestWeek.total)} ${plural(s.busiestWeek.total, 'entry', 'entries')}`,
      })
    )
  }
  if (s.leadPlace) {
    rows.push(
      pulseRow({
        href: '#places',
        iconName: 'pin',
        kicker: 'Top place',
        main: s.leadPlace.name,
        aside: `${formatNumber(s.leadPlace.total)} ${plural(s.leadPlace.total, 'entry', 'entries')}`,
      })
    )
  }
  if (s.problemCount > 0) {
    rows.push(
      pulseRow({
        href: '#fixes',
        iconName: 'wrench',
        kicker: 'Fix rate',
        main: `${s.fixRate}%`,
        aside: `${s.fixedCount} of ${s.problemCount} fixed`,
      })
    )
  }
  if (!rows.length) list.append(make('p', 'pulse-loading', 'Nothing on the board yet.'))
  else list.append(...rows)
}

function renderRegions(s) {
  const svg = $('#regions-donut')
  const legendEl = $('#regions-legend')
  const centerValue = $('#regions-center-value')
  const centerLabel = $('#regions-center-label')
  const caption = $('#regions-caption')
  const badge = $('#regions-badge')
  const srEl = $('#regions-sr')

  badge.textContent = `${s.regions.length} ${plural(s.regions.length, 'region', 'regions')}`
  srEl.replaceChildren(
    srTable(
      'Entries by world region',
      ['Region', 'Entries', 'Share', 'Problems', 'Ideas'],
      s.regions.map((region) => [region.name, region.total, `${region.pct}%`, region.problems, region.ideas])
    )
  )
  const defaultCaption =
    'Hover, tap or focus a slice or row to highlight a region. Unrecognised or missing places count as Other.'
  const defaultCenter = { value: formatNumber(s.total), label: 'entries' }
  svg.setAttribute(
    'aria-label',
    `Entries by region: ${s.regions.map((region) => `${region.name} ${region.total}`).join(', ')}.`
  )

  const items = s.regions.map((region) => ({
    key: region.name,
    name: region.name,
    cls: REGION_CLASS[region.name] || 'other',
    count: region.total,
    pct: region.pct,
    ariaLabel: `${region.name}: ${formatNumber(region.total)} ${plural(region.total, 'entry', 'entries')}, ${region.pct}%`,
    region,
  }))
  const segments = paintDonut(svg, items)
  const buttons = legendList(legendEl, items)

  const refs = items.map((item) => {
    const seg = segments.get(item.key)
    const btn = buttons.get(item.key)
    return {
      key: item.key,
      triggers: seg ? [seg, btn] : [btn],
      marks: seg ? [seg, btn] : [btn],
    }
  })

  bindSpotlight(refs, (active) => {
    if (active !== null) {
      const item = items.find((entry) => entry.key === active)
      if (item) {
        const region = item.region
        centerValue.textContent = formatNumber(region.total)
        centerLabel.textContent = `${region.name} · ${region.pct}%`
        caption.textContent = `${region.name}: ${formatNumber(region.total)} ${plural(region.total, 'entry', 'entries')} (${region.pct}% of the board) — ${region.problems} ${plural(region.problems, 'problem', 'problems')} and ${region.ideas} ${plural(region.ideas, 'idea', 'ideas')}.`
        return
      }
    }
    centerValue.textContent = defaultCenter.value
    centerLabel.textContent = defaultCenter.label
    caption.textContent = defaultCaption
  })
}

function renderFixes(s) {
  const svg = $('#fixes-donut')
  const legendEl = $('#fixes-legend')
  const centerValue = $('#fixes-center-value')
  const centerLabel = $('#fixes-center-label')
  const caption = $('#fixes-caption')
  const badge = $('#fixes-badge')
  const foot = $('#fixes-foot')
  const srEl = $('#fixes-sr')

  badge.textContent = s.problemCount > 0 ? `${s.fixRate}% fixed` : 'No problems'
  foot.textContent =
    s.ideaCount > 0
      ? `${formatNumber(s.linkedIdeaCount)} of ${formatNumber(s.ideaCount)} ${plural(s.ideaCount, 'idea is', 'ideas are')} linked to a problem as a fix.`
      : 'No ideas on the board yet.'

  if (s.problemCount === 0) {
    svg.replaceChildren()
    svg.append(svgNode('circle', { class: 'donut-track', cx: 100, cy: 100, r: 70, 'stroke-width': 27 }))
    svg.setAttribute('aria-label', 'No problems on the board yet.')
    legendEl.replaceChildren(make('li', 'legend-empty', 'No problems on the board yet.'))
    centerValue.textContent = '—'
    centerLabel.textContent = 'no problems'
    caption.textContent = 'Nothing to fix yet — no problems have been posted.'
    srEl.replaceChildren()
    return
  }

  const waitingPct = Math.round(sharePct(s.waitingCount, s.problemCount))
  const defaultCaption = `${formatNumber(s.fixedCount)} of ${formatNumber(s.problemCount)} ${plural(s.problemCount, 'problem has', 'problems have')} at least one linked fix.`
  svg.setAttribute(
    'aria-label',
    `Problems with a linked fix: ${s.fixedCount} of ${s.problemCount} (${s.fixRate}%), ${s.waitingCount} still waiting.`
  )
  srEl.replaceChildren(
    srTable(
      'Problems with a linked fix',
      ['Fix status', 'Problems', 'Share'],
      [
        ['Has a linked fix', s.fixedCount, `${s.fixRate}%`],
        ['Still waiting', s.waitingCount, `${waitingPct}%`],
      ]
    )
  )

  const items = [
    {
      key: 'fixed',
      name: 'Has a linked fix',
      cls: 'fixed',
      count: s.fixedCount,
      pct: s.fixRate,
      centerValue: formatNumber(s.fixedCount),
      centerLabel: 'problems fixed',
      ariaLabel: `Has a linked fix: ${formatNumber(s.fixedCount)} of ${formatNumber(s.problemCount)} problems, ${s.fixRate}%`,
      detail: `${formatNumber(s.fixedCount)} ${plural(s.fixedCount, 'problem has', 'problems have')} at least one linked fix — ${s.fixRate}% of all problems.`,
    },
    {
      key: 'waiting',
      name: 'Still waiting',
      cls: 'waiting',
      count: s.waitingCount,
      pct: waitingPct,
      centerValue: formatNumber(s.waitingCount),
      centerLabel: 'still waiting',
      ariaLabel: `Still waiting for a fix: ${formatNumber(s.waitingCount)} of ${formatNumber(s.problemCount)} problems, ${waitingPct}%`,
      detail: `${formatNumber(s.waitingCount)} ${plural(s.waitingCount, 'problem is', 'problems are')} still waiting for a fix — ${waitingPct}% of all problems.`,
    },
  ]
  const segments = paintDonut(svg, items)
  const buttons = legendList(legendEl, items)

  const refs = items.map((item) => {
    const seg = segments.get(item.key)
    const btn = buttons.get(item.key)
    return {
      key: item.key,
      triggers: seg ? [seg, btn] : [btn],
      marks: seg ? [seg, btn] : [btn],
    }
  })

  bindSpotlight(refs, (active) => {
    const item = active !== null ? items.find((entry) => entry.key === active) : null
    if (item) {
      centerValue.textContent = item.centerValue
      centerLabel.textContent = item.centerLabel
      caption.textContent = item.detail
      return
    }
    centerValue.textContent = `${s.fixRate}%`
    centerLabel.textContent = 'have a fix'
    caption.textContent = defaultCaption
  })
}

function renderSeverity(s) {
  const chart = $('#severity-chart')
  const caption = $('#severity-caption')
  const badge = $('#severity-badge')
  const srEl = $('#severity-sr')

  badge.textContent = s.avgSeverity !== null ? `Avg ${s.avgSeverity}%` : 'No ratings'
  srEl.replaceChildren(
    srTable(
      'Problems by severity band',
      ['Band', 'Problems', 'Share'],
      SEVERITY_BANDS.map((band) => {
        const count = s.severity[band.key] || 0
        const pct = Math.round(sharePct(count, s.problemCount))
        return [band.label, count, `${pct}%`]
      })
    )
  )
  const defaultCaption =
    s.avgSeverity !== null
      ? `Average severity ${s.avgSeverity}% from ${formatNumber(s.ratingCount)} ${plural(s.ratingCount, 'rating', 'ratings')}. Hover or tap a bar to highlight its band.`
      : 'No problems have been rated yet.'

  const items = SEVERITY_BANDS.map((band) => {
    const count = s.severity[band.key] || 0
    return {
      ...band,
      count,
      countText: formatNumber(count),
      pct: Math.round(sharePct(count, s.problemCount)),
      ariaLabel: `${band.label}: ${formatNumber(count)} ${plural(count, 'problem', 'problems')}, ${Math.round(sharePct(count, s.problemCount))}% of problems`,
    }
  })

  const max = Math.max(...items.map((item) => item.count), 1)
  chart.replaceChildren()
  const refs = []
  for (const item of items) {
    const btn = make('button', 'col sev-col')
    btn.type = 'button'
    btn.dataset.band = item.key
    btn.setAttribute('aria-pressed', 'false')
    btn.setAttribute('aria-label', item.ariaLabel)
    const track = make('span', 'col-track')
    const fill = make('span', 'col-fill')
    const height = item.count === 0 ? 0 : Math.max(8, Math.round((item.count / max) * 100))
    fill.style.setProperty('--v', `${height}%`)
    track.append(fill)
    const label = make('span', 'col-label', item.label)
    btn.append(make('span', 'col-value', item.countText), track, label)
    chart.append(btn)
    refs.push({ key: item.key, triggers: [btn], marks: [btn] })
  }

  bindSpotlight(refs, (active) => {
    const band = active !== null ? items.find((item) => item.key === active) : null
    if (!band) {
      caption.textContent = defaultCaption
      return
    }
    caption.textContent =
      band.key === 'none'
        ? `${band.countText} ${plural(band.count, 'problem', 'problems')} (${band.pct}%) ${band.count === 1 ? 'has' : 'have'} no ratings yet.`
        : `${band.label}: ${band.countText} ${plural(band.count, 'problem', 'problems')} (${band.pct}% of all problems) — severity ${band.range}.`
  })
}

function renderIdeas(s) {
  const splitEl = $('#idea-split')
  const legendEl = $('#idea-legend')
  const tiersEl = $('#idea-tiers')
  const caption = $('#idea-caption')
  const badge = $('#idea-badge')
  const srEl = $('#idea-sr')

  const goodPct = s.goodVotePct
  const notPct = s.voteCount > 0 ? Math.round(sharePct(s.notGoodVotes, s.voteCount)) : 0
  badge.textContent = goodPct !== null ? `${goodPct}% good` : 'No votes'
  const defaultCaption =
    s.voteCount > 0
      ? `${formatNumber(s.voteCount)} votes on ${s.votedIdeaCount} ${plural(s.votedIdeaCount, 'idea', 'ideas')} — ${s.tiers.good} ${plural(s.tiers.good, 'idea is', 'ideas are')} rated “Good idea”.`
      : 'No idea votes yet.'
  srEl.replaceChildren(
    srTable(
      'Idea votes',
      ['Vote', 'Votes', 'Share'],
      [
        ['Good idea', s.goodVotes, `${goodPct ?? 0}%`],
        ['Not for me', s.notGoodVotes, `${notPct}%`],
      ]
    ),
    srTable(
      'Ideas by verdict',
      ['Verdict', 'Ideas', 'Rule'],
      TIERS.map((tier) => [tier.label, s.tiers[tier.key] || 0, tier.rule])
    )
  )

  splitEl.replaceChildren()
  legendEl.replaceChildren()

  if (s.voteCount === 0) {
    splitEl.append(make('span', 'split-empty', 'No idea votes yet'))
    legendEl.append(make('li', 'legend-empty', 'No votes have been cast on ideas yet.'))
    caption.textContent = defaultCaption
  } else {
    const items = [
      {
        key: 'good',
        name: 'Good idea',
        cls: 'good',
        count: s.goodVotes,
        pct: goodPct,
        ariaLabel: `Good idea: ${formatNumber(s.goodVotes)} ${plural(s.goodVotes, 'vote', 'votes')}, ${goodPct}%`,
      },
      {
        key: 'not',
        name: 'Not for me',
        cls: 'not',
        count: s.notGoodVotes,
        pct: notPct,
        ariaLabel: `Not for me: ${formatNumber(s.notGoodVotes)} ${plural(s.notGoodVotes, 'vote', 'votes')}, ${notPct}%`,
      },
    ]
    const segments = new Map()
    for (const item of items) {
      const seg = make('button', `split-seg c-${item.cls}`)
      seg.type = 'button'
      seg.dataset.vote = item.key
      seg.setAttribute('aria-pressed', 'false')
      seg.setAttribute('aria-label', item.ariaLabel)
      seg.style.setProperty('--w', `${sharePct(item.count, s.voteCount)}%`)
      seg.append(make('span', 'split-name', item.name))
      splitEl.append(seg)
      segments.set(item.key, seg)
    }
    const buttons = legendList(legendEl, items)
    const refs = items.map((item) => {
      const seg = segments.get(item.key)
      const btn = buttons.get(item.key)
      return {
        key: item.key,
        triggers: seg ? [seg, btn] : [btn],
        marks: seg ? [seg, btn] : [btn],
      }
    })
    bindSpotlight(refs, (active) => {
      if (active === 'good') {
        caption.textContent = `${formatNumber(s.goodVotes)} “Good idea” ${plural(s.goodVotes, 'vote', 'votes')} — ${goodPct}% of all idea votes.`
      } else if (active === 'not') {
        caption.textContent = `${formatNumber(s.notGoodVotes)} “Not for me” ${plural(s.notGoodVotes, 'vote', 'votes')} — ${notPct}% of all idea votes.`
      } else {
        caption.textContent = defaultCaption
      }
    })
  }

  tiersEl.replaceChildren()
  for (const tier of TIERS) {
    const tile = make('div', `tier tier-${tier.key}`)
    const head = make('span', 'tier-head')
    head.append(make('i', 'tier-dot'), make('span', 'tier-label', tier.label))
    tile.append(head, make('strong', 'tier-num', formatNumber(s.tiers[tier.key] || 0)), make('span', 'tier-note', tier.rule))
    tiersEl.append(tile)
  }
}

function renderWeeks(s) {
  const chart = $('#weeks-chart')
  const caption = $('#weeks-caption')
  const badge = $('#weeks-badge')
  const srEl = $('#weeks-sr')

  badge.textContent = `${s.weeks.length} ${plural(s.weeks.length, 'week', 'weeks')}`
  srEl.replaceChildren(
    srTable(
      'Entries added per week',
      ['Week', 'Problems', 'Ideas', 'Total'],
      s.weeks.map((week) => [weekRange(week), week.problems, week.ideas, week.total])
    )
  )
  const defaultCaption = s.busiestWeek
    ? `Busiest week: ${weekRange(s.busiestWeek)} with ${formatNumber(s.busiestWeek.total)} ${plural(s.busiestWeek.total, 'entry', 'entries')}. Hover or tap a bar to highlight a week.`
    : 'No dated entries yet.'

  const max = Math.max(...s.weeks.map((week) => week.total), 1)
  chart.replaceChildren()
  chart.classList.toggle('is-wide', s.weeks.length > 9)
  const refs = []
  for (const week of s.weeks) {
    const btn = make('button', 'col wk-col')
    btn.type = 'button'
    btn.setAttribute('aria-pressed', 'false')
    btn.setAttribute(
      'aria-label',
      `Week of ${weekRange(week)}: ${formatNumber(week.total)} ${plural(week.total, 'entry', 'entries')} — ${week.problems} ${plural(week.problems, 'problem', 'problems')} and ${week.ideas} ${plural(week.ideas, 'idea', 'ideas')}`
    )
    const track = make('span', 'col-track')
    const stack = make('span', 'wk-stack')
    const height = week.total === 0 ? 0 : Math.max(7, Math.round((week.total / max) * 100))
    stack.style.setProperty('--v', `${height}%`)
    if (week.problems > 0) {
      const seg = make('span', 'wk-fill c-problem')
      seg.style.setProperty('--n', String(week.problems))
      stack.append(seg)
    }
    if (week.ideas > 0) {
      const seg = make('span', 'wk-fill c-idea')
      seg.style.setProperty('--n', String(week.ideas))
      stack.append(seg)
    }
    track.append(stack)
    btn.append(make('span', 'col-value', formatNumber(week.total)), track, make('span', 'col-label', shortDay(week.start)))
    chart.append(btn)
    refs.push({ key: week.key, triggers: [btn], marks: [btn] })
  }

  bindSpotlight(refs, (active) => {
    const week = active !== null ? s.weeks.find((entry) => entry.key === active) : null
    if (!week) {
      caption.textContent = defaultCaption
      return
    }
    caption.textContent = `Week of ${weekRange(week)}: ${formatNumber(week.total)} ${plural(week.total, 'entry', 'entries')} — ${week.problems} ${plural(week.problems, 'problem', 'problems')} and ${week.ideas} ${plural(week.ideas, 'idea', 'ideas')}.`
  })
}

function renderStandoutList() {
  const s = state.stats
  const listEl = $('#standouts-list')
  const caption = $('#standouts-caption')
  if (!s) return
  const isProblem = standoutKind === 'problem'
  const rows = isProblem ? s.topProblems : s.topIdeas
  caption.textContent = isProblem
    ? 'Ranked by average severity from board ratings. Open any row to jump to it on the board.'
    : 'Ranked by the share of “Good idea” votes. Open any row to jump to it on the board.'
  listEl.replaceChildren()
  if (!rows.length) {
    listEl.append(
      make('li', 'board-empty', isProblem ? 'No problems have been rated yet.' : 'No ideas have been voted on yet.')
    )
    return
  }
  rows.forEach((post, index) => {
    const li = make('li')
    const link = make('a', 'board-row')
    link.href = `/?post=${encodeURIComponent(post.id)}#inbox`
    link.title = post.title
    const score = Math.round(num(isProblem ? post.severityPercent : post.goodPercent))
    const votes = num(isProblem ? post.severityCount : post.goodCount) + (isProblem ? 0 : num(post.notGoodCount))
    const scoreWord = isProblem ? 'severity' : 'good idea votes'
    const votesWord = isProblem ? 'ratings' : 'votes'
    link.setAttribute(
      'aria-label',
      `${post.title} — ${score}% ${scoreWord} from ${formatNumber(votes)} ${votesWord}. Open on the board.`
    )
    const rank = make('span', 'board-rank', String(index + 1).padStart(2, '0'))
    const main = make('span', 'board-main')
    main.append(make('span', 'board-title', post.title))
    const metaBits = [`${formatNumber(votes)} ${votesWord}`]
    if (post.country) metaBits.push(String(post.country))
    main.append(make('span', 'board-meta', metaBits.join(' · ')))
    const scoreEl = make('span', 'board-score')
    scoreEl.append(make('strong', 'board-score-num', `${score}%`), make('span', 'board-score-label', isProblem ? 'severity' : 'good'))
    const go = make('span', 'board-go')
    go.append(icon('arrow-right'))
    link.append(rank, main, scoreEl, go)
    li.append(link)
    listEl.append(li)
  })
}

function renderPlacesMore(total) {
  if (!els.placesMore || !els.placesMoreBtn) return
  const hasMore = total > PLACES_PREVIEW
  els.placesMore.hidden = !hasMore
  if (!hasMore) return
  const remaining = total - PLACES_PREVIEW
  const shown = placesExpanded ? total : PLACES_PREVIEW
  els.placesMoreLabel.textContent = placesExpanded ? 'Show top 10' : `Load more (${remaining} more)`
  els.placesMoreBtn.setAttribute('aria-expanded', String(placesExpanded))
  els.placesMoreNote.textContent = `Showing ${shown} of ${total} ${plural(total, 'place', 'places')}`
}

function renderPlacesList() {
  const s = state.stats
  const listEl = $('#places-list')
  const caption = $('#places-caption')
  const badge = $('#places-badge')
  const srEl = $('#places-sr')
  if (!s || !s.places.length) {
    listEl.replaceChildren()
    if (els.placesMore) els.placesMore.hidden = true
    return
  }
  const allPlaces = s.places.slice()
  if (placeSort === 'name') {
    allPlaces.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }))
  } else {
    allPlaces.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }))
  }
  const places = placesExpanded ? allPlaces : allPlaces.slice(0, PLACES_PREVIEW)
  const namedCount = s.places.filter((place) => place.linkable).length
  badge.textContent = `${namedCount} ${plural(namedCount, 'place', 'places')}`
  srEl.replaceChildren(
    srTable(
      'Entries by place',
      ['Place', 'Problems', 'Ideas', 'Total'],
      places.map((place) => [place.name, place.problems, place.ideas, place.total])
    )
  )
  caption.textContent = s.leadPlace
    ? `${s.leadPlace.name} leads with ${formatNumber(s.leadPlace.total)} ${plural(s.leadPlace.total, 'entry', 'entries')}. Pick a place to open it on the board.`
    : 'No places have been named yet.'

  const max = Math.max(...allPlaces.map((place) => place.total), 1)
  listEl.replaceChildren()
  for (const place of places) {
    const row = place.linkable ? make('a', 'place-row') : make('div', 'place-row is-static')
    const label = `${place.name}: ${formatNumber(place.total)} ${plural(place.total, 'entry', 'entries')} — ${place.problems} ${plural(place.problems, 'problem', 'problems')} and ${place.ideas} ${plural(place.ideas, 'idea', 'ideas')}`
    if (place.linkable) {
      row.href = `/?place=${encodeURIComponent(place.name)}#inbox`
      row.setAttribute('aria-label', `${label}. Open on the board.`)
    }
    row.title = label
    const bar = make('span', 'place-bar')
    bar.setAttribute('aria-hidden', 'true')
    const pFill = make('span', 'place-fill c-problem')
    pFill.style.setProperty('--w', `${sharePct(place.problems, max)}%`)
    const iFill = make('span', 'place-fill c-idea')
    iFill.style.setProperty('--w', `${sharePct(place.ideas, max)}%`)
    bar.append(pFill, iFill)
    row.append(make('span', 'place-name', place.name), bar, make('span', 'place-count', formatNumber(place.total)))
    listEl.append(row)
  }
  renderPlacesMore(allPlaces.length)
}

// ---------- State & loading ----------

const PLACES_PREVIEW = 10

const state = { loading: false, stats: null }
let standoutKind = 'problem'
let placeSort = 'count'
let placesExpanded = false

const els = {
  loading: $('#stats-loading'),
  error: $('#stats-error'),
  errorText: $('#stats-error-text'),
  empty: $('#stats-empty'),
  content: $('#stats-content'),
  refresh: $('#stats-refresh'),
  emptyRefresh: $('#stats-empty-refresh'),
  retry: $('#stats-retry'),
  updated: $('#stats-updated'),
  pulseList: $('#pulse-list'),
  placesMore: $('#places-more'),
  placesMoreBtn: $('#places-more-btn'),
  placesMoreLabel: $('#places-more-label'),
  placesMoreNote: $('#places-more-note'),
}

function setView(view) {
  els.loading.hidden = view !== 'loading'
  els.error.hidden = view !== 'error'
  els.empty.hidden = view !== 'empty'
  els.content.hidden = view !== 'content'
}

function applyStats(posts) {
  const stats = computeStats(posts)
  if (stats.total === 0) {
    // An empty board is not a count we can "keep" if a later refresh fails.
    state.stats = null
    setView('empty')
    els.pulseList.replaceChildren(make('p', 'pulse-loading', 'Nothing on the board yet.'))
    return
  }
  state.stats = stats
  renderKpis(stats)
  renderPulse(stats)
  renderRegions(stats)
  renderFixes(stats)
  renderSeverity(stats)
  renderIdeas(stats)
  renderWeeks(stats)
  renderStandoutList()
  renderPlacesList()
  setView('content')
}

async function loadStats() {
  if (state.loading) return
  state.loading = true
  const firstLoad = !state.stats
  const refreshButtons = [els.refresh, els.emptyRefresh].filter(Boolean)
  for (const button of refreshButtons) {
    button.disabled = true
    button.classList.add('is-loading')
  }
  if (els.refresh) els.refresh.setAttribute('aria-busy', 'true')
  if (firstLoad) {
    els.errorText.textContent = ''
    setView('loading')
  }
  try {
    const posts = []
    let offset = 0
    for (let page = 0; page < 6; page += 1) {
      const data = await requestJson(`/api/posts?limit=100&offset=${offset}`, {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      })
      if (!data || !Array.isArray(data.posts)) {
        throw new Error('The board sent an unexpected reply. Please try again.')
      }
      posts.push(...data.posts)
      if (!data.pagination || !data.pagination.hasMore) break
      offset += data.posts.length
      if (data.posts.length === 0) break
    }
    const refreshed = Boolean(state.stats)
    applyStats(posts)
    els.updated.textContent = refreshed ? `Updated at ${timeLabel()}` : 'Updated just now'
    if (refreshed) announce('Stats refreshed.')
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : 'Could not count the board. Please try again.'
    if (state.stats) {
      announce(`Couldn't refresh. Showing the last count. ${message}`)
    } else {
      els.errorText.textContent = message
      els.pulseList.replaceChildren(make('p', 'pulse-loading', 'The board could not be read.'))
      setView('error')
    }
  } finally {
    state.loading = false
    for (const button of refreshButtons) {
      button.disabled = false
      button.classList.remove('is-loading')
    }
    if (els.refresh) els.refresh.removeAttribute('aria-busy')
  }
}

// ---------- Theme ----------

const themeToggle = $('#theme-toggle')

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
  if (themeToggle) {
    const label = `Switch to ${nextTheme === 'dark' ? 'light' : 'dark'} mode`
    themeToggle.setAttribute('aria-label', label)
    themeToggle.title = label
  }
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

// ---------- Wiring ----------

function bindEvents() {
  if (themeToggle) {
    themeToggle.addEventListener('click', () => {
      applyTheme(currentTheme() === 'dark' ? 'light' : 'dark', true)
    })
  }

  if (els.refresh) els.refresh.addEventListener('click', () => loadStats())
  if (els.retry) els.retry.addEventListener('click', () => loadStats())
  if (els.emptyRefresh) els.emptyRefresh.addEventListener('click', () => loadStats())

  const toTopBtn = $('#to-top')
  if (toTopBtn) {
    toTopBtn.addEventListener('click', () => {
      const keyboard = toTopBtn.matches(':focus-visible')
      window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
      if (keyboard) $('.brand')?.focus({ preventScroll: true })
    })
  }

  const boardTabs = Array.from(document.querySelectorAll('.board-tab'))
  for (const tab of boardTabs) {
    tab.addEventListener('click', () => {
      const next = tab.dataset.board === 'idea' ? 'idea' : 'problem'
      if (next === standoutKind) return
      standoutKind = next
      for (const other of boardTabs) other.setAttribute('aria-pressed', String(other === tab))
      renderStandoutList()
      const list = $('#standouts-list')
      list.classList.remove('is-swap')
      if (!prefersReducedMotion()) {
        void list.offsetWidth
        list.classList.add('is-swap')
      }
    })
  }

  const sortButtons = Array.from(document.querySelectorAll('[data-place-sort]'))
  for (const button of sortButtons) {
    button.addEventListener('click', () => {
      const next = button.dataset.placeSort === 'name' ? 'name' : 'count'
      if (next === placeSort) return
      placeSort = next
      placesExpanded = false
      for (const other of sortButtons) other.setAttribute('aria-pressed', String(other === button))
      renderPlacesList()
    })
  }

  if (els.placesMoreBtn) {
    els.placesMoreBtn.addEventListener('click', () => {
      const wasExpanded = placesExpanded
      placesExpanded = !placesExpanded
      renderPlacesList()
      if (wasExpanded) {
        els.placesMoreBtn.scrollIntoView({
          block: 'nearest',
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        })
      }
      const total = state.stats ? state.stats.places.length : 0
      announce(placesExpanded ? `Showing all ${total} places.` : 'Showing the top 10 places.')
    })
  }
}

initTheme()
bindEvents()
initSectionGlow(prefersReducedMotion)
loadStats()
