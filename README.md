# 🎯 Goalz

A personal goal-tracking app that turns big intentions into a navigable hierarchy —
**Goals → Sub-goals → Tasks** — so progress is always visible and the next action is
always obvious.

Single-user, no accounts, no build step. Just three static files.

## Features

- **Three-level hierarchy:** Goal → Sub-goal → Task.
- **Roll-up progress:** completing tasks automatically updates sub-goal and goal
  progress (rings + bars). The top reflects reality, not aspiration.
- **Three views:**
  - **Current Goals** — goals still in progress, with fast inline creation.
  - **Upcoming Tasks** — every actionable task across all goals, grouped by
    Overdue / Today / Upcoming / No due date.
  - **Completed Goals** — goals move here automatically once every task is done.
- **Archive** goals/sub-goals to get them out of the way.
- Notes + due dates per item. Light & dark themes. Responsive.

## Running locally

No tooling required. Either:

- **Open directly:** double-click `index.html` (works over `file://`), or
- **Serve it** (recommended):
  ```bash
  python3 -m http.server 4173
  # then open http://localhost:4173
  ```

## Where your data lives

All goals are stored in your **browser's `localStorage`** (keys `goalz.items.v1`
and `goalz.ui.v1`). There is no server.

That means data is **per-browser and per-device** — it does not sync between your
laptop and phone, and clearing your browser data erases it. Cloud sync (Supabase +
Google sign-in) is planned as a future phase.

## Deploying to GitHub Pages

This is a static site, so hosting is just publishing the files:

1. Create a new GitHub repository and push this folder to it.
2. In the repo: **Settings → Pages**.
3. Under **Build and deployment → Source**, choose **Deploy from a branch**.
4. Pick the `main` branch and the `/ (root)` folder, then **Save**.
5. After a minute, your app is live at `https://<your-username>.github.io/<repo>/`.

Relative asset paths mean it works correctly whether served from a domain root or a
project sub-path.

## Project structure

| File | Purpose |
|---|---|
| `index.html` | Page shell + header/nav |
| `styles.css` | All styling (theme, layout, responsive) |
| `app.js` | Data model, localStorage persistence, rendering, view logic |

## Roadmap

- **Cloud sync** — Supabase (Postgres + auth) with Google sign-in, so data follows
  you across devices.
- **Export / import** — manual JSON backup as a lightweight alternative.
