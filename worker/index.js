// Curebox API + static asset handler for Freebuff Sites.
// Storage: one D1 database bound as env.DB (tables: posts, ratings).

import { SAMPLE_POSTS } from './seed-posts.js'
import { detectAbuse } from '../shared/profanity.js'

const KINDS = new Set(['problem', 'idea'])
const VOTER_RE = /^[A-Za-z0-9-]{16,64}$/
const ID_RE = /^[A-Za-z0-9-]{1,64}$/
const MAX_BODY_CHARS = 10_000
const MAX_POSTS = 500
const MAX_PAGE_SIZE = 100
const DEFAULT_PAGE_SIZE = 50
const TRENDING_DAYS = 7
const REPORT_HIDE_THRESHOLD = 3
const RATE_LIMITS = {
  create: { limit: 5, windowMs: 60_000 },
  read: { limit: 60, windowMs: 60_000 },
  vote: { limit: 150, windowMs: 60_000 },
  report: { limit: 20, windowMs: 10 * 60_000 },
}
const RATE_LIMIT_CLEANUP_CHANCE = 0.02
const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'cross-origin-resource-policy': 'same-origin',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
}
const ASSET_CSP =
  "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' https://challenges.cloudflare.com; style-src 'self'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com"
const ASSET_SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
  'x-permitted-cross-domain-policies': 'none',
  'content-security-policy': ASSET_CSP,
}
// ---------- Starter-vote helpers ----------

const HOUR_MS = 3_600_000
const DAY_MS = 86_400_000

// Spread a post's target score across `votes` whole-star ratings (1–5) whose average matches as closely as possible.
function seededStars(votes, targetPercent) {
  const total = Math.max(votes, Math.min(votes * 5, Math.round((votes * 5 * targetPercent) / 100)))
  const stars = new Array(votes).fill(Math.floor(total / votes))
  let extra = total - stars.reduce((sum, value) => sum + value, 0)
  for (let index = 0; extra > 0; index = (index + 1) % votes) {
    if (stars[index] < 5) {
      stars[index] += 1
      extra -= 1
    }
  }
  return stars
}

// Deterministic starter ratings for a sample post. `recent` of them fall inside the 7-day trending window.
function sampleRatingRows(post, now) {
  const seed = post.seed
  if (!seed || !seed.votes) return []
  const votes = Math.max(1, Math.min(60, Number(seed.votes) || 0))
  const recent = Math.max(0, Math.min(votes, Number(seed.recent) || 0))

  let values
  if (post.kind === 'problem') {
    values = seededStars(votes, Number(seed.score) || 0)
  } else {
    const good = Math.max(0, Math.min(votes, Math.round((votes * (Number(seed.score) || 0)) / 100)))
    values = [
      ...new Array(good).fill(1),
      ...new Array(votes - good).fill(0),
    ]
  }

  return values.map((value, index) => {
    const age =
      index < recent
        ? Math.round((((index + 1) / (recent + 0.25)) * 5.5) * DAY_MS)
        : Math.round((9 + ((index - recent) * 5) % 17) * DAY_MS + ((index * 7) % 11) * HOUR_MS)
    const at = new Date(now - age).toISOString()
    return { voter: `seed-${post.id}-${index + 1}`, value, at }
  })
}

// ---------- Schema and data upgrades ----------

let schemaReady = null

function ensureSchema(db) {
  if (!schemaReady) {
    schemaReady = initSchema(db).catch((error) => {
      schemaReady = null
      throw error
    })
  }
  return schemaReady
}

async function initSchema(db) {
  const statements = [
    db.prepare(`
      CREATE TABLE IF NOT EXISTS posts (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL CHECK (kind IN ('problem', 'idea')),
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        country TEXT NOT NULL DEFAULT '',
        is_sample INTEGER NOT NULL DEFAULT 0,
        severity_sum INTEGER NOT NULL DEFAULT 0,
        severity_count INTEGER NOT NULL DEFAULT 0,
        good_count INTEGER NOT NULL DEFAULT 0,
        not_good_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS ratings (
        post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        voter_id TEXT NOT NULL,
        value INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (post_id, voter_id)
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS me_toos (
        post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        voter_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (post_id, voter_id)
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS reports (
        post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        voter_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (post_id, voter_id)
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS rate_limits (
        bucket TEXT PRIMARY KEY,
        window_start INTEGER NOT NULL,
        count INTEGER NOT NULL
      )
    `),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_posts_created ON posts(created_at DESC)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_ratings_post ON ratings(post_id)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_ratings_recent ON ratings(post_id, updated_at)'),
    ...SAMPLE_POSTS.map((post) =>
      db
        .prepare(`
          INSERT OR IGNORE INTO posts
            (id, kind, title, description, country, is_sample, created_at)
          VALUES (?, ?, ?, ?, ?, 1, ?)
        `)
        .bind(post.id, post.kind, post.title, post.description, post.country, post.createdAt)
    ),
  ]
  await db.batch(statements)

  // Upgrade databases created by older versions:
  // add the "not for me" total, the linked problem and the hidden flag,
  // and fold app ideas into Ideas.
  const tableInfo = await db.prepare('PRAGMA table_info(posts)').all()
  const columns = new Set((tableInfo.results || []).map((column) => column.name))
  const upgrades = [
    ['not_good_count', 'INTEGER NOT NULL DEFAULT 0'],
    ['fix_for', "TEXT NOT NULL DEFAULT ''"],
    ['is_hidden', 'INTEGER NOT NULL DEFAULT 0'],
    ['owner_id', "TEXT NOT NULL DEFAULT ''"],
  ]
  for (const [name, definition] of upgrades) {
    if (columns.has(name)) continue
    try {
      await db.prepare(`ALTER TABLE posts ADD COLUMN ${name} ${definition}`).run()
    } catch (error) {
      if (!/duplicate column/i.test(String(error && error.message))) throw error
    }
  }
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_posts_fix_for ON posts(fix_for)').run()
  await db.prepare("UPDATE posts SET kind = 'idea' WHERE kind = 'app'").run()

  await seedSampleActivity(db)
}

// Give sample posts their starter ratings, "Me too" counts and linked fixes.
// Everything is idempotent, so it is safe on every cold start and on databases created by older versions.
async function seedSampleActivity(db) {
  const links = SAMPLE_POSTS.filter((post) => post.kind === 'idea' && post.fixFor).map((post) =>
    db
      .prepare("UPDATE posts SET fix_for = ? WHERE id = ? AND is_sample = 1 AND fix_for = ''")
      .bind(post.fixFor, post.id)
  )
  if (links.length) await db.batch(links)

  const now = Date.now()
  const ratings = []
  const meToos = []
  for (const post of SAMPLE_POSTS) {
    for (const row of sampleRatingRows(post, now)) ratings.push({ postId: post.id, ...row })
    const count = Math.max(0, Math.min(40, Number(post.meToo) || 0))
    for (let index = 0; index < count; index += 1) {
      meToos.push({
        postId: post.id,
        voter: `seed-metoo-${post.id}-${index + 1}`,
        at: new Date(now - (index + 1) * 11 * HOUR_MS).toISOString(),
      })
    }
  }

  const statements = []
  // D1 caps bound parameters per statement at 100, so insert 20 rows (5 binds each) at a time.
  for (let start = 0; start < ratings.length; start += 20) {
    const chunk = ratings.slice(start, start + 20)
    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO ratings (post_id, voter_id, value, created_at, updated_at) VALUES ${chunk
            .map(() => '(?, ?, ?, ?, ?)')
            .join(', ')}`
        )
        .bind(...chunk.flatMap((row) => [row.postId, row.voter, row.value, row.at, row.at]))
    )
  }
  for (let start = 0; start < meToos.length; start += 20) {
    const chunk = meToos.slice(start, start + 20)
    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO me_toos (post_id, voter_id, created_at) VALUES ${chunk
            .map(() => '(?, ?, ?)')
            .join(', ')}`
        )
        .bind(...chunk.flatMap((row) => [row.postId, row.voter, row.at]))
    )
  }
  for (const post of SAMPLE_POSTS) {
    statements.push(
      db
        .prepare(
          `UPDATE posts SET
             severity_sum = (SELECT COALESCE(SUM(value), 0) FROM ratings WHERE post_id = posts.id AND ? = 'problem'),
             severity_count = (SELECT COUNT(*) FROM ratings WHERE post_id = posts.id AND ? = 'problem'),
             good_count = (SELECT COUNT(*) FROM ratings WHERE post_id = posts.id AND value = 1 AND ? = 'idea'),
             not_good_count = (SELECT COUNT(*) FROM ratings WHERE post_id = posts.id AND value = 0 AND ? = 'idea')
           WHERE id = ? AND is_sample = 1`
        )
        .bind(post.kind, post.kind, post.kind, post.kind, post.id)
    )
  }
  if (statements.length) await db.batch(statements)
}

// ---------- Helpers ----------

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...SECURITY_HEADERS,
      ...extraHeaders,
    },
  })
}

function isLocalHost(hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]'
}

function needsHttps(request, url) {
  if (isLocalHost(url.hostname)) return false
  const forwarded = (request.headers.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase()
  if (forwarded === 'http') return true
  const visitor = request.headers.get('cf-visitor')
  if (visitor) {
    try {
      const parsed = JSON.parse(visitor)
      if (parsed && parsed.scheme === 'http') return true
    } catch {
      // Ignore a malformed header.
    }
  }
  return false
}

function isSameOrigin(request) {
  const origin = request.headers.get('origin')
  if (origin) {
    try {
      if (new URL(origin).origin !== new URL(request.url).origin) return false
    } catch {
      return false
    }
  }
  if (request.headers.get('sec-fetch-site') === 'cross-site') return false
  return true
}

async function readJson(request, maxChars = MAX_BODY_CHARS) {
  const declared = Number(request.headers.get('content-length') || 0)
  if (declared > maxChars) {
    return { error: 'The message is too large.', status: 413 }
  }
  let text
  try {
    text = await request.text()
  } catch {
    return { error: 'Could not read the request body.', status: 400 }
  }
  if (text.length > maxChars) {
    return { error: 'The message is too large.', status: 413 }
  }
  let body
  try {
    body = JSON.parse(text)
  } catch {
    return { error: 'Request body must be valid JSON.', status: 400 }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Request body must be a JSON object.', status: 400 }
  }
  return { body }
}

function clientIp(request) {
  const ip =
    request.headers.get('cf-connecting-ip') ||
    (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() ||
    'unknown'
  return ip.slice(0, 64)
}

// Store only a hash of the IP address in the rate limit table, never the raw IP.
async function clientKey(request) {
  const data = new TextEncoder().encode(`curebox-rate:${clientIp(request)}`)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest))
    .slice(0, 16)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

async function checkRateLimit(request, db, action) {
  const { limit, windowMs } = RATE_LIMITS[action]
  const now = Date.now()
  const cutoff = now - windowMs
  const bucket = `${action}:${await clientKey(request)}`

  const row = await db
    .prepare(
      `
        INSERT INTO rate_limits (bucket, window_start, count)
        VALUES (?, ?, 1)
        ON CONFLICT(bucket) DO UPDATE SET
          count = CASE WHEN rate_limits.window_start <= ? THEN 1 ELSE rate_limits.count + 1 END,
          window_start = CASE WHEN rate_limits.window_start <= ? THEN ? ELSE rate_limits.window_start END
        RETURNING count, window_start
      `
    )
    .bind(bucket, now, cutoff, cutoff, now)
    .first()

  if (Math.random() < RATE_LIMIT_CLEANUP_CHANCE) {
    await db
      .prepare('DELETE FROM rate_limits WHERE window_start < ?')
      .bind(now - 86_400_000)
      .run()
  }

  const count = Number(row && row.count) || 0
  if (count > limit) {
    const resetAt = Number(row && row.window_start) + windowMs
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((resetAt - now) / 1000)) }
  }
  return { allowed: true }
}

function tooManyRequests(retryAfter) {
  return json(
    { error: 'Too many requests. Please wait a moment and try again.' },
    429,
    { 'Retry-After': String(Math.max(1, Math.ceil(retryAfter))) }
  )
}

function charLength(value) {
  return Array.from(value).length
}

function isString(value) {
  return typeof value === 'string'
}

function cleanLine(value) {
  if (typeof value !== 'string') return ''
  return value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function cleanParagraph(value) {
  if (typeof value !== 'string') return ''
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .trim()
}

function recentCutoff() {
  return new Date(Date.now() - TRENDING_DAYS * 86_400_000).toISOString()
}

function rowToPost(row, voterId = '') {
  const isProblem = row.kind === 'problem'
  const severityPercent =
    isProblem && row.severity_count > 0
      ? Math.round((row.severity_sum / (row.severity_count * 5)) * 100)
      : null

  const goodCount = isProblem ? 0 : Number(row.good_count) || 0
  const notGoodCount = isProblem ? 0 : Number(row.not_good_count) || 0
  const ideaTotal = goodCount + notGoodCount
  const goodPercent =
    !isProblem && ideaTotal > 0 ? Math.round((goodCount / ideaTotal) * 100) : null

  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    description: row.description,
    country: row.country,
    isSample: Boolean(row.is_sample),
    fixFor: row.fix_for || '',
    createdAt: row.created_at,
    severitySum: isProblem ? row.severity_sum : 0,
    severityCount: isProblem ? row.severity_count : 0,
    severityPercent,
    goodCount,
    notGoodCount,
    ideaTotal,
    goodPercent,
    meTooCount: Number(row.me_too_count) || 0,
    userMeToo: Boolean(row.user_me_too),
    recentVotes: Number(row.recent_votes) || 0,
    userRating: row.user_rating ?? null,
    isOwner: Boolean(row.owner_id && voterId && row.owner_id === voterId),
  }
}

function voterFromRequest(request) {
  const raw = request.headers.get('x-voter-id') || ''
  return VOTER_RE.test(raw) ? raw : ''
}

// The first three placeholders are the trending cutoff and the browser ID
// (for ratings, then for "me too"). Callers bind (cutoff, voterId, voterId, ...extra).
const SELECT_POST = `
  SELECT p.*,
    r.value AS user_rating,
    (
      SELECT COUNT(*)
      FROM ratings rt
      WHERE rt.post_id = p.id AND rt.updated_at >= ?
    ) AS recent_votes,
    (
      SELECT COUNT(*)
      FROM me_toos mt
      WHERE mt.post_id = p.id
    ) AS me_too_count,
    (
      SELECT COUNT(*)
      FROM me_toos mu
      WHERE mu.post_id = p.id AND mu.voter_id = ?
    ) AS user_me_too
  FROM posts p
  LEFT JOIN ratings r ON r.post_id = p.id AND r.voter_id = ?
`

async function getPost(db, id, voterId) {
  const row = await db
    .prepare(`${SELECT_POST} WHERE p.is_hidden = 0 AND p.id = ?`)
    .bind(recentCutoff(), voterId, voterId, id)
    .first()
  return row ? rowToPost(row, voterId) : null
}

// ---------- Route handlers ----------

async function listPosts(request, db) {
  const readLimit = await checkRateLimit(request, db, 'read')
  if (!readLimit.allowed) return tooManyRequests(readLimit.retryAfter)
  const voterId = voterFromRequest(request)
  const url = new URL(request.url)

  // Page through the list so one request cannot ask for the whole table.
  let limit = Math.floor(Number(url.searchParams.get('limit') ?? DEFAULT_PAGE_SIZE))
  if (!Number.isFinite(limit)) limit = DEFAULT_PAGE_SIZE
  limit = Math.min(MAX_PAGE_SIZE, Math.max(1, limit))
  let offset = Math.floor(Number(url.searchParams.get('offset') ?? 0))
  if (!Number.isFinite(offset) || offset < 0) offset = 0

  if (offset >= MAX_POSTS) {
    return json({ posts: [], pagination: { limit, offset, hasMore: false } })
  }
  const { results } = await db
    .prepare(`${SELECT_POST} WHERE p.is_hidden = 0 ORDER BY p.created_at DESC, p.id DESC LIMIT ? OFFSET ?`)
    .bind(recentCutoff(), voterId, voterId, limit + 1, offset)
    .all()
  const rows = results || []
  const hasMore = rows.length > limit
  return json({
    posts: rows.slice(0, limit).map((row) => rowToPost(row, voterId)),
    pagination: { limit, offset, hasMore },
  })
}

async function verifyTurnstile(request, env, token) {
  const secret = env.TURNSTILE_SECRET_KEY
  // Without a secret, the bot check is off (local development only).
  if (!secret) return { ok: true }
  if (typeof token !== 'string' || token.length < 10 || token.length > 2048) {
    return { ok: false }
  }
  let response
  try {
    const form = new URLSearchParams({
      secret,
      response: token,
      remoteip: clientIp(request),
    })
    response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    })
  } catch {
    return { ok: false }
  }
  if (!response.ok) return { ok: false }
  let outcome = null
  try {
    outcome = await response.json()
  } catch {
    outcome = null
  }
  return { ok: Boolean(outcome && outcome.success === true) }
}

async function createPost(request, db, env) {
  if (!isSameOrigin(request)) {
    return json({ error: 'This request must come from the Curebox page.' }, 403)
  }
  const createLimit = await checkRateLimit(request, db, 'create')
  if (!createLimit.allowed) return tooManyRequests(createLimit.retryAfter)
  const parsed = await readJson(request)
  if (parsed.error) return json({ error: parsed.error }, parsed.status)

  const { body } = parsed

  // Hidden honeypot field: real visitors never see or fill it.
  if (isString(body.website) && body.website.trim() !== '') {
    return json({ error: 'Could not send this entry. Please try again.' }, 400)
  }
  if (
    (body.kind !== undefined && !isString(body.kind)) ||
    (body.title !== undefined && !isString(body.title)) ||
    (body.description !== undefined && !isString(body.description)) ||
    (body.country !== undefined && !isString(body.country)) ||
    (body.fixFor !== undefined && !isString(body.fixFor)) ||
    (body.turnstileToken !== undefined && !isString(body.turnstileToken))
  ) {
    return json({ error: 'Check the form fields and try again.' }, 400)
  }

  let kind = isString(body.kind) ? body.kind.trim().toLowerCase() : ''
  if (kind === 'app') kind = 'idea' // Old clients and bookmarks.
  const title = cleanLine(body.title)
  const description = cleanParagraph(body.description)
  const country = cleanLine(body.country)

  if (!KINDS.has(kind)) {
    return json({ error: 'Choose an inbox: a problem or an idea.' }, 400)
  }
  if (charLength(title) < 5 || charLength(title) > 100) {
    return json({ error: 'Add a title with 5 to 100 characters.' }, 400)
  }
  if (charLength(description) < 15 || charLength(description) > 800) {
    return json({ error: 'Add a description with 15 to 800 characters.' }, 400)
  }
  if (charLength(country) > 60) {
    return json({ error: 'Keep the place name under 60 characters.' }, 400)
  }
  if (detectAbuse(title, description, country)) {
    return json(
      { error: 'Please remove rude, vulgar or abusive words and try again.' },
      400
    )
  }

  let fixFor = kind === 'idea' ? cleanLine(body.fixFor) : ''
  if (fixFor) {
    if (!ID_RE.test(fixFor)) {
      return json({ error: 'Choose a problem from the list.' }, 400)
    }
    const target = await db
      .prepare('SELECT id, kind, is_hidden FROM posts WHERE id = ?')
      .bind(fixFor)
      .first()
    if (!target || target.kind !== 'problem' || target.is_hidden) {
      return json({ error: 'That problem is no longer in the box.' }, 400)
    }
  }

  const bot = await verifyTurnstile(request, env, body.turnstileToken)
  if (!bot.ok) {
    return json({ error: 'The bot check failed. Refresh the page and try again.' }, 403)
  }

  // Block exact repeats so the same entry does not skew the board.
  const duplicate = await db
    .prepare(
      `SELECT id FROM posts
       WHERE is_hidden = 0 AND lower(trim(title)) = lower(?) AND lower(trim(description)) = lower(?)
       LIMIT 1`
    )
    .bind(title, description)
    .first()
  if (duplicate) {
    return json({ error: 'That entry is already on the board.' }, 409)
  }

  const voterId = voterFromRequest(request)
  const id = crypto.randomUUID()
  const createdAt = new Date().toISOString()
  await db
    .prepare(`
      INSERT INTO posts (id, kind, title, description, country, is_sample, fix_for, owner_id, created_at)
      VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)
    `)
    .bind(id, kind, title, description, country, fixFor, voterId, createdAt)
    .run()

  const post = await getPost(db, id, voterId)
  return json({ post }, 201)
}

async function ratePost(request, db, postId) {
  if (!isSameOrigin(request)) {
    return json({ error: 'This request must come from the Curebox page.' }, 403)
  }
  const voteLimit = await checkRateLimit(request, db, 'vote')
  if (!voteLimit.allowed) return tooManyRequests(voteLimit.retryAfter)
  const voterId = voterFromRequest(request)
  if (!voterId) {
    return json({ error: 'A valid browser ID is required to rate.' }, 400)
  }
  const parsed = await readJson(request)
  if (parsed.error) return json({ error: parsed.error }, parsed.status)

  const post = await db
    .prepare('SELECT id, kind, is_hidden FROM posts WHERE id = ?')
    .bind(postId)
    .first()
  if (!post || post.is_hidden) return json({ error: 'This post no longer exists.' }, 404)

  const isProblem = post.kind === 'problem'
  const value = parsed.body.value
  const isRemoval = value === null
  const validValue =
    isRemoval || (isProblem ? Number.isInteger(value) && value >= 1 && value <= 5 : value === 0 || value === 1)

  if (!validValue) {
    return json(
      {
        error: isProblem
          ? 'Choose a severity from 1 to 5.'
          : 'For an idea, send 1 for good idea, 0 for not for me, or null to remove your vote.',
      },
      400
    )
  }

  const now = new Date().toISOString()
  const statements = []

  if (isRemoval) {
    statements.push(
      db.prepare('DELETE FROM ratings WHERE post_id = ? AND voter_id = ?').bind(postId, voterId)
    )
  } else {
    statements.push(
      db
        .prepare(`
          INSERT INTO ratings (post_id, voter_id, value, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(post_id, voter_id) DO UPDATE SET
            value = excluded.value,
            updated_at = excluded.updated_at
        `)
        .bind(postId, voterId, value, now, now)
    )
  }

  if (isProblem) {
    statements.push(
      db
        .prepare(`
          UPDATE posts SET
            severity_sum = (SELECT COALESCE(SUM(value), 0) FROM ratings WHERE post_id = ?),
            severity_count = (SELECT COUNT(*) FROM ratings WHERE post_id = ?),
            good_count = 0,
            not_good_count = 0
          WHERE id = ?
        `)
        .bind(postId, postId, postId)
    )
  } else {
    statements.push(
      db
        .prepare(`
          UPDATE posts SET
            good_count = (SELECT COUNT(*) FROM ratings WHERE post_id = ? AND value = 1),
            not_good_count = (SELECT COUNT(*) FROM ratings WHERE post_id = ? AND value = 0),
            severity_sum = 0,
            severity_count = 0
          WHERE id = ?
        `)
        .bind(postId, postId, postId)
    )
  }

  await db.batch(statements)
  const updated = await getPost(db, postId, voterId)
  return json({ post: updated })
}

async function meTooPost(request, db, postId) {
  if (!isSameOrigin(request)) {
    return json({ error: 'This request must come from the Curebox page.' }, 403)
  }
  const voteLimit = await checkRateLimit(request, db, 'vote')
  if (!voteLimit.allowed) return tooManyRequests(voteLimit.retryAfter)
  const voterId = voterFromRequest(request)
  if (!voterId) {
    return json({ error: 'A valid browser ID is required.' }, 400)
  }
  const parsed = await readJson(request)
  if (parsed.error) return json({ error: parsed.error }, parsed.status)

  const post = await db
    .prepare('SELECT id, kind, is_hidden FROM posts WHERE id = ?')
    .bind(postId)
    .first()
  if (!post || post.is_hidden) return json({ error: 'This post no longer exists.' }, 404)
  if (post.kind !== 'problem') {
    return json({ error: 'Me too is only for problems.' }, 400)
  }

  const value = parsed.body.value
  if (typeof value !== 'boolean') {
    return json({ error: 'Send true to add a me too, or false to remove it.' }, 400)
  }

  if (value) {
    await db
      .prepare('INSERT OR IGNORE INTO me_toos (post_id, voter_id, created_at) VALUES (?, ?, ?)')
      .bind(postId, voterId, new Date().toISOString())
      .run()
  } else {
    await db
      .prepare('DELETE FROM me_toos WHERE post_id = ? AND voter_id = ?')
      .bind(postId, voterId)
      .run()
  }

  const updated = await getPost(db, postId, voterId)
  return json({ post: updated })
}

async function reportPost(request, db, postId) {
  if (!isSameOrigin(request)) {
    return json({ error: 'This request must come from the Curebox page.' }, 403)
  }
  const reportLimit = await checkRateLimit(request, db, 'report')
  if (!reportLimit.allowed) return tooManyRequests(reportLimit.retryAfter)
  const voterId = voterFromRequest(request)
  if (!voterId) {
    return json({ error: 'A valid browser ID is required to report.' }, 400)
  }

  const post = await db.prepare('SELECT id, is_hidden FROM posts WHERE id = ?').bind(postId).first()
  if (!post) return json({ error: 'This post no longer exists.' }, 404)
  if (post.is_hidden) return json({ reported: true, hidden: true })

  await db
    .prepare('INSERT OR IGNORE INTO reports (post_id, voter_id, created_at) VALUES (?, ?, ?)')
    .bind(postId, voterId, new Date().toISOString())
    .run()
  const countRow = await db
    .prepare('SELECT COUNT(*) AS total FROM reports WHERE post_id = ?')
    .bind(postId)
    .first()
  const hidden = Number(countRow && countRow.total) >= REPORT_HIDE_THRESHOLD
  if (hidden) {
    await db.prepare('UPDATE posts SET is_hidden = 1 WHERE id = ?').bind(postId).run()
  }
  return json({ reported: true, hidden })
}

// ---------- Static assets ----------

async function serveAsset(request, env) {
  if (!env.ASSETS) {
    return new Response('Not found', { status: 404, headers: ASSET_SECURITY_HEADERS })
  }
  const response = await env.ASSETS.fetch(request)
  const headers = new Headers(response.headers)
  for (const [name, value] of Object.entries(ASSET_SECURITY_HEADERS)) {
    if (!headers.has(name)) headers.set(name, value)
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

// ---------- Entry point ----------

export default {
  async fetch(request, env) {
    const url = new URL(request.url)

    if (needsHttps(request, url)) {
      const secureUrl = `https://${url.host}${url.pathname}${url.search}`
      return new Response(null, {
        status: 301,
        headers: {
          Location: secureUrl,
          'strict-transport-security': 'max-age=31536000; includeSubDomains',
        },
      })
    }

    if (!url.pathname.startsWith('/api/')) {
      return serveAsset(request, env)
    }

    // The API is same-origin only. No CORS headers are sent.
    if (!isSameOrigin(request)) {
      return json({ error: 'This request must come from the Curebox page.' }, 403)
    }

    if (url.pathname === '/api/config') {
      if (request.method !== 'GET') {
        return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET' })
      }
      return json({ turnstileSiteKey: env.TURNSTILE_SITE_KEY || '' })
    }

    if (!env.DB) {
      return json({ error: 'The inbox database is not ready yet. Please try again soon.' }, 503)
    }

    try {
      await ensureSchema(env.DB)

      if (url.pathname === '/api/posts') {
        if (request.method === 'GET') return await listPosts(request, env.DB)
        if (request.method === 'POST') return await createPost(request, env.DB, env)
        return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET, POST' })
      }

      const postMatch = url.pathname.match(/^\/api\/posts\/([^/]+)$/)
      if (postMatch) {
        if (!ID_RE.test(postMatch[1])) return json({ error: 'Not found.' }, 404)
        // Public visitors cannot edit or delete entries.
        return json({ error: 'Entries cannot be edited or removed.' }, 403)
      }

      const rateMatch = url.pathname.match(/^\/api\/posts\/([^/]+)\/rate$/)
      if (rateMatch) {
        if (!ID_RE.test(rateMatch[1])) return json({ error: 'Not found.' }, 404)
        if (request.method !== 'POST') {
          return json({ error: 'Method not allowed.' }, 405, { Allow: 'POST' })
        }
        return await ratePost(request, env.DB, rateMatch[1])
      }

      const meTooMatch = url.pathname.match(/^\/api\/posts\/([^/]+)\/metoo$/)
      if (meTooMatch) {
        if (!ID_RE.test(meTooMatch[1])) return json({ error: 'Not found.' }, 404)
        if (request.method !== 'POST') {
          return json({ error: 'Method not allowed.' }, 405, { Allow: 'POST' })
        }
        return await meTooPost(request, env.DB, meTooMatch[1])
      }

      const reportMatch = url.pathname.match(/^\/api\/posts\/([^/]+)\/report$/)
      if (reportMatch) {
        if (!ID_RE.test(reportMatch[1])) return json({ error: 'Not found.' }, 404)
        if (request.method !== 'POST') {
          return json({ error: 'Method not allowed.' }, 405, { Allow: 'POST' })
        }
        return await reportPost(request, env.DB, reportMatch[1])
      }

      return json({ error: 'Not found.' }, 404)
    } catch (error) {
      console.error('Curebox API error:', error && error.stack ? error.stack : error)
      return json({ error: 'Something went wrong on our side. Please try again.' }, 500)
    }
  },
}
