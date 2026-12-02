// PR Commit Prev/Next — content script for GitHub and Forgejo.
//
// Adds a floating "‹ Prev · 3 / 8 · Next ›" control to pull request pages
// that steps through the PR's commits one at a time (oldest first).
//
// On a single-commit page it shows which commit you're on. Anywhere else in
// the PR it shows "– / 8": Next opens the first commit and Prev opens the
// latest one.
//
// URL shapes:
//   GitHub:  /owner/repo/pull/123            /owner/repo/pull/123/commits/<sha>
//   Forgejo: [/sub/path]/owner/repo/pulls/123  …/pulls/123/commits/<sha>
// (Forgejo is also what Codeberg runs; Gitea uses the same URLs.)
(() => {
  'use strict';
  if (window.__prnavLoaded) return;
  window.__prnavLoaded = true;

  const ROOT_ID = 'prnav-root';
  const CACHE_PREFIX = 'prnav:commits:'; // sessionStorage, per PR
  const FRESH_MS = 60 * 1000; // re-check the commit list after this long
  const PR_PATHS = [
    { style: 'github', word: 'pull', re: /^()\/([^/]+)\/([^/]+)\/pull\/(\d+)(?=\/|$)/ },
    // Forgejo can be installed under a sub-path, e.g. https://example.com/git/.
    { style: 'forgejo', word: 'pulls', re: /^((?:\/[^/]+)*?)\/([^/]+)\/([^/]+)\/pulls\/(\d+)(?=\/|$)/ },
  ];
  const SINGLE_COMMIT = /^\/(commits|changes|files)\/([0-9a-f]{7,40})\/?$/i;
  const FULL_SHA = /^[0-9a-f]{40}$/i;
  const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const KEY_HINT = { prev: IS_MAC ? '⌥⇧←' : 'Alt+Shift+←', next: IS_MAC ? '⌥⇧→' : 'Alt+Shift+→' };

  const cleanText = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const shortSha = (sha) => sha.slice(0, 7);

  function parseLocation() {
    const path = location.pathname;
    for (const { style, word, re } of PR_PATHS) {
      const m = path.match(re);
      if (!m) continue;
      const base = `${m[1]}/${m[2]}/${m[3]}/${word}/${m[4]}`;
      const c = path.slice(m[0].length).match(SINGLE_COMMIT);
      return {
        style,
        base,
        key: `${location.host}${base}`.toLowerCase(), // cache key; the cache is shared by all sites
        // Keep whichever single-commit URL style the site is using.
        segment: c ? c[1].toLowerCase() : 'commits',
        sha: c ? c[2].toLowerCase() : '',
      };
    }
    return null;
  }

  const indexOfSha = (commits, sha) => commits.findIndex((c) => c.sha.startsWith(sha));

  // ------------------------------------------------------- commit list

  // GitHub's React pages ship their data as JSON in <script> tags. On the
  // Commits tab the commits sit in arrays named "commits" (one per date group),
  // oldest first.
  function commitsFromJson(doc) {
    const out = [];
    const seen = new Set();
    const visit = (o, depth) => {
      if (!o || typeof o !== 'object' || depth > 40) return;
      if (Array.isArray(o)) {
        for (const v of o) visit(v, depth + 1);
        return;
      }
      for (const [k, v] of Object.entries(o)) {
        if (k === 'commits' && Array.isArray(v)) {
          for (const c of v) {
            if (!c || typeof c.oid !== 'string' || !FULL_SHA.test(c.oid)) continue;
            const sha = c.oid.toLowerCase();
            if (seen.has(sha)) continue;
            seen.add(sha);
            out.push({ sha, title: cleanText(c.shortMessage || c.messageHeadline || c.message || '') });
          }
        } else {
          visit(v, depth + 1);
        }
      }
    };
    for (const s of doc.querySelectorAll('script[type="application/json"][data-target="react-app.embeddedData"]')) {
      try {
        visit(JSON.parse(s.textContent), 0);
      } catch {
        /* not JSON */
      }
    }
    return out;
  }

  // The full SHA a link points to, if it's one of this PR's commit pages.
  function shaFromLink(a, base) {
    const prefix = `${base}/commits/`.toLowerCase();
    let path;
    try {
      path = new URL(a.getAttribute('href'), location.origin).pathname.toLowerCase();
    } catch {
      return '';
    }
    if (!path.startsWith(prefix)) return '';
    const sha = path.slice(prefix.length).replace(/\/$/, '');
    return FULL_SHA.test(sha) ? sha : '';
  }

  // Fallback: commit links in page order.
  function commitsFromDom(doc, base) {
    const bySha = new Map();
    for (const a of doc.querySelectorAll('a[href]')) {
      const sha = shaFromLink(a, base);
      if (!sha) continue;
      const text = cleanText(a.textContent);
      const title = /^[0-9a-f]{7,40}$/i.test(text) ? '' : text;
      const existing = bySha.get(sha);
      if (!existing) bySha.set(sha, { sha, title });
      else if (!existing.title && title) existing.title = title;
    }
    return [...bySha.values()];
  }

  // First line of a Forgejo commit row's message. The subject is split into
  // several links around issue references ("fix: thing (#123)"), followed by
  // the CI status and the commit body, which we skip.
  function forgejoSubject(row) {
    const wrap = row && row.querySelector('.message-wrapper');
    if (!wrap) return '';
    let text = '';
    for (const node of wrap.childNodes) {
      if (node.nodeType === Node.TEXT_NODE || node.nodeName === 'A') text += node.textContent;
      else if (node.nodeType === Node.ELEMENT_NODE) break;
    }
    return cleanText(text);
  }

  // Forgejo renders the Commits tab on the server, newest first, so flip it
  // to oldest first (unless the row timestamps say it already is).
  function commitsFromForgejo(doc, base) {
    const commits = commitsFromDom(doc, base);
    const rows = new Map();
    for (const a of doc.querySelectorAll('a.sha[href]')) {
      const sha = shaFromLink(a, base);
      if (!sha || rows.has(sha)) continue;
      const row = a.closest('.commit, tr, li');
      const time = row && row.querySelector('relative-time[datetime], [datetime]');
      rows.set(sha, { title: forgejoSubject(row), time: Date.parse(time ? time.getAttribute('datetime') : '') });
    }
    for (const c of commits) {
      const row = rows.get(c.sha);
      if (row && row.title) c.title = row.title;
    }
    return oldestFirst(commits, (c) => rows.get(c.sha)?.time);
  }

  // Forgejo lists commits newest first. Flip to oldest first, unless the
  // timestamps say the list already is (unparseable or equal: assume newest first).
  function oldestFirst(commits, timeOf) {
    const first = timeOf(commits[0]);
    const last = timeOf(commits[commits.length - 1]);
    return first < last ? commits : commits.reverse();
  }

  function readCommits(doc, pr) {
    if (pr.style === 'forgejo') return commitsFromForgejo(doc, pr.base);
    const fromJson = commitsFromJson(doc);
    return fromJson.length ? fromJson : commitsFromDom(doc, pr.base);
  }

  // Forgejo (and Gitea ≥ 1.20) has a small JSON list of a PR's commits: the one
  // behind its own "changes from commit" dropdown. It's much quicker than the
  // Commits tab, which also checks every commit's signature and CI status.
  async function forgejoCommitList(pr) {
    try {
      const res = await fetch(`${pr.base}/commits/list`, {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok || !(res.headers.get('content-type') || '').includes('json')) return null;
      const data = await res.json();
      if (!data || !Array.isArray(data.commits)) return null;
      const commits = data.commits
        .filter((c) => c && typeof c.id === 'string' && FULL_SHA.test(c.id))
        .map((c) => ({ sha: c.id.toLowerCase(), title: cleanText(c.summary), time: Date.parse(c.time) }));
      if (!commits.length) return null;
      return oldestFirst(commits, (c) => c.time).map(({ sha, title }) => ({ sha, title }));
    } catch {
      return null;
    }
  }

  async function loadCommitList(pr) {
    if (pr.style === 'forgejo') {
      const fast = await forgejoCommitList(pr);
      if (fast) return fast;
    }
    // GitHub, or an older Forgejo without the JSON list: read the Commits tab.
    const res = await fetch(`${pr.base}/commits`, { credentials: 'same-origin', headers: { Accept: 'text/html' } });
    if (!res.ok) return [];
    return readCommits(new DOMParser().parseFromString(await res.text(), 'text/html'), pr);
  }

  // ---------------------------------------------------------------- cache

  // Commit lists are cached so the bar can appear straight away: in memory for
  // this page, and in the extension's local storage so other tabs and later
  // visits can reuse them. A cached list is still re-checked in the background
  // once it's a minute old. (Outside the extension, e.g. in tests,
  // sessionStorage stands in for extension storage.)
  const CACHE_MAX = 100; // PRs kept in extension storage
  const extStorage = (() => {
    try {
      return chrome.storage.local || null;
    } catch {
      return null;
    }
  })();
  const memoryCache = new Map();

  async function readCache(key) {
    if (memoryCache.has(key)) return memoryCache.get(key);
    let entry = null;
    try {
      entry = extStorage
        ? (await extStorage.get(CACHE_PREFIX + key))[CACHE_PREFIX + key]
        : JSON.parse(sessionStorage.getItem(CACHE_PREFIX + key) || 'null');
    } catch {
      /* storage unavailable (e.g. extension was reloaded): just fetch */
    }
    if (!entry || !Array.isArray(entry.commits)) return null;
    memoryCache.set(key, entry);
    return entry;
  }

  async function writeCache(key, entry) {
    memoryCache.set(key, entry);
    try {
      if (!extStorage) {
        sessionStorage.setItem(CACHE_PREFIX + key, JSON.stringify(entry));
        return;
      }
      await extStorage.set({ [CACHE_PREFIX + key]: entry });
      const all = await extStorage.get(null);
      const keys = Object.keys(all).filter((k) => k.startsWith(CACHE_PREFIX));
      if (keys.length > CACHE_MAX) {
        keys.sort((a, b) => (all[a].ts || 0) - (all[b].ts || 0));
        await extStorage.remove(keys.slice(0, keys.length - CACHE_MAX));
      }
    } catch {
      /* storage full or unavailable: the memory cache still works */
    }
  }

  const inFlight = new Map();
  function fetchCommits(pr) {
    if (!inFlight.has(pr.key)) {
      const job = (async () => {
        try {
          const commits = await loadCommitList(pr);
          if (!commits.length) return null;
          const entry = { commits, ts: Date.now() };
          writeCache(pr.key, entry);
          return entry;
        } catch {
          return null;
        }
      })().finally(() => inFlight.delete(pr.key));
      inFlight.set(pr.key, job);
    }
    return inFlight.get(pr.key);
  }

  // ---------------------------------------------------------------- widget

  let current = null; // what the widget shows: { pr, commits?, status? }
  let wantedKey = '';
  let renderToken = 0;

  async function showFor(pr) {
    const token = ++renderToken;
    const cached = await readCache(pr.key);
    if (token !== renderToken) return;
    // A cached list that doesn't contain this commit (new push) would show the
    // wrong position, so treat it as missing.
    const usable = cached && (!pr.sha || indexOfSha(cached.commits, pr.sha) >= 0);
    render(usable ? { pr, commits: cached.commits } : { pr, status: 'loading' });
    if (usable && Date.now() - cached.ts < FRESH_MS) return;

    const fresh = await fetchCommits(pr);
    if (token !== renderToken) return;
    if (fresh) render({ pr, commits: fresh.commits });
    else if (!usable) render({ pr, status: 'error' });
  }

  function chevron(dir) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', dir === 'prev' ? 'M10 3.5 5.5 8l4.5 4.5' : 'M6 3.5 10.5 8 6 12.5');
    svg.append(path);
    return svg;
  }

  function navButton(dir, commit, pr, disabledTip, verb) {
    const el = document.createElement(commit ? 'a' : 'span');
    el.className = `prnav-btn prnav-${dir}`;
    const label = document.createElement('span');
    label.textContent = dir === 'prev' ? 'Prev' : 'Next';
    if (dir === 'prev') el.append(chevron(dir), label);
    else el.append(label, chevron(dir));
    if (commit) {
      el.href = `${pr.base}/${pr.segment}/${commit.sha}`;
      el.dataset.prnav = dir;
      const what = verb || (dir === 'prev' ? 'Previous commit' : 'Next commit');
      el.title = `${what}: ${shortSha(commit.sha)} ${commit.title}`.trim() + `  (${KEY_HINT[dir]})`;
    } else {
      el.setAttribute('aria-disabled', 'true');
      el.title = disabledTip;
    }
    return el;
  }

  function positionLabel(text, href, tip) {
    const el = document.createElement(href ? 'a' : 'span');
    el.className = 'prnav-pos';
    el.textContent = text;
    el.title = tip;
    if (href) el.href = href;
    return el;
  }

  function buildControls({ pr, commits, status }) {
    if (!commits) {
      const tip = status === 'loading' ? 'Loading commits…' : 'Couldn’t load this pull request’s commits.';
      return [
        navButton('prev', null, pr, tip),
        positionLabel(status === 'loading' ? '…' : '–', null, tip),
        navButton('next', null, pr, tip),
      ];
    }
    const n = commits.length;
    const listHref = `${pr.base}/commits`;
    const idx = pr.sha ? indexOfSha(commits, pr.sha) : -1;
    if (idx < 0) {
      // Not on a single commit (Conversation, Files changed, …): jump in.
      return [
        navButton('prev', commits[n - 1], pr, '', 'Latest commit'),
        positionLabel(`– / ${n}`, listHref, `${n} commit${n === 1 ? '' : 's'} in this pull request`),
        navButton('next', commits[0], pr, '', 'First commit'),
      ];
    }
    return [
      navButton('prev', commits[idx - 1], pr, 'This is the first commit'),
      positionLabel(`${idx + 1} / ${n}`, listHref, 'All commits'),
      navButton('next', commits[idx + 1], pr, 'This is the last commit'),
    ];
  }

  // The script starts before the page has a <body> (so the commit list can load
  // in parallel with the page); draw the bar as soon as there is one.
  let waitingForBody = false;
  function render(view) {
    current = view;
    if (!document.body) {
      if (!waitingForBody) {
        waitingForBody = true;
        document.addEventListener(
          'DOMContentLoaded',
          () => {
            waitingForBody = false;
            if (current) render(current);
          },
          { once: true }
        );
      }
      return;
    }
    let root = document.getElementById(ROOT_ID);
    if (!root) {
      root = document.createElement('nav');
      root.id = ROOT_ID;
      root.setAttribute('aria-label', 'Commit navigation');
    }
    root.className = `prnav-${view.pr.style}`;
    root.replaceChildren(...buildControls(view));
    if (!root.isConnected) document.body.append(root);
  }

  function removeWidget() {
    renderToken++;
    current = null;
    wantedKey = '';
    document.getElementById(ROOT_ID)?.remove();
  }

  // ---------------------------------------------------------------- wiring

  function tick() {
    const pr = parseLocation();
    if (!pr) {
      if (wantedKey || current) removeWidget();
      return;
    }
    const key = `${pr.key}|${pr.segment}|${pr.sha}`;
    if (key !== wantedKey) {
      wantedKey = key;
      showFor(pr);
    } else if (current && !document.getElementById(ROOT_ID)) {
      render(current); // GitHub re-rendered the page and dropped us
    }
  }

  let timer = 0;
  function schedule() {
    if (!timer) {
      timer = setTimeout(() => {
        timer = 0;
        tick();
      }, 150);
    }
  }

  // GitHub navigates without full page loads (Turbo + React), so watch the DOM.
  // (Observe `document` itself: at document_start there may be no <html> yet.)
  new MutationObserver(schedule).observe(document, { childList: true, subtree: true });
  document.addEventListener('turbo:load', schedule);
  window.addEventListener('popstate', schedule);
  window.addEventListener('pageshow', schedule);

  document.addEventListener(
    'keydown',
    (e) => {
      if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const t = e.target;
      if (t instanceof Element && (t.closest('input, textarea, select') || t.isContentEditable)) return;
      const dir = e.key === 'ArrowLeft' ? 'prev' : 'next';
      const link = document.querySelector(`#${ROOT_ID} a[data-prnav="${dir}"]`);
      if (link) {
        e.preventDefault();
        link.click();
      }
    },
    true
  );

  tick();
})();
