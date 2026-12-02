// Shared by background.js and options.js: the list of self-hosted Forgejo
// sites the user added on the options page (GitHub and Codeberg are built in).
(() => {
  const SITES_KEY = 'forgejoSites'; // chrome.storage.sync: ["https://git.example.com", ...]
  const SCRIPT_ID = 'forgejo-sites'; // dynamic content script covering those sites
  const BUILT_IN = ['github.com', 'codeberg.org'];
  const HOSTNAME = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i;

  // Turns what the user typed ("git.example.com", "https://git.example.com/explore")
  // into an origin ("https://git.example.com"), or explains what's wrong.
  function normalizeSite(input) {
    const raw = String(input || '').trim();
    if (!raw) return { error: 'Enter your Forgejo site’s address, e.g. https://git.example.com' };
    const text = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
    let url;
    try {
      url = new URL(text);
    } catch {
      return { error: `“${raw}” isn’t a valid web address.` };
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return { error: 'Only http:// and https:// addresses work.' };
    }
    if (!HOSTNAME.test(url.hostname)) return { error: `“${url.hostname}” isn’t a valid host name.` };
    if (BUILT_IN.includes(url.hostname.toLowerCase())) {
      return { error: `${url.hostname} already works without adding it.` };
    }
    return { site: url.origin };
  }

  // Chrome match pattern for a site. Match patterns can't hold a port, so this
  // covers every port on that host.
  function matchPatternFor(site) {
    const url = new URL(site);
    return `${url.protocol}//${url.hostname}/*`;
  }

  globalThis.PrNavSites = { SITES_KEY, SCRIPT_ID, BUILT_IN, normalizeSite, matchPatternFor };
})();
