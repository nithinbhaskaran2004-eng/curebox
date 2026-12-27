# Curebox

A simple shared inbox for everyday problems and ideas from people around the world.
Visitors can read posts, rate them, and add their own. No account is needed.

## What it does

- **Pistachio, frost and iced denim theme:** a light noticeboard look built from
  pistachio green (`#B9C255`), frost blue (`#E6F1FA`) and iced denim (`#2F6EA8`
  fills with `#5798D7` accents), with a moving ticker, bold display type,
  hard-shadow cards and an iced denim Trending note. Text colours meet WCAG AA
  contrast in both light and dark mode.
- **Light and dark mode:** the sun/moon button in the header switches the theme.
  The choice is saved in the browser; a new visitor starts with the system setting.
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
- **Trending box:** a separate box shows the top three problems and top three ideas
  from votes cast in the last 7 days. Ties go to the higher rating percentage.
  Click an item to open it in its inbox.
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
  The API hides a post from all lists after 3 different browsers report it. Reported
  posts are remembered in this browser. New posts with common rude words, vulgar
  terms or abusive language are blocked. The form warns as you type, and the server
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
- **One rating per browser:** a random browser ID is kept in `localStorage`. Visitors
  can change or remove their rating. There are no accounts.
- Five starter posts are marked **Example** so the inboxes are not empty on day one.

## Stack

- Plain HTML, CSS and JavaScript built by Vite (`index.html`, `src/`).
- A Cloudflare Worker (`worker/index.js`) serves the built site and the JSON API.
- One Cloudflare D1 database, bound as `DB`, stores `posts` and `ratings`.
  Tables, indexes and small data upgrades run on the first API request.

### Upgrading from the first version

`initSchema` adds missing columns (`not_good_count`, `fix_for`, `is_hidden`,
`owner_id`), creates the `me_toos`, `reports` and `rate_limits` tables, and changes
any old `app` posts to `idea`. Existing good-idea votes stay as good votes. Posts
created before `owner_id` existed have no owner, so they cannot be deleted by
visitors.

## Run locally

```sh
bun install
bun run build
bun run dev
```

`bun run dev` starts Wrangler on `http://127.0.0.1:8787` and serves the built `dist/`
folder plus the API. It uses a local D1 database under `.wrangler/`, so local test
data never touches the deployed preview database.

For UI-only work with hot reload, use `bun run dev:ui` (Vite) and open the URL it
prints. Do not rebuild `dist/` while `bun run dev` is running.

## API

All responses are JSON. Write requests must come from the same site.

| Method | Path | Body | Result |
| --- | --- | --- | --- |
| `GET` | `/api/config` | — | `{ turnstileSiteKey }` for the browser widget. |
| `GET` | `/api/posts?limit=100&offset=0` | — | `{ posts, pagination: { limit, offset, hasMore } }`. Newest first. `limit` is 1–100 (default 50), up to 500 posts in total. Send `X-Voter-Id` to get your own `userRating` and `isOwner`. |
| `POST` | `/api/posts` | `{ kind, title, description, country, fixFor, website, turnstileToken }` plus `X-Voter-Id` header | `201 { post }`. `kind` is `problem` or `idea`. `fixFor` is an optional problem ID, used only for ideas. `website` is the honeypot field and must stay empty. `turnstileToken` comes from the bot check. Exact repeats return `409`. |
| `POST` | `/api/posts/:id/rate` | `{ value }` plus `X-Voter-Id` header | `{ post }`. Problems take `1`–`5`. Ideas take `1` for good idea and `0` for not for me. `null` removes your rating. |
| `POST` | `/api/posts/:id/metoo` | `{ value }` plus `X-Voter-Id` header | `{ post }`. Problems only. `true` adds a me too, `false` removes it. |
| `POST` | `/api/posts/:id/report` | `X-Voter-Id` header | `{ reported, hidden }`. Hides the post when 3 different browsers report it. |

`DELETE /api/posts/:id` is closed to the public and returns `403`.

Each post includes `severityPercent` (problems), `goodPercent` (ideas), `fixFor`
(the linked problem ID for ideas), `meTooCount`, `userMeToo`, `recentVotes`
(votes in the last 7 days), `userRating` (your vote, or `null`), and `isOwner`
(`true` when the `X-Voter-Id` header matches the browser that created the post).

Limits: title 5–100 characters, description 15–800 characters, country up to 60
characters, request body up to 10,000 characters. The server checks types, lengths,
required fields, allowed `kind` values, profanity, duplicate entries, the honeypot
field and the Turnstile token. Hidden posts are left out of `GET /api/posts` and all
public writes.

Rate limits per client IP: 5 new posts per minute, 60 reads per minute (board and
stats pages), 150 votes or me-toos per minute and 20 reports per 10 minutes. Extra
requests get status 429 with a `Retry-After` header; the page shows the wait time.
Counters live in the `rate_limits` table and store only a hash of the IP address.

## Security

- **XSS:** every entry, label and chart value is added to the DOM with `textContent`
  and `createElement`; there is no `innerHTML`. The Content-Security-Policy allows
  scripts only from this site and Cloudflare Turnstile.
- **Injection:** every D1 query uses bound parameters (`?`). Table and column names
  in schema upgrades come from a fixed list, never from user input.
- **Server validation:** the Worker checks field types, lengths, required fields,
  allowed `kind` values, `fixFor` targets, rude words and duplicate entries. Browser
  checks are only a convenience.
- **Rate limits:** new posts, reads (board and stats), votes and reports all have
  per-IP limits stored in D1. IP addresses are hashed before storage.
- **Bots:** new posts need a Cloudflare Turnstile token verified on the server, plus
  a hidden honeypot field. Duplicate entries are rejected with `409`.
- **Database access:** the public API can add entries, read public entries, vote,
  me-too and report. It cannot edit or delete. An entry hides after 3 different
  browsers report it. No database credentials are sent to the browser.
- **Secrets:** `TURNSTILE_SECRET_KEY` and `TURNSTILE_SITE_KEY` live in server
  environment variables (`wrangler secret put` or the Cloudflare dashboard), never in
  frontend code or Git. `.dev.vars` holds local test values and is ignored.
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
  emails or other private details. IP addresses are never published. Visitors can
  report entries, and an entry hides after 3 reports.

## Turnstile setup

Create a Turnstile widget in the Cloudflare dashboard for this site, then set
`TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` as Worker secrets (for local work,
`.dev.vars`). If `TURNSTILE_SECRET_KEY` is missing, new posts skip the bot check, so
set both keys before a public launch. Cloudflare's always-pass test keys are in
`.dev.vars.example` for local testing only.

## Notes

- Ratings are per browser, not per person. Clearing browser storage allows another vote.
- Reports hide a post automatically after 3 different browsers, and a word list blocks
  common rude words, vulgar terms and abusive language. There is no admin login yet.
  Admin moderation can be added later.
- Local test environment variables go in `.dev.vars` (ignored by Git). Production
  values go in Cloudflare secrets.
- Site ID and URLs are in `site.json`. `wrangler.jsonc` is only for local development.
