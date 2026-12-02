// Service worker. GitHub and Codeberg are covered by manifest.json; this keeps
// a content script registered for the self-hosted Forgejo sites the user
// added on the options page (and was granted access to).
importScripts('sites.js');

const { SITES_KEY, SCRIPT_ID, matchPatternFor } = globalThis.PrNavSites;

async function syncContentScripts() {
  const { [SITES_KEY]: sites = [] } = await chrome.storage.sync.get(SITES_KEY);
  const matches = [];
  for (const site of sites) {
    const pattern = matchPatternFor(site);
    if (!matches.includes(pattern) && (await chrome.permissions.contains({ origins: [pattern] }))) {
      matches.push(pattern);
    }
  }
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] });
  if (existing.length) await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
  if (matches.length) {
    await chrome.scripting.registerContentScripts([
      { id: SCRIPT_ID, matches, js: ['content.js'], css: ['content.css'], runAt: 'document_start' },
    ]);
  }
}

// Several events can fire at once (e.g. a site added + its permission
// granted), so run syncs one after another.
let queue = Promise.resolve();
function scheduleSync() {
  queue = queue.then(syncContentScripts).catch((err) => console.error('PR Commit Prev/Next: sync failed', err));
  return queue;
}

chrome.runtime.onInstalled.addListener(scheduleSync);
chrome.runtime.onStartup.addListener(scheduleSync);
chrome.permissions.onAdded.addListener(scheduleSync);
chrome.permissions.onRemoved.addListener(scheduleSync);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && SITES_KEY in changes) scheduleSync();
});

// Clicking the toolbar icon opens the settings.
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
