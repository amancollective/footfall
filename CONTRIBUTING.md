# Contributing to Footfall

Thanks for helping. Footfall counts people reading Notion pages. Changes that keep the numbers honest and the readers anonymous are the easiest to accept.

## Before you start

- **Bugs:** open an issue with the "Something's broken" form. Say what you did, what you expected and what you saw.
- **Ideas:** open an issue with the "Idea" form before writing code, so we can agree on the shape first.
- **Small fixes** (typos, docs, a clear bug) can go straight to a pull request.

## Working on the code

You need [Node.js](https://nodejs.org) 22 or newer. There's nothing to install: Footfall uses only what comes with Node.

```bash
npm run dev     # the dashboard at http://localhost:8080
npm test        # run the tests
```

How it fits together:

| Path | What it does |
| --- | --- |
| `server.mjs` | The HTTP routes: the dashboard, the embed Notion loads, the script for custom sites, and the counter. |
| `src/stats.js` | Turns each view into daily totals: readers, devices, browsers, countries and sources. |
| `src/store.js` | Pages and daily totals, kept as JSON files. |
| `src/visitor.js` | Reads the browser and device from a visit, spots bots, and makes the daily anonymous reader count. |
| `src/auth.js` | The dashboard password and sign-in sessions. |
| `site/app/` | The dashboard, and the demo with made-up numbers. |
| `site/e/` | The tiny page Notion shows in the embed block. |
| `site/f.js` | The script for Notion sites on their own domain. |
| `test/` | Tests using Node's built-in test runner. |

## Guidelines

- **No cookies and no personal data.** Readers are counted with a daily anonymous code that can't be traced back, and is thrown away each night.
- **Count people, not bots.** Link previews, crawlers and repeat reloads shouldn't add views.
- **Say what Notion allows.** Notion hides some details, such as where a reader came from. The dashboard says so instead of guessing.
- **No dependencies.** The server uses only Node; the pages use only the browser.
- **Plain language.** Messages and docs are read by people who aren't developers. Say what to do, not what went wrong inside.
- Add or update tests with your change, and run `npm test` before opening a pull request.

## Pull requests

Keep each one to a single change, describe what someone would see before and after, and add a screenshot for anything visual.

By contributing, you agree that your contribution is licensed under the [MIT licence](LICENSE).

## Be kind

Assume good intent, keep feedback about the work, and help newcomers. Harassment of any kind isn't welcome here.
