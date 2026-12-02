# PR Commit Prev/Next for GitHub & Forgejo

A small Chrome extension that adds a floating **‹ Prev · 3 / 8 · Next ›** bar to pull requests on **GitHub** and **Forgejo** (including [Codeberg](https://codeberg.org) and self-hosted Forgejo). Use it to step through a PR's commits one at a time.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark.png">
  <img alt="A GitHub pull request commit page with the extension's floating Prev · 3 / 6 · Next bar in the bottom-right corner" src="docs/screenshot-light.png">
</picture>

<sub>The extension's bar (outlined in orange for this screenshot) on commit 3 of 6. GitHub's own Prev / Next in the commit header scrolls away with the page; this bar stays in the corner.</sub>

- The bar sits in the bottom-right corner and stays there while you scroll.
- It shows which commit you're on and how many there are, e.g. **3 / 8**.
- Keyboard shortcuts: **⌥⇧← / ⌥⇧→** (macOS) or **Alt+Shift+← / →** (Windows/Linux).
- It works on **github.com** and **codeberg.org** straight away. You can add your own Forgejo sites in its settings.
- It works on private repos, using the login you already have on the site.
- It collects no data.

## Install

The extension isn't on the Chrome Web Store, so you load it yourself. It takes about a minute.

### 1. Get the files

**Option A: download a ZIP**

1. On this page, click the green **Code** button, then **Download ZIP**.
2. Unzip it into a folder you'll keep, e.g. `~/Extensions/github-pr-nav-main`. Chrome loads the extension from that folder, so don't delete it afterwards.

**Option B: clone with git**

```bash
git clone https://github.com/codebymini/github-pr-nav.git
```

### 2. Load it into Chrome

1. Open `chrome://extensions` in the address bar.
2. Turn on **Developer mode** (toggle in the top-right corner).
3. Click **Load unpacked**.
4. Select the folder you unzipped or cloned: the one that contains `manifest.json`.
5. Reload any GitHub or Codeberg tabs you already had open.

You should now see **PR Commit Prev/Next (GitHub & Forgejo)** in your extensions list. Pin it from the puzzle-piece menu if you want its icon in the toolbar. That's only needed for quick access to the settings; the bar works without it.

**Other browsers:** Edge (`edge://extensions`), Brave (`brave://extensions`), Arc and other Chromium browsers use the same steps. Firefox hasn't been tested.

### 3. Add your own Forgejo site (optional)

GitHub and Codeberg work without this step. For a self-hosted Forgejo site:

1. Open the extension's settings. Either click its toolbar icon, or go to `chrome://extensions` → **Details** on the extension's card → **Extension options**.
2. Under **Your Forgejo sites**, type the site's address (e.g. `https://git.example.com`) and click **Add site**.
3. Chrome asks whether the extension may read that site. Click **Allow**.
4. Reload any tabs you have open on that site.

The extension only gets access to the sites you add, never to every website. Click **Remove** next to a site to take its access away again. Sites installed under a sub-path (e.g. `https://example.com/git/`) work too: add `https://example.com`.

Gitea, which Forgejo is based on, uses the same pages, so adding a Gitea site will probably work as well, but this hasn't been tested.

### Updating

- **ZIP:** download the new ZIP and replace the folder's contents.
- **git:** run `git pull` in the folder.

Then click the **reload** icon (↻) on the extension's card in `chrome://extensions`, and reload your open tabs. Sites you added in the settings are kept.

### Uninstalling

Click **Remove** on the extension's card in `chrome://extensions`.

## Usage

Open any pull request.

| Where you are | The bar shows | Prev | Next |
| --- | --- | --- | --- |
| A single commit: `/pull/123/commits/<sha>` (GitHub) or `/pulls/123/commits/<sha>` (Forgejo) | `3 / 8` | Previous commit | Next commit |
| Anywhere else in the PR (Conversation, Files changed, Checks…) | `– / 8` | Latest commit | First commit |

- Commits are numbered **oldest first**. On GitHub that's the same order as the Commits tab. Forgejo's Commits tab lists the newest first, but the bar still counts from the oldest, like Forgejo's own Prev / Next on a commit page.
- On the first commit Prev is greyed out; on the last commit Next is greyed out.
- Click the counter in the middle to open the PR's Commits tab.
- Hover over Prev or Next to see the commit it leads to (short SHA and message).

### Keyboard shortcuts

| Action | macOS | Windows / Linux |
| --- | --- | --- |
| Previous commit | ⌥ ⇧ ← | Alt + Shift + ← |
| Next commit | ⌥ ⇧ → | Alt + Shift + → |

Shortcuts are ignored while you're typing in a text field.

### Moving the bar

The bar is 24 px from the bottom-right corner. To put it somewhere else, edit `right` / `bottom` in `content.css` and reload the extension. For example, `top: 14px; left: 50%; transform: translateX(-50%);` puts it at the top centre.

## How it works

On a pull request, the extension loads the PR's commit list from the same site, using your existing login. It starts as soon as the page starts loading, so the list arrives in parallel with the page instead of after it.

- **GitHub:** the list comes from the PR's Commits tab. GitHub moves between pages without full reloads, so the extension watches for page changes and updates the bar as you navigate.
- **Forgejo:** the list comes from the small JSON list that Forgejo's own "changes from commit" dropdown uses (`…/pulls/123/commits/list`). That's much faster than the Commits tab, which also checks every commit's signature and CI status. Older Forgejo versions without it fall back to the Commits tab. Forgejo lists commits newest first; the extension reverses that.
- **Cache:** commit lists are cached in the extension's own storage, so the bar appears straight away when you open another commit of the same PR, even in a new tab. A cached list is re-checked in the background once it's a minute old, and right away if you open a commit it doesn't know about (e.g. after a force-push).
- **Theme:** the bar uses the site's own theme colours (GitHub's or Forgejo's), so it follows light and dark mode.

## Privacy and permissions

- **Built-in sites:** the extension runs on `github.com` and `codeberg.org`.
- **Your own sites:** it runs on a self-hosted site only after you add it in the settings and allow access in Chrome's prompt.
- **`storage`:** keeps the list of sites you added (synced with your Chrome profile, if you use Chrome sync) and the commit-list cache (kept on this computer only).
- **`scripting`:** shows the bar on the sites you added.
- **Network:** the only requests it makes are for the pull request's own commit list on the same site. Nothing is sent anywhere else.
- **Stored data:** besides your site list, the only thing stored is a cache of commit IDs and first lines for the last 100 pull requests you opened. It stays in the extension's storage on your computer and is removed when you uninstall the extension.

## Files

| File | What it does |
| --- | --- |
| `manifest.json` | Extension config (Manifest V3) |
| `content.js` | Runs on PR pages: fetches the commit list and draws the bar |
| `content.css` | Styling. Uses GitHub's or Forgejo's theme colours, so it follows light/dark mode |
| `options.html`, `options.js` | Settings page for adding your own Forgejo sites |
| `background.js` | Turns the bar on for the sites you added |
| `sites.js` | Shared helpers for the site list |
| `icons/` | Extension icons |
| `docs/` | Screenshots used in this README (not part of the extension) |

## Troubleshooting

- **The bar doesn't appear:**
  - Make sure the extension is turned on in `chrome://extensions`, then reload the tab.
  - On a self-hosted Forgejo site, open the settings and check that the site is listed as **Active**. If it says **Needs access**, click **Allow access**.
- **The bar shows `–` with greyed-out buttons:** the commit list couldn't be loaded. Reload the page. If it keeps happening, the site may have changed its page structure; please open an issue.
- **You changed the files but nothing happened:** click reload (↻) on the extension's card, then reload the tab.

## License

[MIT](LICENSE)
