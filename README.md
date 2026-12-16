# Participant finder + progress tracker

One app, two pages, one database. No Apps Script.

| Page | Who sees it | What it does |
|---|---|---|
| `/` | You (password) | Build LinkedIn / Google searches, log people, move them through Found → Contacted → Replied → Scheduled → Interviewed, track referrals and sample mix. |
| `/progress` | Anyone with the link | Totals only, never names. Updates by itself whenever you change something in the finder. |

Both pages read the same database, so there is nothing to copy or paste between them.

## Deploy on Vercel (one time, about 5 minutes)

1. **Push this folder to GitHub** (a private repo is fine):
   ```
   git remote add origin https://github.com/<you>/research-finder.git
   git push -u origin main
   ```
2. **Import it in Vercel**: vercel.com → *Add New… → Project* → pick the repo → leave every setting as it is → *Deploy*.
   (The first deploy works but shows an error when you sign in, until steps 3–4 are done.)
3. **Add a database**: in the project, *Storage → Create Database → Upstash for Redis* (free plan) → *Connect* to this project.
   This sets `KV_REST_API_URL` and `KV_REST_API_TOKEN` for you.
4. **Set your password**: *Settings → Environment Variables* → add `APP_PASSWORD` with a password of your choice.
5. **Redeploy**: *Deployments* → the latest one → *⋯ → Redeploy*.

Open your Vercel URL, sign in with the password, and go to **Settings** to set the study title and goal. Share `https://<your-app>.vercel.app/progress` with your supervisor.

After this, every `git push` to `main` deploys automatically. Vercel's free Hobby plan does not charge per deploy.

## Separate tracker site (the link for your supervisor)

The `tracker/` folder is a second site that shows totals only and updates itself from the finder.

1. In `tracker/index.html`, set `<meta name="finder-url" content="...">` to your finder's address (e.g. `https://research-finder.vercel.app`), then commit and push.
2. In Vercel: *Add New → Project* → the same repo → set **Root Directory** to `tracker` → *Deploy*.
3. Share that second site's URL.

## Moving your existing people over

Export your Google Sheet as CSV (*File → Download → CSV*), then in the finder: **Tracker → Import CSV**.
It recognises common column names (Name, LinkedIn/Profile, Job title/Role, Company, Industry, Years, Source, Referred by, Stage/Status, Notes, Interview date…). People already in the tracker are skipped.

## Run it on your computer

Needs Node 18 or newer.

```
npm run dev
```

Open http://localhost:3000, password `dev`. Data is kept in `.data/db.json` (not committed).
To use a different password locally, create `.env.local` with `APP_PASSWORD=...`.

## Running two studies

Deploy the same repo as a second Vercel project, connect its own database (or the same one with a different `DATA_KEY` environment variable, e.g. `DATA_KEY=study2`), and set its own password.

## Files

- `public/index.html`, `finder.js`, `finder.css`: the finder
- `public/progress.html`, `progress.js`: the public progress page
- `public/shared.js`: counting and merging, used by both pages and the server
- `api/data.js`: private read/save (password checked here)
- `api/progress.js`: public totals
- `lib/store.js`: database (Upstash Redis on Vercel, a local file when running on your computer)
- `dev-server.mjs`: local server for `npm run dev`

## Backups

**Settings → Download backup** saves everything as a JSON file. **Restore backup** adds it back.
