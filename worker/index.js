// Curebox API + static asset handler for Freebuff Sites.
// Storage: one D1 database bound as env.DB (tables: posts, ratings).

import { SAMPLE_POSTS } from './seed-posts.js'
import { detectAbuse } from '../shared/profanity.js'

const KINDS = new Set(['problem', 'idea'])
const VOTER_RE = /^[A-Za-z0-9-]{16,64}$/
const ID_RE = /^[A-Za-z0-9-]{1,64}$/
const VOTER_COOKIE = 'curebox_voter'
const VOTER_COOKIE_MAX_AGE = 31_536_000
const ADMIN_COOKIE = 'curebox_admin'
const ADMIN_SESSION_TTL_MS = 24 * 60 * 60_000
const ADMIN_PAGE_SIZE = 20
const ADMIN_MAX_PAGE_SIZE = 100
const LOCAL_SESSION_SECRET = 'curebox-local-development-secret'
const MAX_BODY_CHARS = 10_000
const MAX_BODY_BYTES = MAX_BODY_CHARS * 4
const MAX_POSTS = 500
const MAX_PAGE_SIZE = 100
const DEFAULT_PAGE_SIZE = 50
const TRENDING_DAYS = 7
const FEEDBACK_CATEGORIES = new Set(['general', 'idea', 'bug', 'praise'])
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const RATE_LIMITS = {
  create: { limit: 5, windowMs: 60_000 },
  session: { limit: 20, windowMs: 10 * 60_000 },
  read: { limit: 60, windowMs: 60_000 },
  vote: { limit: 150, windowMs: 60_000 },
  report: { limit: 20, windowMs: 10 * 60_000 },
  feedback: { limit: 5, windowMs: 10 * 60_000 },
  adminLogin: { limit: 8, windowMs: 10 * 60_000 },
  admin: { limit: 300, windowMs: 60_000 },
}
const RATE_LIMIT_CLEANUP_CHANCE = 0.02
const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
  'x-permitted-cross-domain-policies': 'none',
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
      CREATE TABLE IF NOT EXISTS feedback (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'general',
        message TEXT NOT NULL,
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS rate_limits (
        bucket TEXT PRIMARY KEY,
        window_start INTEGER NOT NULL,
        count INTEGER NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS admin_sessions (
        token_hash TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS admin_activity (
        id TEXT PRIMARY KEY,
        action TEXT NOT NULL,
        target_type TEXT NOT NULL DEFAULT '',
        target_id TEXT NOT NULL DEFAULT '',
        detail TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      )
    `),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_posts_created ON posts(created_at DESC)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_ratings_post ON ratings(post_id)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_ratings_recent ON ratings(post_id, updated_at)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_feedback_created ON feedback(created_at DESC)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires ON admin_sessions(expires_at)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_admin_activity_created ON admin_activity(created_at DESC)'),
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

// Read the body in chunks and stop as soon as it passes the cap, so a chunked
// request cannot make the Worker buffer an unlimited amount of data first.
async function readBodyText(request, maxChars = MAX_BODY_CHARS) {
  const maxBytes = maxChars * 4
  const declared = Number(request.headers.get('content-length') || 0)
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { error: 'The message is too large.', status: 413 }
  }
  if (!request.body) return { text: '' }

  const reader = request.body.getReader()
  const chunks = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value || !value.byteLength) continue
      total += value.byteLength
      if (total > maxBytes) {
        try {
          await reader.cancel()
        } catch {
          // Ignore cancel errors.
        }
        return { error: 'The message is too large.', status: 413 }
      }
      chunks.push(value)
    }
  } catch {
    return { error: 'Could not read the request body.', status: 400 }
  }

  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return { text: new TextDecoder().decode(bytes) }
}

async function readJson(request, maxChars = MAX_BODY_CHARS) {
  const result = await readBodyText(request, maxChars)
  if (result.error) return result
  const text = result.text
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
  // The Cloudflare edge sets CF-Connecting-IP and overwrites any client value.
  // Do not fall back to X-Forwarded-For: callers can set it freely, which would
  // let them pick a fresh rate-limit bucket on every request.
  const ip = (request.headers.get('cf-connecting-ip') || '').trim()
  return ip ? ip.slice(0, 64) : 'unknown'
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

function bytesToBase64Url(bytes) {
  let binary = ''
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function base64UrlToBytes(text) {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

const hmacKeys = new Map()

function hmacKey(secret) {
  let key = hmacKeys.get(secret)
  if (!key) {
    key = crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign', 'verify']
    )
    hmacKeys.set(secret, key)
  }
  return key
}

// Signing key for anonymous browser sessions. In production this must come from
// Worker secrets; local development may run without .dev.vars.
function sessionSecret(request, env) {
  const configured = env.SESSION_SECRET || env.TURNSTILE_SECRET_KEY
  if (configured) return configured
  return isLocalHost(new URL(request.url).hostname) ? LOCAL_SESSION_SECRET : ''
}

function readCookie(request, name) {
  const header = request.headers.get('cookie') || ''
  for (const part of header.split(';')) {
    const index = part.indexOf('=')
    if (index < 0) continue
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim()
  }
  return ''
}

async function verifyVoterValue(secret, raw) {
  const dot = raw.lastIndexOf('.')
  if (dot < 1) return ''
  const voterId = raw.slice(0, dot)
  if (!VOTER_RE.test(voterId)) return ''
  let signature
  try {
    signature = base64UrlToBytes(raw.slice(dot + 1))
  } catch {
    return ''
  }
  const key = await hmacKey(secret)
  const valid = await crypto.subtle.verify(
    'HMAC',
    key,
    signature,
    new TextEncoder().encode(`voter:${voterId}`)
  )
  return valid ? voterId : ''
}

// The voter ID comes from a signed HttpOnly cookie issued by this Worker, never
// from a caller-supplied header.
async function voterFromRequest(request, env) {
  const secret = sessionSecret(request, env)
  if (!secret) return ''
  const raw = readCookie(request, VOTER_COOKIE)
  if (!raw) return ''
  return verifyVoterValue(secret, raw)
}

async function issueVoterCookie(request, env, voterId) {
  const secret = sessionSecret(request, env)
  if (!secret) return ''
  const key = await hmacKey(secret)
  const signature = bytesToBase64Url(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`voter:${voterId}`))
  )
  const url = new URL(request.url)
  const secure = url.protocol === 'https:' || !isLocalHost(url.hostname)
  const parts = [
    `${VOTER_COOKIE}=${voterId}.${signature}`,
    'Path=/',
    `Max-Age=${VOTER_COOKIE_MAX_AGE}`,
    'HttpOnly',
    'SameSite=Lax',
  ]
  if (secure) parts.push('Secure')
  return parts.join('; ')
}

// ---------- Admin auth and helpers ----------

const ADMIN_TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/
const ADMIN_POST_EXTRA = `
  (SELECT COUNT(*) FROM reports r WHERE r.post_id = p.id) AS report_count,
  (SELECT MAX(r.created_at) FROM reports r WHERE r.post_id = p.id) AS last_reported_at,
  (SELECT MIN(r.created_at) FROM reports r WHERE r.post_id = p.id) AS first_reported_at
`
const ADMIN_POST_SORTS = {
  new: 'p.created_at DESC, p.id DESC',
  old: 'p.created_at ASC, p.id ASC',
  reports: 'report_count DESC, p.created_at DESC',
  votes: "(CASE WHEN p.kind = 'problem' THEN p.severity_count ELSE (p.good_count + p.not_good_count) END) DESC, p.created_at DESC",
}

function randomToken(bytes = 32) {
  return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(bytes)))
}

async function sha256Base64Url(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return bytesToBase64Url(digest)
}

function timingSafeEqualBytes(a, b) {
  if (!a || !b || a.length !== b.length) return false
  let diff = 0
  for (let index = 0; index < a.length; index += 1) diff |= a[index] ^ b[index]
  return diff === 0
}

function parseAdminPasswordHash(raw) {
  const parts = String(raw).split('$')
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return null
  if (!/^\d{4,9}$/.test(parts[1])) return null
  const iterations = Number(parts[1])
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 2_000_000) return null
  if (!/^[A-Za-z0-9_-]{12,128}$/.test(parts[2]) || !/^[A-Za-z0-9_-]{16,128}$/.test(parts[3])) return null
  try {
    const salt = base64UrlToBytes(parts[2])
    const hash = base64UrlToBytes(parts[3])
    if (salt.length < 12 || hash.length < 16 || hash.length > 64) return null
    return { iterations, salt, hash }
  } catch {
    return null
  }
}

// Accepts either ADMIN_PASSWORD_HASH (preferred) or ADMIN_PASSWORD.
// Returns { configured: false } when no admin credential is set on this host.
async function verifyAdminPassword(env, password) {
  const hashValue = typeof env.ADMIN_PASSWORD_HASH === 'string' ? env.ADMIN_PASSWORD_HASH.trim() : ''
  const plainValue = typeof env.ADMIN_PASSWORD === 'string' ? env.ADMIN_PASSWORD : ''
  if (hashValue) {
    const parsed = parseAdminPasswordHash(hashValue)
    if (!parsed) {
      console.error('Curebox admin: ADMIN_PASSWORD_HASH is not a valid pbkdf2_sha256 hash.')
      return { configured: false, ok: false }
    }
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    )
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: parsed.salt, iterations: parsed.iterations, hash: 'SHA-256' },
      key,
      parsed.hash.length * 8
    )
    return { configured: true, ok: timingSafeEqualBytes(new Uint8Array(bits), parsed.hash) }
  }
  if (plainValue) {
    const encoder = new TextEncoder()
    const [given, expected] = await Promise.all([
      crypto.subtle.digest('SHA-256', encoder.encode(password)),
      crypto.subtle.digest('SHA-256', encoder.encode(plainValue)),
    ])
    return {
      configured: true,
      ok: timingSafeEqualBytes(new Uint8Array(given), new Uint8Array(expected)),
    }
  }
  return { configured: false, ok: false }
}

function adminCookieHeader(request, token, maxAgeSeconds) {
  const url = new URL(request.url)
  const secure = url.protocol === 'https:' || !isLocalHost(url.hostname)
  const parts = [
    `${ADMIN_COOKIE}=${token}`,
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
    'HttpOnly',
    'SameSite=Strict',
  ]
  if (secure) parts.push('Secure')
  return parts.join('; ')
}

async function adminSessionFromRequest(request, db) {
  const raw = readCookie(request, ADMIN_COOKIE)
  if (!ADMIN_TOKEN_RE.test(raw)) return null
  const tokenHash = await sha256Base64Url(`curebox-admin-session:${raw}`)
  const now = new Date().toISOString()
  const row = await db
    .prepare(
      `SELECT token_hash, created_at, expires_at, last_seen_at
       FROM admin_sessions
       WHERE token_hash = ? AND expires_at > ?`
    )
    .bind(tokenHash, now)
    .first()
  if (!row) return null
  const lastSeen = Date.parse(row.last_seen_at || '')
  if (!Number.isFinite(lastSeen) || Date.now() - lastSeen > 5 * 60_000) {
    await db
      .prepare('UPDATE admin_sessions SET last_seen_at = ? WHERE token_hash = ?')
      .bind(now, tokenHash)
      .run()
  }
  if (Math.random() < 0.05) {
    await db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?').bind(now).run()
  }
  return { tokenHash, createdAt: row.created_at, expiresAt: row.expires_at }
}

async function createAdminSession(db) {
  const token = randomToken(32)
  const tokenHash = await sha256Base64Url(`curebox-admin-session:${token}`)
  const now = Date.now()
  const createdAt = new Date(now).toISOString()
  const expiresAt = new Date(now + ADMIN_SESSION_TTL_MS).toISOString()
  await db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?').bind(createdAt).run()
  await db
    .prepare(
      'INSERT INTO admin_sessions (token_hash, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?)'
    )
    .bind(tokenHash, createdAt, expiresAt, createdAt)
    .run()
  return { token, expiresAt }
}

async function logAdminActivity(db, action, targetType = '', targetId = '', detail = '') {
  try {
    await db
      .prepare(
        `INSERT INTO admin_activity (id, action, target_type, target_id, detail, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(
        crypto.randomUUID(),
        action,
        targetType,
        targetId,
        String(detail || '').slice(0, 300),
        new Date().toISOString()
      )
      .run()
  } catch (error) {
    console.error('Curebox admin activity log failed:', error && error.message ? error.message : error)
  }
}

function adminPostRow(row) {
  const isProblem = row.kind === 'problem'
  const severityCount = Number(row.severity_count) || 0
  const goodCount = Number(row.good_count) || 0
  const notGoodCount = Number(row.not_good_count) || 0
  const ideaTotal = goodCount + notGoodCount
  const voteCount = isProblem ? severityCount : ideaTotal
  let scorePercent = null
  if (isProblem && severityCount > 0) {
    scorePercent = Math.round(((Number(row.severity_sum) || 0) / (severityCount * 5)) * 100)
  } else if (!isProblem && ideaTotal > 0) {
    scorePercent = Math.round((goodCount / ideaTotal) * 100)
  }
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    description: row.description,
    country: row.country || '',
    fixFor: row.fix_for || '',
    isSample: Boolean(row.is_sample),
    isHidden: Boolean(row.is_hidden),
    createdAt: row.created_at,
    voteCount,
    scorePercent,
    reportCount: Number(row.report_count) || 0,
    lastReportedAt: row.last_reported_at || null,
    firstReportedAt: row.first_reported_at || null,
  }
}

function adminFeedbackRow(row) {
  return {
    id: row.id,
    name: row.name || '',
    email: row.email || '',
    category: row.category || 'general',
    message: row.message || '',
    isRead: Boolean(row.is_read),
    createdAt: row.created_at,
  }
}

function adminActivityRow(row) {
  return {
    id: row.id,
    action: row.action,
    targetType: row.target_type || '',
    targetId: row.target_id || '',
    detail: row.detail || '',
    createdAt: row.created_at,
  }
}

function parseAdminPaging(url, defaultLimit = ADMIN_PAGE_SIZE) {
  let limit = Math.floor(Number(url.searchParams.get('limit') ?? defaultLimit))
  if (!Number.isFinite(limit)) limit = defaultLimit
  limit = Math.min(ADMIN_MAX_PAGE_SIZE, Math.max(1, limit))
  let offset = Math.floor(Number(url.searchParams.get('offset') ?? 0))
  if (!Number.isFinite(offset) || offset < 0) offset = 0
  return { limit, offset: Math.min(offset, 100_000) }
}

async function fetchAdminPost(db, id) {
  const row = await db
    .prepare(`SELECT p.*, ${ADMIN_POST_EXTRA} FROM posts p WHERE p.id = ?`)
    .bind(id)
    .first()
  return row ? adminPostRow(row) : null
}

async function adminLogin(request, db, env) {
  const limit = await checkRateLimit(request, db, 'adminLogin')
  if (!limit.allowed) return tooManyRequests(limit.retryAfter)
  const parsed = await readJson(request, 2_000)
  if (parsed.error) return json({ error: parsed.error }, parsed.status)
  const { body } = parsed
  if (
    typeof body.password !== 'string' ||
    body.password.length < 1 ||
    body.password.length > 200
  ) {
    return json({ error: 'Enter your admin password and try again.' }, 400)
  }
  const verified = await verifyAdminPassword(env, body.password)
  if (!verified.configured) {
    return json({ error: 'Admin sign-in is not set up on this site yet.' }, 503)
  }
  if (!verified.ok) {
    return json({ error: 'That password is not right. Try again.' }, 401)
  }
  const session = await createAdminSession(db)
  await logAdminActivity(db, 'login', 'admin', '', 'Signed in')
  return json(
    { authenticated: true, expiresAt: session.expiresAt },
    200,
    { 'Set-Cookie': adminCookieHeader(request, session.token, Math.floor(ADMIN_SESSION_TTL_MS / 1000)) }
  )
}

async function adminLogout(request, db) {
  const limit = await checkRateLimit(request, db, 'admin')
  if (!limit.allowed) return tooManyRequests(limit.retryAfter)
  const session = await adminSessionFromRequest(request, db)
  if (session) {
    await logAdminActivity(db, 'logout', 'admin', '', 'Signed out')
    await db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').bind(session.tokenHash).run()
  }
  return json({ ok: true }, 200, { 'Set-Cookie': adminCookieHeader(request, '', 0) })
}

async function adminSessionInfo(request, db) {
  const limit = await checkRateLimit(request, db, 'admin')
  if (!limit.allowed) return tooManyRequests(limit.retryAfter)
  const session = await adminSessionFromRequest(request, db)
  return json({
    authenticated: Boolean(session),
    expiresAt: session ? session.expiresAt : null,
  })
}

async function adminOverview(db) {
  const postCounts = await db
    .prepare(
      `SELECT
         COUNT(*) AS posts,
         COALESCE(SUM(CASE WHEN kind = 'problem' THEN 1 ELSE 0 END), 0) AS problems,
         COALESCE(SUM(CASE WHEN kind = 'idea' THEN 1 ELSE 0 END), 0) AS ideas,
         COALESCE(SUM(CASE WHEN is_hidden = 0 THEN 1 ELSE 0 END), 0) AS visible_posts,
         COALESCE(SUM(CASE WHEN is_hidden = 1 THEN 1 ELSE 0 END), 0) AS hidden_posts,
         COALESCE(SUM(CASE WHEN is_sample = 1 THEN 1 ELSE 0 END), 0) AS sample_posts
       FROM posts`
    )
    .first()
  const reportCounts = await db
    .prepare('SELECT COUNT(*) AS total, COUNT(DISTINCT post_id) AS posts FROM reports')
    .first()
  const feedbackCounts = await db
    .prepare(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN is_read = 0 THEN 1 ELSE 0 END), 0) AS unread
       FROM feedback`
    )
    .first()
  const feedbackCategories = await db
    .prepare('SELECT category, COUNT(*) AS count FROM feedback GROUP BY category')
    .all()
  const engagement = await db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM ratings) AS ratings,
         (SELECT COUNT(*) FROM me_toos) AS me_toos,
         (SELECT COUNT(*) FROM ratings WHERE updated_at >= ?) AS recent_votes`
    )
    .bind(recentCutoff())
    .first()
  const topReported = await db
    .prepare(
      `SELECT p.*, ${ADMIN_POST_EXTRA}
       FROM posts p
       WHERE EXISTS (SELECT 1 FROM reports r WHERE r.post_id = p.id)
       ORDER BY report_count DESC, last_reported_at DESC
       LIMIT 5`
    )
    .all()
  const unreadFeedback = await db
    .prepare(
      `SELECT id, name, email, category, message, is_read, created_at
       FROM feedback
       WHERE is_read = 0
       ORDER BY created_at DESC, id DESC
       LIMIT 5`
    )
    .all()
  const recentActivity = await db
    .prepare(
      `SELECT id, action, target_type, target_id, detail, created_at
       FROM admin_activity
       ORDER BY created_at DESC, id DESC
       LIMIT 8`
    )
    .all()

  const byCategory = { general: 0, idea: 0, bug: 0, praise: 0 }
  for (const row of feedbackCategories.results || []) {
    if (Object.prototype.hasOwnProperty.call(byCategory, row.category)) {
      byCategory[row.category] = Number(row.count) || 0
    }
  }
  const posts = Number(postCounts.posts) || 0
  const samplePosts = Number(postCounts.sample_posts) || 0
  return json({
    counts: {
      posts,
      problems: Number(postCounts.problems) || 0,
      ideas: Number(postCounts.ideas) || 0,
      visiblePosts: Number(postCounts.visible_posts) || 0,
      hiddenPosts: Number(postCounts.hidden_posts) || 0,
      samplePosts,
      customPosts: Math.max(0, posts - samplePosts),
      reports: Number(reportCounts.total) || 0,
      reportedPosts: Number(reportCounts.posts) || 0,
      feedback: Number(feedbackCounts.total) || 0,
      unreadFeedback: Number(feedbackCounts.unread) || 0,
      ratings: Number(engagement.ratings) || 0,
      meToos: Number(engagement.me_toos) || 0,
      recentVotes: Number(engagement.recent_votes) || 0,
      feedbackByCategory: byCategory,
    },
    topReported: (topReported.results || []).map(adminPostRow),
    unreadFeedback: (unreadFeedback.results || []).map(adminFeedbackRow),
    recentActivity: (recentActivity.results || []).map(adminActivityRow),
  })
}

async function adminListReports(request, db, url) {
  const { limit, offset } = parseAdminPaging(url, 20)
  const countRow = await db.prepare('SELECT COUNT(DISTINCT post_id) AS total FROM reports').first()
  const { results } = await db
    .prepare(
      `SELECT p.*, COUNT(r.voter_id) AS report_count,
              MAX(r.created_at) AS last_reported_at,
              MIN(r.created_at) AS first_reported_at
       FROM posts p
       JOIN reports r ON r.post_id = p.id
       GROUP BY p.id
       ORDER BY report_count DESC, last_reported_at DESC
       LIMIT ? OFFSET ?`
    )
    .bind(limit, offset)
    .all()
  const total = Number(countRow && countRow.total) || 0
  const items = (results || []).map(adminPostRow)
  return json({
    items,
    pagination: { limit, offset, total, hasMore: offset + items.length < total },
  })
}

async function adminListPosts(request, db, url) {
  const { limit, offset } = parseAdminPaging(url, ADMIN_PAGE_SIZE)
  const kind = (url.searchParams.get('kind') || '').trim().toLowerCase()
  const status = (url.searchParams.get('status') || '').trim().toLowerCase()
  const source = (url.searchParams.get('source') || '').trim().toLowerCase()
  const sort = (url.searchParams.get('sort') || 'new').trim().toLowerCase()
  const q = (url.searchParams.get('q') || '').trim().slice(0, 200).toLowerCase()

  const conditions = []
  const binds = []
  if (KINDS.has(kind)) {
    conditions.push('p.kind = ?')
    binds.push(kind)
  }
  if (status === 'visible') conditions.push('p.is_hidden = 0')
  else if (status === 'hidden') conditions.push('p.is_hidden = 1')
  if (source === 'sample') conditions.push('p.is_sample = 1')
  else if (source === 'custom') conditions.push('p.is_sample = 0')
  if (q) {
    conditions.push(
      `(instr(lower(p.title), ?) > 0 OR instr(lower(p.description), ?) > 0 OR instr(lower(p.country), ?) > 0 OR lower(p.id) = ?)`
    )
    binds.push(q, q, q, q)
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
  const countRow = await db.prepare(`SELECT COUNT(*) AS total FROM posts p ${where}`).bind(...binds).first()
  const total = Number(countRow && countRow.total) || 0
  const order = ADMIN_POST_SORTS[sort] || ADMIN_POST_SORTS.new
  const { results } = await db
    .prepare(
      `SELECT p.*, ${ADMIN_POST_EXTRA}
       FROM posts p
       ${where}
       ORDER BY ${order}
       LIMIT ? OFFSET ?`
    )
    .bind(...binds, limit, offset)
    .all()
  const items = (results || []).map(adminPostRow)
  return json({
    items,
    pagination: { limit, offset, total, hasMore: offset + items.length < total },
  })
}

async function adminUpdatePost(request, db, postId) {
  const parsed = await readJson(request)
  if (parsed.error) return json({ error: parsed.error }, parsed.status)
  const existing = await db.prepare('SELECT id, title, description, country FROM posts WHERE id = ?').bind(postId).first()
  if (!existing) return json({ error: 'That entry no longer exists.' }, 404)
  const { body } = parsed
  const hasTitle = body.title !== undefined
  const hasDescription = body.description !== undefined
  const hasCountry = body.country !== undefined
  if (!hasTitle && !hasDescription && !hasCountry) {
    return json({ error: 'Nothing to update.' }, 400)
  }
  if (
    (hasTitle && !isString(body.title)) ||
    (hasDescription && !isString(body.description)) ||
    (hasCountry && !isString(body.country))
  ) {
    return json({ error: 'Check the post fields and try again.' }, 400)
  }
  const title = hasTitle ? cleanLine(body.title) : existing.title
  const description = hasDescription ? cleanParagraph(body.description) : existing.description
  const country = hasCountry ? cleanLine(body.country) : existing.country
  if (charLength(title) < 5 || charLength(title) > 100) {
    return json({ error: 'Add a title with 5 to 100 characters.' }, 400)
  }
  if (charLength(description) < 15 || charLength(description) > 800) {
    return json({ error: 'Add a description with 15 to 800 characters.' }, 400)
  }
  if (charLength(country) > 60) {
    return json({ error: 'Keep the place name under 60 characters.' }, 400)
  }
  await db
    .prepare('UPDATE posts SET title = ?, description = ?, country = ? WHERE id = ?')
    .bind(title, description, country, postId)
    .run()
  await logAdminActivity(db, 'post_update', 'post', postId, title)
  return json({ post: await fetchAdminPost(db, postId) })
}

async function adminSetPostVisibility(request, db, postId) {
  const parsed = await readJson(request, 2_000)
  if (parsed.error) return json({ error: parsed.error }, parsed.status)
  if (typeof parsed.body.hidden !== 'boolean') {
    return json({ error: 'Send true to hide a post or false to show it.' }, 400)
  }
  const existing = await db.prepare('SELECT id, title, is_hidden FROM posts WHERE id = ?').bind(postId).first()
  if (!existing) return json({ error: 'That entry no longer exists.' }, 404)
  const hidden = parsed.body.hidden
  await db.prepare('UPDATE posts SET is_hidden = ? WHERE id = ?').bind(hidden ? 1 : 0, postId).run()
  await logAdminActivity(db, hidden ? 'post_hide' : 'post_unhide', 'post', postId, existing.title)
  return json({ post: await fetchAdminPost(db, postId) })
}

async function adminDeletePost(request, db, postId) {
  const existing = await db.prepare('SELECT id, title FROM posts WHERE id = ?').bind(postId).first()
  if (!existing) return json({ error: 'That entry no longer exists.' }, 404)
  await db.batch([
    db.prepare("UPDATE posts SET fix_for = '' WHERE fix_for = ?").bind(postId),
    db.prepare('DELETE FROM ratings WHERE post_id = ?').bind(postId),
    db.prepare('DELETE FROM me_toos WHERE post_id = ?').bind(postId),
    db.prepare('DELETE FROM reports WHERE post_id = ?').bind(postId),
    db.prepare('DELETE FROM posts WHERE id = ?').bind(postId),
  ])
  await logAdminActivity(db, 'post_delete', 'post', postId, existing.title)
  return json({ ok: true })
}

async function adminClearReports(request, db, postId) {
  const existing = await db.prepare('SELECT id, title FROM posts WHERE id = ?').bind(postId).first()
  if (!existing) return json({ error: 'That entry no longer exists.' }, 404)
  const result = await db.prepare('DELETE FROM reports WHERE post_id = ?').bind(postId).run()
  const cleared = Number(result && result.meta && result.meta.changes) || 0
  await logAdminActivity(db, 'reports_clear', 'post', postId, `${cleared} report${cleared === 1 ? '' : 's'} cleared: ${existing.title}`)
  return json({ ok: true, cleared })
}

async function adminListFeedback(request, db, url) {
  const { limit, offset } = parseAdminPaging(url, ADMIN_PAGE_SIZE)
  const status = (url.searchParams.get('status') || '').trim().toLowerCase()
  const category = (url.searchParams.get('category') || '').trim().toLowerCase()
  const sort = (url.searchParams.get('sort') || 'new').trim().toLowerCase()
  const q = (url.searchParams.get('q') || '').trim().slice(0, 200).toLowerCase()
  const conditions = []
  const binds = []
  if (status === 'unread') conditions.push('is_read = 0')
  else if (status === 'read') conditions.push('is_read = 1')
  if (FEEDBACK_CATEGORIES.has(category)) {
    conditions.push('category = ?')
    binds.push(category)
  }
  if (q) {
    conditions.push(
      `(instr(lower(name), ?) > 0 OR instr(lower(email), ?) > 0 OR instr(lower(message), ?) > 0)`
    )
    binds.push(q, q, q)
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
  const countRow = await db.prepare(`SELECT COUNT(*) AS total FROM feedback ${where}`).bind(...binds).first()
  const total = Number(countRow && countRow.total) || 0
  const order = sort === 'old' ? 'created_at ASC, id ASC' : 'created_at DESC, id DESC'
  const { results } = await db
    .prepare(
      `SELECT id, name, email, category, message, is_read, created_at
       FROM feedback
       ${where}
       ORDER BY ${order}
       LIMIT ? OFFSET ?`
    )
    .bind(...binds, limit, offset)
    .all()
  const items = (results || []).map(adminFeedbackRow)
  return json({
    items,
    pagination: { limit, offset, total, hasMore: offset + items.length < total },
  })
}

async function adminUpdateFeedback(request, db, feedbackId) {
  const parsed = await readJson(request, 2_000)
  if (parsed.error) return json({ error: parsed.error }, parsed.status)
  if (typeof parsed.body.isRead !== 'boolean') {
    return json({ error: 'Send true to mark read or false to mark unread.' }, 400)
  }
  const existing = await db
    .prepare('SELECT id, category, message, is_read FROM feedback WHERE id = ?')
    .bind(feedbackId)
    .first()
  if (!existing) return json({ error: 'That feedback note no longer exists.' }, 404)
  const isRead = parsed.body.isRead
  await db.prepare('UPDATE feedback SET is_read = ? WHERE id = ?').bind(isRead ? 1 : 0, feedbackId).run()
  const detail = `${existing.category}: ${String(existing.message || '').slice(0, 80)}`
  await logAdminActivity(db, isRead ? 'feedback_read' : 'feedback_unread', 'feedback', feedbackId, detail)
  const row = await db
    .prepare('SELECT id, name, email, category, message, is_read, created_at FROM feedback WHERE id = ?')
    .bind(feedbackId)
    .first()
  return json({ item: adminFeedbackRow(row) })
}

async function adminDeleteFeedback(request, db, feedbackId) {
  const existing = await db
    .prepare('SELECT id, category, message FROM feedback WHERE id = ?')
    .bind(feedbackId)
    .first()
  if (!existing) return json({ error: 'That feedback note no longer exists.' }, 404)
  await db.prepare('DELETE FROM feedback WHERE id = ?').bind(feedbackId).run()
  await logAdminActivity(
    db,
    'feedback_delete',
    'feedback',
    feedbackId,
    `${existing.category}: ${String(existing.message || '').slice(0, 80)}`
  )
  return json({ ok: true })
}

async function adminListActivity(request, db, url) {
  const { limit, offset } = parseAdminPaging(url, 30)
  const countRow = await db.prepare('SELECT COUNT(*) AS total FROM admin_activity').first()
  const total = Number(countRow && countRow.total) || 0
  const { results } = await db
    .prepare(
      `SELECT id, action, target_type, target_id, detail, created_at
       FROM admin_activity
       ORDER BY created_at DESC, id DESC
       LIMIT ? OFFSET ?`
    )
    .bind(limit, offset)
    .all()
  const items = (results || []).map(adminActivityRow)
  return json({
    items,
    pagination: { limit, offset, total, hasMore: offset + items.length < total },
  })
}

async function handleAdminApi(request, db, env, url) {
  if (url.pathname === '/api/admin/login') {
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405, { Allow: 'POST' })
    return await adminLogin(request, db, env)
  }
  if (url.pathname === '/api/admin/logout') {
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405, { Allow: 'POST' })
    return await adminLogout(request, db)
  }
  if (url.pathname === '/api/admin/session') {
    if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET' })
    return await adminSessionInfo(request, db)
  }

  const limit = await checkRateLimit(request, db, 'admin')
  if (!limit.allowed) return tooManyRequests(limit.retryAfter)
  const session = await adminSessionFromRequest(request, db)
  if (!session) return json({ error: 'Sign in to continue.' }, 401)

  if (url.pathname === '/api/admin/overview') {
    if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET' })
    return await adminOverview(db)
  }
  if (url.pathname === '/api/admin/reports') {
    if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET' })
    return await adminListReports(request, db, url)
  }
  if (url.pathname === '/api/admin/posts') {
    if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET' })
    return await adminListPosts(request, db, url)
  }
  if (url.pathname === '/api/admin/feedback') {
    if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET' })
    return await adminListFeedback(request, db, url)
  }
  if (url.pathname === '/api/admin/activity') {
    if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET' })
    return await adminListActivity(request, db, url)
  }

  const visibilityMatch = url.pathname.match(/^\/api\/admin\/posts\/([^/]+)\/visibility$/)
  if (visibilityMatch) {
    if (!ID_RE.test(visibilityMatch[1])) return json({ error: 'Not found.' }, 404)
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405, { Allow: 'POST' })
    return await adminSetPostVisibility(request, db, visibilityMatch[1])
  }
  const reportsMatch = url.pathname.match(/^\/api\/admin\/posts\/([^/]+)\/reports$/)
  if (reportsMatch) {
    if (!ID_RE.test(reportsMatch[1])) return json({ error: 'Not found.' }, 404)
    if (request.method !== 'DELETE') return json({ error: 'Method not allowed.' }, 405, { Allow: 'DELETE' })
    return await adminClearReports(request, db, reportsMatch[1])
  }
  const postMatch = url.pathname.match(/^\/api\/admin\/posts\/([^/]+)$/)
  if (postMatch) {
    if (!ID_RE.test(postMatch[1])) return json({ error: 'Not found.' }, 404)
    if (request.method === 'PATCH') return await adminUpdatePost(request, db, postMatch[1])
    if (request.method === 'DELETE') return await adminDeletePost(request, db, postMatch[1])
    return json({ error: 'Method not allowed.' }, 405, { Allow: 'PATCH, DELETE' })
  }
  const feedbackMatch = url.pathname.match(/^\/api\/admin\/feedback\/([^/]+)$/)
  if (feedbackMatch) {
    if (!ID_RE.test(feedbackMatch[1])) return json({ error: 'Not found.' }, 404)
    if (request.method === 'PATCH') return await adminUpdateFeedback(request, db, feedbackMatch[1])
    if (request.method === 'DELETE') return await adminDeleteFeedback(request, db, feedbackMatch[1])
    return json({ error: 'Method not allowed.' }, 405, { Allow: 'PATCH, DELETE' })
  }
  return json({ error: 'Not found.' }, 404)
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

async function listPosts(request, db, env) {
  const readLimit = await checkRateLimit(request, db, 'read')
  if (!readLimit.allowed) return tooManyRequests(readLimit.retryAfter)
  const voterId = await voterFromRequest(request, env)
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

async function createSession(request, db, env) {
  if (!isSameOrigin(request)) {
    return json({ error: 'This request must come from the Curebox page.' }, 403)
  }
  const sessionLimit = await checkRateLimit(request, db, 'session')
  if (!sessionLimit.allowed) return tooManyRequests(sessionLimit.retryAfter)
  if (await voterFromRequest(request, env)) return json({ ready: true })

  const parsed = await readJson(request)
  if (parsed.error) return json({ error: parsed.error }, parsed.status)

  const bot = await verifyTurnstile(request, env, parsed.body.turnstileToken)
  if (!bot.ok) {
    if (bot.unavailable) {
      return json({ error: 'Browser checks are not set up on this site yet.' }, 503)
    }
    return json({ error: 'The browser check failed. Refresh the page and try again.' }, 403)
  }

  const voterId = crypto.randomUUID()
  const cookie = await issueVoterCookie(request, env, voterId)
  if (!cookie) {
    return json({ error: 'Browser verification is not set up on this site yet.' }, 503)
  }
  return json({ ready: true }, 200, { 'Set-Cookie': cookie })
}

async function verifyTurnstile(request, env, token) {
  const secret = env.TURNSTILE_SECRET_KEY
  if (!secret) {
    // Local development without .dev.vars may skip the check; a public host
    // refuses writes instead of silently turning bot protection off.
    if (isLocalHost(new URL(request.url).hostname)) return { ok: true }
    return { ok: false, unavailable: true }
  }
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
    if (bot.unavailable) {
      return json({ error: 'Browser checks are not set up on this site yet.' }, 503)
    }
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

  let voterId = await voterFromRequest(request, env)
  let newSessionCookie = ''
  if (!voterId) {
    voterId = crypto.randomUUID()
    newSessionCookie = await issueVoterCookie(request, env, voterId)
  }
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
  return json({ post }, 201, newSessionCookie ? { 'Set-Cookie': newSessionCookie } : {})
}

async function ratePost(request, db, env, postId) {
  if (!isSameOrigin(request)) {
    return json({ error: 'This request must come from the Curebox page.' }, 403)
  }
  const voteLimit = await checkRateLimit(request, db, 'vote')
  if (!voteLimit.allowed) return tooManyRequests(voteLimit.retryAfter)
  const voterId = await voterFromRequest(request, env)
  if (!voterId) {
    return json({ error: 'Verify your browser first. Refresh the page and try again.' }, 401)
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

async function meTooPost(request, db, env, postId) {
  if (!isSameOrigin(request)) {
    return json({ error: 'This request must come from the Curebox page.' }, 403)
  }
  const voteLimit = await checkRateLimit(request, db, 'vote')
  if (!voteLimit.allowed) return tooManyRequests(voteLimit.retryAfter)
  const voterId = await voterFromRequest(request, env)
  if (!voterId) {
    return json({ error: 'Verify your browser first. Refresh the page and try again.' }, 401)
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

async function reportPost(request, db, env, postId) {
  if (!isSameOrigin(request)) {
    return json({ error: 'This request must come from the Curebox page.' }, 403)
  }
  const reportLimit = await checkRateLimit(request, db, 'report')
  if (!reportLimit.allowed) return tooManyRequests(reportLimit.retryAfter)
  const voterId = await voterFromRequest(request, env)
  if (!voterId) {
    return json({ error: 'Verify your browser first. Refresh the page and try again.' }, 401)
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
  // Reports flag a post for manual review. They never hide it automatically,
  // so a few reports cannot bury a post.
  return json({ reported: true, hidden: false, reportCount: Number(countRow && countRow.total) || 0 })
}

// ---------- Feedback ----------

async function createFeedback(request, db, env) {
  const feedbackLimit = await checkRateLimit(request, db, 'feedback')
  if (!feedbackLimit.allowed) return tooManyRequests(feedbackLimit.retryAfter)
  const parsed = await readJson(request)
  if (parsed.error) return json({ error: parsed.error }, parsed.status)
  const { body } = parsed

  // Hidden honeypot field: real visitors never see or fill it.
  if (isString(body.website) && body.website.trim() !== '') {
    return json({ error: 'Could not send this feedback. Please try again.' }, 400)
  }
  if (
    (body.category !== undefined && !isString(body.category)) ||
    (body.name !== undefined && !isString(body.name)) ||
    (body.email !== undefined && !isString(body.email)) ||
    (body.message !== undefined && !isString(body.message)) ||
    (body.turnstileToken !== undefined && !isString(body.turnstileToken))
  ) {
    return json({ error: 'Check the form fields and try again.' }, 400)
  }

  const category = isString(body.category) ? body.category.trim().toLowerCase() : 'general'
  if (!FEEDBACK_CATEGORIES.has(category)) {
    return json({ error: 'Choose a feedback type.' }, 400)
  }
  const name = cleanLine(body.name)
  const email = isString(body.email) ? body.email.trim() : ''
  const message = cleanParagraph(body.message)
  if (charLength(name) > 60) {
    return json({ error: 'Keep your name under 60 characters.' }, 400)
  }
  if (email && (charLength(email) > 120 || !EMAIL_RE.test(email))) {
    return json({ error: 'Enter a valid email address, or leave it blank.' }, 400)
  }
  const messageLength = charLength(message)
  if (messageLength < 10 || messageLength > 1000) {
    return json({ error: 'Write a message with 10 to 1000 characters.' }, 400)
  }

  const bot = await verifyTurnstile(request, env, body.turnstileToken)
  if (!bot.ok) {
    if (bot.unavailable) {
      return json({ error: 'Browser checks are not set up on this site yet.' }, 503)
    }
    return json({ error: 'The browser check failed. Refresh the page and try again.' }, 403)
  }

  await db
    .prepare(
      `INSERT INTO feedback (id, name, email, category, message, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?)`
    )
    .bind(crypto.randomUUID(), name, email, category, message, new Date().toISOString())
    .run()
  return json({ ok: true }, 201)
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

async function serveAdminPage(request, env) {
  if (!env.ASSETS) {
    return new Response('Not found', { status: 404, headers: ASSET_SECURITY_HEADERS })
  }
  const assetUrl = new URL(request.url)
  assetUrl.pathname = '/admin.html'
  const assetRequest = new Request(assetUrl.toString(), {
    method: request.method === 'HEAD' ? 'HEAD' : 'GET',
    headers: request.headers,
  })
  const response = await env.ASSETS.fetch(assetRequest)
  const headers = new Headers(response.headers)
  for (const [name, value] of Object.entries(ASSET_SECURITY_HEADERS)) {
    if (!headers.has(name)) headers.set(name, value)
  }
  headers.set('cache-control', 'no-store')
  headers.set('x-robots-tag', 'noindex, nofollow')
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

    if (url.pathname === '/admin') {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Method not allowed', {
          status: 405,
          headers: { Allow: 'GET, HEAD', ...ASSET_SECURITY_HEADERS },
        })
      }
      return await serveAdminPage(request, env)
    }
    if (url.pathname === '/admin/' || url.pathname === '/admin.html') {
      return Response.redirect(new URL(`/admin${url.search}`, url).toString(), 301)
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
      const hasSession = Boolean(await voterFromRequest(request, env))
      return json({ turnstileSiteKey: env.TURNSTILE_SITE_KEY || '', hasSession })
    }

    if (!env.DB) {
      return json({ error: 'The inbox database is not ready yet. Please try again soon.' }, 503)
    }

    try {
      await ensureSchema(env.DB)

      if (url.pathname.startsWith('/api/admin/')) {
        return await handleAdminApi(request, env.DB, env, url)
      }

      if (url.pathname === '/api/feedback') {
        if (request.method !== 'POST') {
          return json({ error: 'Method not allowed.' }, 405, { Allow: 'POST' })
        }
        return await createFeedback(request, env.DB, env)
      }

      if (url.pathname === '/api/session') {
        if (request.method !== 'POST') {
          return json({ error: 'Method not allowed.' }, 405, { Allow: 'POST' })
        }
        return await createSession(request, env.DB, env)
      }

      if (url.pathname === '/api/posts') {
        if (request.method === 'GET') return await listPosts(request, env.DB, env)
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
        return await ratePost(request, env.DB, env, rateMatch[1])
      }

      const meTooMatch = url.pathname.match(/^\/api\/posts\/([^/]+)\/metoo$/)
      if (meTooMatch) {
        if (!ID_RE.test(meTooMatch[1])) return json({ error: 'Not found.' }, 404)
        if (request.method !== 'POST') {
          return json({ error: 'Method not allowed.' }, 405, { Allow: 'POST' })
        }
        return await meTooPost(request, env.DB, env, meTooMatch[1])
      }

      const reportMatch = url.pathname.match(/^\/api\/posts\/([^/]+)\/report$/)
      if (reportMatch) {
        if (!ID_RE.test(reportMatch[1])) return json({ error: 'Not found.' }, 404)
        if (request.method !== 'POST') {
          return json({ error: 'Method not allowed.' }, 405, { Allow: 'POST' })
        }
        return await reportPost(request, env.DB, env, reportMatch[1])
      }

      return json({ error: 'Not found.' }, 404)
    } catch (error) {
      console.error('Curebox API error:', error && error.stack ? error.stack : error)
      return json({ error: 'Something went wrong on our side. Please try again.' }, 500)
    }
  },
}
