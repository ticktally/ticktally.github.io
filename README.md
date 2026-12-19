# TickTally

A free, no-login cash clock for AI trainers and anyone paid by the hour for online tasks.

- Multiple timers, each with its own name and hourly rate
- Live earnings, ticking every second
- Edit time any time: ±1, ±5, ±15 minutes, or click the time to type an exact value
- Weekly totals split by platform, past weeks, CSV export, JSON backup/restore
- Timers carry over between visits until you save & reset them
- Data stays in your browser (localStorage). Timers keep counting across reloads and closed tabs.
- Dark mode, mobile friendly, plain HTML/CSS/JS with no build step

## Editing the site

**Everything you'll normally change is in [`config.js`](config.js):** the site name, GoatCounter code, contact link, default rate/currency, and the "Find AI trainer work" referral links.

The quickest way to edit is right on GitHub: open `config.js`, click the pencil icon, make your change, and click **Commit changes**. The live site updates in about a minute.

## Files

| File | What it is |
|---|---|
| `index.html` | The timer page |
| `about.html`, `privacy.html` | About and privacy policy pages (needed for AdSense) |
| `config.js` | **Your settings and referral links** |
| `app.js` | Timer logic |
| `site.js` | Shared bits: theme toggle, analytics, referral list |
| `style.css` | All styling (light + dark) |

## Run it locally

Any static file server works, e.g. `python -m http.server` in this folder, then open http://localhost:8000.
