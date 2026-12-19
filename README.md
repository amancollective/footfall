<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/footfall-logo-on-dark.svg">
    <img src="assets/brand/footfall-logo.svg" alt="Footfall" width="260">
  </picture>
</p>

<p align="center"><b>See who's actually reading your Notion pages.</b><br>One embed block gives you views, readers, how many reach the end, devices, countries and time of day. No cookies, no analytics company in the middle, and you host it.</p>

<p align="center">
  <a href="#install-it"><b>Install it</b></a> ·
  <a href="https://amancollective.github.io/footfall/app/">Try the demo</a> ·
  <a href="#add-it-to-a-notion-page">Add it to a page</a> ·
  <a href="https://amancollective.github.io/footfall/">Website</a>
</p>

![The Footfall dashboard for a Notion page: views, readers, the share who reached the end, a day-by-day chart, devices, countries and time of day.](docs/example.png)

## What it does

People publish job boards, roadmaps, portfolios, guides and pitch pages straight from Notion. Notion shows only a rough view count, and it can't run analytics scripts on its own pages. Footfall works around that with an embed block.

- **One embed block.** Paste a link into a `/embed` block near the top of the page. Each time someone opens the page, Footfall counts the view.
- **Who got to the end.** Add a second embed at the bottom. Notion only loads an embed when it scrolls into view, so Footfall can tell how many readers finished the page.
- **Readers, not just views.** Footfall tells repeat views from new readers with an anonymous code that changes every day. It can't be traced back to a person, and it's thrown away each night.
- **Devices, browsers, countries and time of day,** for each page.
- **Your own domain too.** If your Notion site runs on its own domain through Super, Fruition or similar, one line of custom code counts every page on it and shows where readers came from.
- **Share the numbers.** Make a read-only link for a client, a teammate or a sponsor. You can also show a small public view count inside the embed.
- **No cookies and no banner needed.** Footfall stores no IP addresses and nothing about who a reader is. [Try the demo](https://amancollective.github.io/footfall/app/) to see the dashboard with made-up numbers.

## Install it

Footfall needs to run somewhere that's always on, so Notion pages can reach it. Pick one way:

### On Render

1. Fork this repository on GitHub.
2. In [Render](https://render.com), click **New**, then **Blueprint**, and pick your fork. Render reads `render.yaml` and sets everything up, with a small disk for your numbers. The disk needs a paid plan; on the free plan everything would be lost each time the app restarts.
3. Open your app's address and sign in. The password is the `FOOTFALL_PASSWORD` value Render made for you, under **Environment**.

### With Docker

```bash
docker build -t footfall .
docker run -d -p 8080:8080 -v footfall-data:/data \
  -e FOOTFALL_PASSWORD='choose-a-long-password' \
  footfall
```

Put it behind HTTPS (a reverse proxy such as Caddy, or your host's load balancer) and set `FOOTFALL_TRUST_PROXY=1`. Notion pages are served over HTTPS, so they won't load an embed from a plain `http://` address.

### On your own computer, to try it

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/amancollective/footfall.git
cd footfall
npm start
```

Open [http://localhost:8080](http://localhost:8080). Without a password, the dashboard only opens on the computer running it. Notion can't reach your computer, so to count real readers you'll need one of the ways above.

## Add it to a Notion page

1. In the dashboard, click **Track a page**, give it a name, and choose **On Notion**.
2. Copy the link Footfall shows, like `https://footfall.yoursite.com/e/k3m9x2qa`.
3. In Notion, open the page, type `/embed` near the top, paste the link and press **Embed link**.
4. Drag the embed's bottom edge up to make it as small as Notion allows. It's blank unless you turned on the public view count.
5. To see how many readers get to the end, add a second embed at the very bottom of the page with the link that ends in `?at=end`.

Open the page from a private window to check. The view shows up in the dashboard within a few seconds. Views you make while editing the page inside Notion aren't counted.

Give each page you want to track its own entry in Footfall. Notion tells an embed which site it's on, but not which page, so one embed link is one page.

### Options for the embed link

| Add to the link | What it does |
| --- | --- |
| `?at=end` | Counts readers who reached this point, instead of a view. Put it at the bottom. |
| `?show=count` | Shows the page's total views inside the embed. Turn on **Let the embed show a public view count** first. |
| `&theme=dark` | Lighter text, for pages with a dark background. |
| `&align=left` or `&align=right` | Where the count sits in the embed. |

## On your own domain

If your Notion site is published through a service that lets you add custom code (Super, Fruition, Feather and similar), choose **On my own domain** when you add it. Footfall gives you one line to paste into the site's head code:

```html
<script defer src="https://footfall.yoursite.com/f.js" data-page="k3m9x2qa"></script>
```

It counts every page on the site, notes when a reader scrolls to the bottom, and shows which page was read and where readers came from (Google, LinkedIn, a newsletter link with `utm_source` and so on). Notion's own `notion.site` pages can't run scripts, which is why they use the embed instead.

## What Footfall can and can't see

| | Embed on notion.site | Script on your own domain |
| --- | --- | --- |
| Views and readers | Yes | Yes |
| Reached the end | With a second embed | Yes |
| Devices, browsers, time of day | Yes | Yes |
| Countries | When Footfall runs behind Cloudflare, Vercel or another host that adds a country | Same |
| Where readers came from | No: Notion doesn't pass this to embeds | Yes |
| Which page on the site | One embed link per page | Yes |

A few more things to know:

- **Readers are counted per day.** Someone who reads the page on Monday and again on Tuesday counts as one reader each day. That's the price of not tracking anyone.
- **Some readers can't be counted.** Ad blockers that block analytics, and readers who never scroll an embed into view, aren't counted. The numbers are a floor, not an exact total.
- **Link previews and bots** (Slack, X and search engines fetching the page) are left out.

## Settings

| Setting | What it does |
| --- | --- |
| `FOOTFALL_PASSWORD` | Your dashboard password. Needed on any server. |
| `FOOTFALL_TRUST_PROXY` | Set to `1` behind a proxy such as Render's or Cloudflare's, so Footfall reads each reader's address and country correctly. |
| `FOOTFALL_DATA_DIR` | Where your pages and numbers are kept. Default `./data`. |
| `PORT`, `HOST` | Where to listen. Default `127.0.0.1:8080`; use `HOST=0.0.0.0` on a server. |

In the dashboard, **Settings** sets the time zone days and hours are counted in. Each page has **Only count views on these sites**: list your site, like `yourname.notion.site`, so a copy of your embed on someone else's page isn't counted. If views stop arriving after you set it, clear it: some browsers don't say which site an embed is on. **Download CSV** gives a page's daily numbers for a spreadsheet.

## Privacy

Footfall uses no cookies and stores nothing in the reader's browser. For each view it keeps a daily total: a count, the kind of device and browser, the country if your host provides one, and the hour. To count readers it makes a one-way code from the reader's address, browser, the page and a random value that changes every day. Today's codes and the random value are kept only until midnight, then deleted, so earlier days can't be matched with anyone. IP addresses and browser details are never written to disk; only the daily totals are kept.

This is the same approach privacy-focused analytics tools use. Whether you need a cookie banner or a privacy notice depends on where you are and what else your pages do, so check the rules that apply to you.

## Making changes

```bash
npm test     # counting, the embed, the script, sharing and sign-in
```

The server is `server.mjs`; counting and daily totals are in `src/store.js`; reading a visit is in `src/visitor.js`; the dashboard and demo are in `site/app/`. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Want help?

Footfall is made by **Aman Dudeja**. If you'd like it set up for your Notion pages, or your Notion site turned into something that brings in work, get in touch at **[amandudeja.com](https://amandudeja.com)**.

## Licence

Footfall is released under the [MIT licence](LICENSE). You can use it, change it and build it into your own product, including a paid one. We chose MIT because it's a small tool people run for their own pages, and they shouldn't need to read a licence twice to do that.

The fonts are under the SIL Open Font Licence (see [site/fonts](site/fonts/README.md)). The example pages and numbers are made up. The Footfall name and logo identify this project; see [docs/brand.md](docs/brand.md) for how to use them. Notion is a trademark of Notion Labs; Footfall isn't made by or connected with Notion.

## Contributing

Bug reports, ideas and fixes are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md).
