# Curebox

A simple shared inbox for everyday problems and ideas from people around the world.
Visitors can read posts, rate them, add their own and send private feedback. No
account is needed. Reports and feedback are saved in D1 for manual review; there is
no separate moderation dashboard or login.

## What it does

- **Pistachio, frost and iced denim theme:** a light noticeboard look built from
  pistachio green (`#B9C255`), frost blue (`#E6F1FA`) and iced denim (`#2F6EA8`
  fills with `#5798D7` accents), with a moving ticker, bold display type and
  hard-shadow cards. Text colours meet WCAG AA contrast in both light and dark mode.
- **Light and dark mode:** the sun/moon button in the header switches the theme on
  every page. The choice is saved in the browser; a new visitor starts with the
  system setting.
- **Pages:** the board (`/`), Trending (`/trending`), Stats (`/stats`), Our goal
  (`/goal`) and Feedback (`/feedback`). Every page shares a header and footer. The
  header navigation lists the board, how it works, Trending, Feedback and Our goal;
  Stats, the theme toggle and the primary button sit on the right. The footer links
  to the same five sections. On screens up to 620px the footer links are hidden and
  the footer keeps only the brand and the Back to top button; a mobile navigation
  strip under the header carries those section links instead.
- **Trending page:** shows the top 10 ideas and top 10 problems from votes cast in
  the last 7 days. Entries with no recent votes are left out. Ties go to the higher
  rating score, then total votes, then the newest entry. Every entry opens its card
  on the board. Trending is not shown on the board itself.
- **Stats page:** charts and totals for both inboxes, including a places chart.
  "Every place on the board" starts with the top 10 places and has a **Load more**
  button to reveal the rest, then **Show top 10** to collapse again. Changing the
  sort between count and name resets the list to 10.
- **Our goal page:** explains the mission in plain language — let people list their
  problems and ideas so anyone can find ideas to solve them. It has an animated
  problem → idea → fix orbit, pointer parallax, hover states on cards, scroll
  reveals and a reduced-motion fallback.
- **Feedback page:** one focused card for sending an optional, private note to the
  site owner. Visitors pick a type (General note, Site idea, Something broke, Kind
  words), can add a name and email or stay anonymous, and write 10–1000 characters
  with a live counter. A honeypot field and Turnstile block bots. Notes are stored in
  D1, are never returned by the public API, and can be checked in the Cloudflare D1
  console or with Wrangler.
- **Two inboxes:** Problems and Ideas. There are no other sections.
- **Problems:** visitors rate how serious the problem is from 1 to 5. The card shows
  the severity percentage (average rating ÷ 5), a bar, and a severity label.
- **Ideas:** visitors press **Good idea** or **Not for me**. The card shows the good
  idea percentage (good votes ÷ all votes) and a bar.
- **Filters:** each inbox keeps its own rating filter (all, 80% and up, 50% to 79%,
  under 50%, not rated yet), sort order (newest, top rated, most rated) and search
  text. Switching tabs no longer leaks one inbox's view into the other. The current
  view is also written to the URL (`kind`, `sort`, `rating`, `q`, `post`), so a
  refresh or shared link restores the same inbox, search, filter, sort and open post.
- **Search:** a search bar filters the current inbox by title, description and place.
  It works together with the rating filter and sort. When nothing matches, the empty
  state offers a **Clear search & filters** button.
- **Me too:** every problem has a **Me too** button with a count of people who have
  the same problem. Press it again to remove your vote.
- **Got a fix?:** every problem has a **Got a fix?** button that opens the form as an
  idea linked to that problem. Linked ideas show "Fixes: …" on their card, and the
  problem card lists its fixes. Click a fix or a problem to jump to it. When a problem
  has more than two fixes, **More: N more fixes** expands the rest inline.
- **Report:** cards have a **Report** button that asks for a second click to confirm.
  Reporting needs a verified browser session and saves a report row for manual
  review; it never hides the post automatically, no matter how many people report
  it. The toast says the report was sent for review, and reported posts are
  remembered in this browser. New posts with common rude words, vulgar terms or
  abusive language are blocked, including spaced-out letters, zero-width characters
  and common look-alike characters. The form warns you as you type, and the server
  checks again before saving.
- **Copy link:** every card has a **Link** button that copies a direct URL to that
  post. Opening the link switches to the right inbox and highlights the post.
- **Safer drafts:** clicking the backdrop or pressing Escape while the form has text
  keeps your draft and shows a hint instead of throwing it away. Use **Never mind**
  or the close button to discard it.
- **Surprise me:** a button picks a random post from the current inbox, opens it
  and highlights it. It clears the rating filter and search so the pick is always
  visible.
- **Send to inbox:** a short form adds a new problem or idea with an optional country
  or city. The form preselects the inbox you are viewing, and live counters show the
  title and description length. A Cloudflare Turnstile check and a hidden honeypot
  field block bots, and a note warns visitors not to add private details.
- **One rating per browser:** the Worker issues a signed `HttpOnly` browser-session
  cookie after a Turnstile check. Visitors can change or remove their rating.
  There are no accounts.
- Fifty starter posts are marked **Example** so the inboxes are not empty on day one.

## Stack

- Plain HTML, CSS and JavaScript built by Vite (`index.html`, `trending.html`,
  `stats.html`, `goal.html`, `feedback.html`, `admin.html`, `404.html`, `src/`).
- A Cloudflare Worker (`worker/index.js`) serves the built site and the JSON API.
- One Cloudflare D1 database, bound as `DB`, stores `posts`, `ratings`, `me_toos`,
  `reports`, `feedback`, `rate_limits`, `admin_sessions` and `admin_activity`.
  Tables, indexes and small data upgrades run on the first API request.

### Upgrading from the first version

`initSchema` adds missing columns (`not_good_count`, `fix_for`, `is_hidden`,
`owner_id`), creates the `me_toos`, `reports`, `feedback`, `rate_limits`,
`admin_sessions` and `admin_activity` tables, and changes any old `app` posts to
`idea`. Existing good-idea votes stay as good votes. Posts created before
`owner_id` existed have no owner, so they cannot be deleted by visitors.

## Run locally

```sh
npm install
npm run build
npm run dev
```

`npm run dev` starts Wrangler on `http://127.0.0.1:8787` and serves the built `dist/`
folder plus the API. It uses a local D1 database under `.wrangler/`, so local test
data never touches the deployed preview database. Restart `npm run dev` after
changing `.dev.vars` so the Worker picks up the new values.

Local pages: `/` (board), `/trending`, `/stats`, `/goal`, `/feedback` and the private
admin desk at `/admin` (not linked from any public page).

Copy `.dev.vars.example` to `.dev.vars` for local development. It needs
`TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` (Cloudflare's always-pass test keys
work locally). `SESSION_SECRET` is optional and signs browser-session cookies.
For the admin desk, generate a password hash and paste the printed line into
`.dev.vars`:

```sh
npm run admin:hash -- "a long unique admin password"
```

That sets `ADMIN_PASSWORD_HASH`. `ADMIN_PASSWORD` is a plaintext fallback for quick
local testing only; prefer the hash. Without either value, `/admin` shows a sign-in
form but refuses every password with a setup message. `.dev.vars` is ignored by Git;
never commit real secrets. Restart `npm run dev` after editing it.

For UI-only work with hot reload, use `npm run dev:ui` (Vite) and open the URL it
prints. Do not rebuild `dist/` while `npm run dev` is running.

## API

All responses are JSON. Write requests must come from the same site.

| Method | Path | Body | Result |
| --- | --- | --- | --- |
| `GET` | `/api/config` | — | `{ turnstileSiteKey, hasSession }` for the browser widget and session check. |
| `POST` | `/api/session` | `{ turnstileToken }` | `{ ready: true }` and sets the signed `HttpOnly` anonymous browser-session cookie. Requests from the same browser without a cookie pass Turnstile once. |
| `GET` | `/api/posts?limit=100&offset=0` | — | `{ posts, pagination: { limit, offset, hasMore } }`. Newest first. `limit` is 1–100 (default 50), up to 500 posts in total. The session cookie returns your own `userRating`, `userMeToo` and `isOwner`. |
| `POST` | `/api/posts` | `{ kind, title, description, country, fixFor, website, turnstileToken }` | `201 { post }`. `kind` is `problem` or `idea`. `fixFor` is an optional problem ID, used only for ideas. `website` is the honeypot field and must stay empty. `turnstileToken` comes from the bot check. Exact repeats return `409`. A valid Turnstile token also starts a browser session when no cookie exists. |
| `POST` | `/api/posts/:id/rate` | `{ value }` | `{ post }`. Needs the browser-session cookie. Problems take `1`–`5`. Ideas take `1` for good idea and `0` for not for me. `null` removes your rating. |
| `POST` | `/api/posts/:id/metoo` | `{ value }` | `{ post }`. Needs the browser-session cookie. Problems only. `true` adds a me too, `false` removes it. |
| `POST` | `/api/posts/:id/report` | — | `{ reported: true, hidden: false, reportCount }`. Needs the browser-session cookie. Saves a report for manual review; it never hides the post. If the post is already marked hidden in the database, returns `{ reported: true, hidden: true }`. One report per browser session. |
| `POST` | `/api/feedback` | `{ category, name, email, message, website, turnstileToken }` | `201 { ok: true }`. `category` is `general` (default), `idea`, `bug` or `praise`. `name` (up to 60 chars) and `email` (valid address, up to 120 chars) are optional. `message` is 10–1000 characters. `website` is the honeypot field and must stay empty. `turnstileToken` comes from the bot check. |

These are the public endpoints. Moderation lives under `/api/admin/*` and requires an
admin session; see [Admin desk](#admin-desk-admin). A public `DELETE` to a valid post
ID returns `403`, and unknown API paths return `404`. Public endpoints never list,
read or delete feedback.

Each post includes `severityPercent` (problems), `goodPercent` (ideas), `fixFor`
(the linked problem ID for ideas), `meTooCount`, `userMeToo`, `recentVotes`
(votes in the last 7 days), `userRating` (your vote, or `null`), and `isOwner`
(`true` when the browser-session cookie matches the browser that created the post).
The browser ID never comes from a request header; a client-supplied `X-Voter-Id`
is ignored.

Limits: title 5–100 characters, description 15–800 characters, country up to 60
characters, feedback name up to 60 characters, feedback email up to 120 characters,
feedback message 10–1000 characters, request body up to 10,000 characters. The server
checks types, lengths, required fields, allowed `kind` and feedback category values,
profanity, duplicate entries, the honeypot field and the Turnstile token. Posts
marked hidden in the database are left out of `GET /api/posts`, cannot be rated or
marked Me-too and cannot be chosen as a fix target; reporting one simply returns
`hidden: true`. Reports never hide a post.

Rate limits per client IP: 5 new posts per minute, 20 new browser sessions per
10 minutes, 60 reads per minute (board, stats and Trending), 150 votes or me-toos
per minute, 20 reports per 10 minutes and 5 feedback notes per 10 minutes. Admin
limits are 8 sign-in attempts per 10 minutes and 300 admin API requests per minute.
Extra requests get status 429 with a `Retry-After` header; the page shows the wait
time. Counters live in the `rate_limits` table and store only a hash of the IP address.

## Admin desk (`/admin`)

`/admin` is a separate page in the same theme for keeping the board tidy. It is not
linked from the public header, navigation or footer, sends `X-Robots-Tag: noindex,
nofollow`, a `noindex` robots meta tag and `Cache-Control: no-store`, and is served
with the same Content-Security-Policy as the rest of the site.

Sections:

- **Overview:** totals for entries, problems, ideas, open reports, unread feedback,
  ratings and Me-toos, plus the most-reported entries, latest unread notes and recent
  admin actions.
- **Reports:** entries that visitors flagged, newest reports first. Hide or show an
  entry, clear its reports without hiding it, open it on the public board, or delete
  it. Reports never hide an entry on their own.
- **Posts:** every entry with search (title, description, place or ID), kind, status,
  source and sort filters, and 20-per-page pagination. Edit the title, description or
  place, hide/show, clear reports or delete. Hidden entries are left out of the public
  board, public API and public stats.
- **Feedback:** the private inbox with search, read/unread, category and sort filters.
  Open a reply link, mark read/unread or delete.
- **Activity:** a log of sign-ins, sign-outs and moderation actions (title or excerpt
  plus target). It is capped by pagination and is only visible to signed-in admins.

Admin API (all same-origin only, no CORS headers; everything except `login`,
`session` and `logout` returns `401` without a valid session):

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/admin/login` | `{ password }` → `{ authenticated, expiresAt }` and sets the admin cookie. |
| `GET` | `/api/admin/session` | `{ authenticated, expiresAt }` for the current cookie. |
| `POST` | `/api/admin/logout` | Deletes the server-side session and clears the cookie. |
| `GET` | `/api/admin/overview` | Counts, top reported entries, unread feedback and recent activity. |
| `GET` | `/api/admin/reports?limit=&offset=` | Paginated reported entries. |
| `GET` | `/api/admin/posts?q=&kind=&status=&source=&sort=&limit=&offset=` | Paginated entries; `limit` 1–100. |
| `PATCH` | `/api/admin/posts/:id` | Update `title`, `description` and/or `country` with the same validation as new posts. |
| `DELETE` | `/api/admin/posts/:id` | Delete an entry with its ratings, Me-toos and reports; ideas pointing at it lose `fix_for`. |
| `POST` | `/api/admin/posts/:id/visibility` | `{ hidden: true \| false }` to hide or show an entry. |
| `DELETE` | `/api/admin/posts/:id/reports` | Clear reports for an entry without hiding it. |
| `GET` | `/api/admin/feedback?q=&status=&category=&sort=&limit=&offset=` | Paginated feedback notes. |
| `PATCH` | `/api/admin/feedback/:id` | `{ isRead: true \| false }`. |
| `DELETE` | `/api/admin/feedback/:id` | Delete a feedback note permanently. |
| `GET` | `/api/admin/activity?limit=&offset=` | Paginated admin activity log. |

How sign-in works:

- The password is checked against `ADMIN_PASSWORD_HASH` (`pbkdf2_sha256$iterations$salt$hash`,
  generated by `npm run admin:hash`). A valid password creates a random 256-bit
  session token; only its SHA-256 hash is stored in `admin_sessions`.
- The browser receives the token in the `curebox_admin` cookie: `HttpOnly`,
  `SameSite=Strict`, `Path=/`, `Max-Age=86400`, and `Secure` on non-local hosts.
  The session expires after 24 hours; signing out deletes it in D1 and clears the cookie.
- Sign-in is rate-limited to 8 attempts per 10 minutes per client IP, including
  attempts with the right password once the limit is hit. Failed sign-ins return a
  generic message; a host without an admin credential configured answers `503`.
- Every admin request is checked for same-origin (`Origin` / `Sec-Fetch-Site`),
  and admin responses are `no-store`. The page updates with `textContent` and
  `createElement` only, like the rest of the site.

Setup for a deployment: set the Worker secret (never commit it):

```sh
npm run admin:hash -- "a long unique admin password"
npx wrangler secret put ADMIN_PASSWORD_HASH
```

For local work put the printed `ADMIN_PASSWORD_HASH=...` line in `.dev.vars`
instead and restart `npm run dev`. The admin desk is served on the same host at
`/admin`; a separate admin subdomain is intentionally not part of this setup.

## Security

- **XSS:** every entry, label, feedback item, chart value, Trending row and admin
  list/detail item is added to the DOM with `textContent` and `createElement`; there
  is no `innerHTML`. The Content-Security-Policy allows scripts only from this site
  and Cloudflare Turnstile and forbids inline scripts and styles.
- **Injection:** every D1 query uses bound parameters (`?`). Table and column names
  in schema upgrades come from a fixed list, never from user input.
- **Server validation:** the Worker checks field types, lengths, required fields,
  allowed `kind` and feedback category values, `fixFor` targets, email format, rude
  words, duplicates, honeypots and Turnstile. Browser checks are only a convenience.
- **Rate limits:** new posts, reads (board, stats and Trending), votes, Me-toos,
  reports, feedback, admin sign-in and admin API requests all have per-IP limits
  stored in D1. IP addresses are hashed before storage.
- **Bots:** new posts, new browser sessions and feedback need a Cloudflare Turnstile
  token verified on the server, plus a hidden honeypot field on posts and feedback.
  On a public host a missing `TURNSTILE_SECRET_KEY` refuses writes instead of turning
  the check off. Duplicate entries are rejected with `409`.
- **Anonymous browser sessions:** after Turnstile passes, the Worker sets an
  `HttpOnly`, `SameSite=Lax` signed cookie (`Secure` over HTTPS). Votes, Me-toos and
  reports use that cookie, not a header or `localStorage` value, so scripts cannot
  rotate `X-Voter-Id` headers to cast many votes or reports. A stolen or forged voter
  cookie cannot report as another browser and reports are idempotent per voter.
- **Database access:** the public API can add entries, read public entries, vote,
  me-too, report and send feedback. It cannot edit, hide or delete entries, and it
  cannot read or delete feedback. Editing, hiding, deleting, reading feedback and
  clearing reports are only possible through the session-protected `/api/admin/*`
  endpoints used by `/admin`. Reports only flag a post for manual review; they never
  hide it. No database credentials are sent to the browser.
- **Admin sessions:** `/admin` uses its own password credential and `curebox_admin`
  cookie, separate from public visitor cookies. Passwords are verified against a
  PBKDF2-SHA256 hash (`ADMIN_PASSWORD_HASH`), session tokens are random, stored only
  as SHA-256 hashes in D1, and sent in an `HttpOnly`, `SameSite=Strict` cookie that is
  `Secure` on public hosts with a fixed 24-hour lifetime. Login is rate-limited, the
  cookie cannot be read by scripts, and admin mutations also require same-origin
  requests. Old expired sessions are cleaned up automatically. `/admin` is not linked
  from public pages, is `noindex, nofollow`, and is served `no-store`.
- **Secrets:** `TURNSTILE_SECRET_KEY`, `TURNSTILE_SITE_KEY`, the optional
  `SESSION_SECRET` and the admin credential (`ADMIN_PASSWORD_HASH`, or the local-only
  `ADMIN_PASSWORD` fallback) live in server environment variables (`wrangler secret
  put` or the Cloudflare dashboard), never in frontend code or Git. `SESSION_SECRET`
  signs browser-session cookies and falls back to `TURNSTILE_SECRET_KEY` when unset.
  `.dev.vars` holds local test values and is ignored by Git.
- **Secrets and error details:** server errors return a generic message; the real
  error is logged with `console.error` in the Worker logs.
- **Headers and HTTPS:** static files and API replies send Content-Security-Policy,
  HSTS (`max-age=31536000; includeSubDomains`), `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `frame-ancestors 'none'`, a referrer policy and a
  permissions policy. Plain HTTP requests are redirected to HTTPS on public hosts.
- **CORS:** the API is same-origin only and sends no CORS headers. Cross-origin
  requests get `403`.
- **Request size and lists:** JSON bodies are capped at 10,000 characters and
  `/api/posts` is paginated to at most 100 entries per request.
- **Privacy and moderation:** the form warns visitors not to add names, phone numbers,
  emails or other private details. IP addresses are never published and only a hash is
  stored for rate limiting. Feedback is private: it is stored in D1 with an optional
  name/email the visitor chooses to give and is never included in public API
  responses. Visitors can report entries; a report saves a row for manual review
  and never hides the post automatically.

## Reviewing reports and feedback

The everyday way to review reports, moderate entries and handle private feedback is
the admin desk at `/admin` (see [Admin desk](#admin-desk-admin)). The activity tab
shows who did what and when, and clearing reports leaves the entry in place.

Reports and feedback still live in D1, so the Cloudflare dashboard's D1 console or
Wrangler can be used as a fallback, for example:

```sh
npx wrangler d1 execute common-inbox-preview --remote --command "SELECT p.id, p.kind, p.title, COUNT(r.id) AS reports FROM reports r JOIN posts p ON p.id = r.post_id GROUP BY p.id ORDER BY reports DESC"
npx wrangler d1 execute common-inbox-preview --remote --command "SELECT id, name, email, category, message, is_read, created_at FROM feedback ORDER BY created_at DESC"
```

Use the database name configured for the deployment in place of
`common-inbox-preview`, or run the same queries against local data by leaving out
`--remote`. Removing a post or feedback note directly in D1 is permanent. To hide a
post without deleting it, set its `is_hidden` column to `1`; the public API then
leaves it out. Reports do not change `is_hidden` on their own.

## Turnstile setup

Create a Turnstile widget in the Cloudflare dashboard for this site, then set
`TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` as Worker secrets (for local work,
`.dev.vars`). The same sitekey is used for the post form, the feedback form and a
background `interaction-only` check that starts a browser session, so Managed,
Non-Interactive and Invisible widget modes all work. If `TURNSTILE_SECRET_KEY` is
missing on a public host, new posts, new browser sessions and feedback are refused
with `503`, so set both keys before a public launch. Cloudflare's always-pass test
keys are in `.dev.vars.example` for local testing only. Optionally set
`SESSION_SECRET` as an extra Worker secret for signing browser-session cookies;
otherwise the Turnstile secret is used.

## Notes

- Ratings are per browser-session cookie, not per person. Clearing cookies allows
  another vote.
- Reports save a row for manual review; they never hide a post automatically. A word
  list blocks common rude words, vulgar terms and abusive language on posts.
- Feedback notes are optional and private. Removing a note or post directly in D1
  is permanent; posts also lose their ratings, Me-toos and reports, and ideas that
  pointed to a deleted problem lose that link.
- Local test environment variables go in `.dev.vars` (ignored by Git). Production
  values go in Cloudflare secrets.
- Site ID and URLs are in `site.json`. `wrangler.jsonc` is only for local development.
- New pages add shared theme/reveal helpers in `src/page-common.js`; CSP forbids
  inline scripts and styles, so keep CSS and JS in bundled files.
