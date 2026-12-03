# Deliverables Tracker

A browser app for tracking agency deliverables across several clients. Each client gets a branded review portal with its own login.

- **Live site:** GitHub Pages, at `portal.klsvision.co`. Free and always on.
- **Logins and data:** Supabase (free plan).
- **Videos:** stay in Frame.io. The tracker embeds or links to them.

## Folders

| Path | What it is |
|---|---|
| `docs/` | The app itself (HTML, CSS, JS). GitHub Pages publishes this folder. |
| `docs/config.js` | The Supabase project URL and publishable key. Both are public by design. |
| `supabase/schema.sql` | The whole database setup: tables, security rules, login functions. Paste it into Supabase → SQL Editor → Run. Running it again is safe. |
| `.github/workflows/keep-alive.yml` | Pings the database every 3 days, so the free Supabase project never pauses. |
| `server.js` | Local preview only (`node server.js` → http://localhost:4321). |

## Security model

- **Agency team (admins)** can read and change everything.
- **Clients** have no direct access to any table. Everything they see comes through database functions that only return their own workspace, and strip internal notes, owners, hidden deliverables and internal comments. They can only comment and approve or request changes on items in *Client review*.
- Only an admin can create logins. Turn **off** "Allow new users to sign up" in Supabase → Authentication, so nobody can create their own account.

## Backups

The free Supabase plan has no automatic backups. Use **Agency settings → Download backup** every week or two.

## Frame.io

Paste any Frame.io share link (`f.io/…`, `next.frame.io/share/…`). Whether it plays inside the tracker depends on that link's own settings in Frame.io. If it doesn't, the **Open in Frame.io** button always works. Vimeo, YouTube and Google Drive links always embed.

## If it outgrows the free plan

Upgrade Supabase to Pro (about $25/month) for daily backups and no pausing. Nothing in the app changes.
