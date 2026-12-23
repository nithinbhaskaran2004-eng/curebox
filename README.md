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
  posts are remembered in this browser, and your own posts show Delete instead of
  Report. New posts with common rude words are rejected by a basic word filter.
- **Copy link:** every card has a **Link** button that copies a direct URL to that
  post. Opening the link switches to the right inbox and highlights the post.
- **Delete your own posts:** posts added from this browser get a **Yours** tag and a
  **Delete** button. Deleting asks for a second click, then removes the post, its
  ratings, me-toos and reports, and unlinks any ideas that listed it as their fix.
- **Safer drafts:** clicking the backdrop or pressing Escape while the form has text
  keeps your draft and shows a hint instead of throwing it away. Use **Never mind**
  or the close button to discard it.
- **Surprise me:** a button picks a random post from the current inbox, opens it
  and highlights it. It clears the rating filter and search so the pick is always
  visible.
- **Send to inbox:** a short form adds a new problem or idea with an optional country
  or city. The form preselects the inbox you are viewing, and live counters show the
  title and description length.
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
| `GET` | `/api/posts` | — | `{ posts }` with the newest 500 posts. Send `X-Voter-Id` to get your own `userRating` and `isOwner`. |
| `POST` | `/api/posts` | `{ kind, title, description, country, fixFor }` plus `X-Voter-Id` header | `201 { post }`. `kind` is `problem` or `idea`. `fixFor` is an optional problem ID, used only for ideas. The browser ID is saved as the post owner. |
| `POST` | `/api/posts/:id/rate` | `{ value }` plus `X-Voter-Id` header | `{ post }`. Problems take `1`–`5`. Ideas take `1` for good idea and `0` for not for me. `null` removes your rating. |
| `POST` | `/api/posts/:id/metoo` | `{ value }` plus `X-Voter-Id` header | `{ post }`. Problems only. `true` adds a me too, `false` removes it. |
| `POST` | `/api/posts/:id/report` | `X-Voter-Id` header | `{ reported, hidden }`. Hides the post when 3 different browsers report it. |
| `DELETE` | `/api/posts/:id` | `X-Voter-Id` header | `{ deleted, id }`. Only the browser that created the post can delete it. Removes its ratings, me-toos and reports, and clears `fixFor` on ideas linked to it. |

Each post includes `severityPercent` (problems), `goodPercent` (ideas), `fixFor`
(the linked problem ID for ideas), `meTooCount`, `userMeToo`, `recentVotes`
(votes in the last 7 days), `userRating` (your vote, or `null`), and `isOwner`
(`true` when the `X-Voter-Id` header matches the browser that created the post).

Limits: title 5–100 characters, description 15–800 characters, country up to 60
characters, request body up to 12,000 characters. Posts with common rude words are
rejected. Hidden posts are left out of `GET /api/posts` and all API writes.

Rate limits per client IP: 10 new posts per 15 minutes, 150 votes or me-toos per
minute, 20 reports per 10 minutes, and 30 deletes per 10 minutes. Extra requests get
status 429 with a `Retry-After` header; the page shows the wait time. Counters live
in the `rate_limits` table of the database.

## Security

Static files send a strict Content-Security-Policy (no inline scripts or styles),
HSTS, clickjacking protection, a referrer policy and a permissions policy. The
only page script lives in `public/theme-init.js` so the policy can stay strict.
API replies disable caching and send `nosniff` and a referrer policy.

## Notes

- Ratings are per browser, not per person. Clearing browser storage allows another vote.
- There is no login or moderation queue. Visitors can delete posts added from their
  own browser (the browser ID acts as ownership), reports hide a post automatically
  after 3 different browsers, and a small word list blocks common rude words. Anyone
  who finds the site can still post, so add real moderation before a large public
  launch.
- Site ID and URLs are in `site.json`. `wrangler.jsonc` is only for local development.
