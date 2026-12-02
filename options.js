// Options page: add / remove self-hosted Forgejo sites. background.js picks
// up the changes and (un)registers the content script for them.
const { SITES_KEY, normalizeSite, matchPatternFor } = globalThis.PrNavSites;

const list = document.getElementById('sites');
const empty = document.getElementById('empty');
const form = document.getElementById('add-form');
const input = document.getElementById('site-input');
const message = document.getElementById('message');

async function getSites() {
  return (await chrome.storage.sync.get(SITES_KEY))[SITES_KEY] || [];
}

function setSites(sites) {
  return chrome.storage.sync.set({ [SITES_KEY]: sites });
}

function say(text, kind = '') {
  message.textContent = text;
  message.className = kind;
}

function button(label, onClick) {
  const el = document.createElement('button');
  el.type = 'button';
  el.textContent = label;
  el.addEventListener('click', onClick);
  return el;
}

// chrome.permissions.request must run straight from a click, before any
// await, or Chrome won't show its prompt.
function requestAccess(site) {
  return chrome.permissions.request({ origins: [matchPatternFor(site)] });
}

async function render() {
  const sites = await getSites();
  const rows = [];
  for (const site of sites) {
    const granted = await chrome.permissions.contains({ origins: [matchPatternFor(site)] });
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.className = 'site';
    name.textContent = site;
    const status = document.createElement('span');
    status.className = `status ${granted ? 'ok' : 'warn'}`;
    status.textContent = granted ? 'Active' : 'Needs access';
    li.append(name, status);
    if (!granted) {
      li.append(
        button('Allow access', () => {
          requestAccess(site).then((ok) => {
            say(ok ? `Access to ${site} allowed.` : `Chrome didn’t allow access to ${site}.`, ok ? 'ok' : 'error');
            render();
          });
        })
      );
    }
    li.append(
      button('Remove', async () => {
        await setSites((await getSites()).filter((s) => s !== site));
        // Only give the permission back if no other saved site needs the same host.
        const stillNeeded = (await getSites()).some((s) => matchPatternFor(s) === matchPatternFor(site));
        if (!stillNeeded) await chrome.permissions.remove({ origins: [matchPatternFor(site)] });
        say(`Removed ${site}.`);
        render();
      })
    );
    rows.push(li);
  }
  list.replaceChildren(...rows);
  list.hidden = rows.length === 0;
  empty.hidden = rows.length > 0;
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const { site, error } = normalizeSite(input.value);
  if (error) {
    say(error, 'error');
    return;
  }
  requestAccess(site).then(async (granted) => {
    if (!granted) {
      say(`Chrome didn’t allow access to ${site}, so it wasn’t added.`, 'error');
      return;
    }
    const sites = await getSites();
    if (!sites.includes(site)) await setSites([...sites, site]);
    input.value = '';
    say(`Added ${site}. Reload any tabs you have open there.`, 'ok');
    render();
  });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && SITES_KEY in changes) render();
});
chrome.permissions.onAdded.addListener(render);
chrome.permissions.onRemoved.addListener(render);

render();
