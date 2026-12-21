# Curebox

A simple shared inbox for everyday problems and ideas from people around the world.
Visitors can read posts, rate them, and add their own. No account is needed.

## What it does

- **Pistachio, frost and iced denim theme:** a light noticeboard look built from
  pistachio green (`#B9C255`), frost blue (`#E6F1FA`) and iced denim (`#5798D7`),
  with a moving ticker, bold display type, hard-shadow cards and an iced denim
  Trending note.
- **Light and dark mode:** the sun/moon button in the header switches the theme.
  The choice is saved in the browser; a new visitor starts with the system setting.
- **Two inboxes:** Problems and Ideas. There are no other sections.
- **Problems:** visitors rate how serious the problem is from 1 to 5. The card shows
  the severity percentage (average rating ÷ 5), a bar, and a severity label.
- **Ideas:** visitors press **Good idea** or **Not for me**. The card shows the good
  idea percentage (good votes ÷ all votes) and a bar.
- **Filters:** each inbox can be filtered by rating (all, 80% and up, 50% to 79%,
  under 50%, not rated yet) and sorted by newest, top rated, or most rated.
- **Trending box:** a separate box shows the top three problems and top three ideas
  from votes cast in the last 7 days. Ties go to the higher rating percentage.
  Click an item to open it in its inbox.
- **Search:** a search bar filters the current inbox by title, description and place.
  It works together with the rating filter and sort.
- **Me too:** every problem has a **Me too** button with a count of people who have
  the same problem. Press it again to remove your vote.
- **Got a fix?:** every problem has a **Got a fix?** button that opens the form as an
  idea linked to that problem. Linked ideas show "Fixes: …" on their card, and the
  problem card lists its fixes. Click a fix or a problem to jump to it.
- **Report:** every card has a **Report** button. The API hides a post from all
  lists after 3 different browsers report it. New posts with common rude words are
  rejected by a basic word filter.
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

`initSchema` adds missing columns (`not_good_count`, `fix_for`, `is_hidden`), creates
the `me_toos` and `reports` tables, and changes any
old `app` posts to `idea`. Existing good-idea votes stay as good votes.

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
| `GET` | `/api/posts` | — | `{ posts }` with the newest 500 posts. Send `X-Voter-Id` to get your own `userRating`. |
| `POST` | `/api/posts` | `{ kind, title, description, country, fixFor }` | `201 { post }`. `kind` is `problem` or `idea`. `fixFor` is an optional problem ID, used only for ideas. |
| `POST` | `/api/posts/:id/rate` | `{ value }` plus `X-Voter-Id` header | `{ post }`. Problems take `1`–`5`. Ideas take `1` for good idea and `0` for not for me. `null` removes your rating. |
| `POST` | `/api/posts/:id/metoo` | `{ value }` plus `X-Voter-Id` header | `{ post }`. Problems only. `true` adds a me too, `false` removes it. |
| `POST` | `/api/posts/:id/report` | `X-Voter-Id` header | `{ reported, hidden }`. Hides the post when 3 different browsers report it. |

Each post includes `severityPercent` (problems), `goodPercent` (ideas), `fixFor`
(the linked problem ID for ideas), `meTooCount`, `userMeToo`, `recentVotes`
(votes in the last 7 days), and `userRating` (your vote, or `null`).

Limits: title 5–100 characters, description 15–800 characters, country up to 60
characters, request body up to 12,000 characters. Posts with common rude words are
rejected. Hidden posts are left out of `GET /api/posts` and all API writes.

## Notes

- Ratings are per browser, not per person. Clearing browser storage allows another vote.
- There is no login, moderation queue or delete button yet. Reports hide a post
automatically after 3 different browsers, and a small word list blocks common rude
words. Anyone who finds the site can still post, so add real moderation before a
large public launch.
- Site ID and URLs are in `site.json`. `wrangler.jsonc` is only for local development.
