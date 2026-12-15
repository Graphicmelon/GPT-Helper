import { currentId } from './core.js';

const HISTORY = '#history, [data-testid="history"], nav[aria-label="Chat history"], nav[aria-label="聊天记录"]';
const SIDEBAR = '#stage-slideover-sidebar, #sidebar, [data-testid="sidebar"]';
const SECTION_HEADING = '[class~="group/nav-section-title"]';
const savedAttribute = (node, name) => { const value = node.getAttribute(name); return () => value === null ? node.removeAttribute(name) : node.setAttribute(name, value); };

// Decorate the site's own links. Never reconstruct the history or move React-owned nodes.
export function connectSidebar({ header, footer, onChange, onToggle, onEscape }) {
  let binding = null, timer, mode = false, phase = 'idle', selected = new Set(), states = new Map();
  const records = new Map(), rowRecords = new WeakMap(), deleted = new Set(), titles = new Map();
  function visible(node) {
    for (let parent = node; parent; parent = parent.parentElement) {
      if (parent.matches('[hidden], [aria-hidden="true"], [inert]')) return false;
      const style = getComputedStyle(parent);
      if (style.display === 'none' || (style.visibility === 'hidden' && !parent.closest('.gph-heading-row.gph-managing'))) return false;
    }
    return true;
  }
  function getHeading(history, sidebar) {
    // New ChatGPT uses a dropdown label for Recents, sometimes outside #history.
    const labels = [...sidebar.querySelectorAll('h2,h3,[data-testid="history-title"],button,span,div')]
      .filter(node => !node.closest('[data-gph-owned],a') && visible(node) &&
        /^(recents|recent chats|chats|chat history|最近|最近的对话|近期对话|聊天记录|对话)$/i.test(node.textContent.trim()));
    const title = labels.find(node => ![...node.children].some(child => labels.includes(child))) ||
      history.querySelector('h2,h3,[data-testid="history-title"]');
    if (!title || !visible(title)) return null;
    // The app-shell label is nested several levels inside the full title row.
    // The archive row wraps the flexible h2 and a separate native action group.
    const archiveRow = title.closest('[data-sidebar-archive-motion]');
    if (archiveRow && sidebar.contains(archiveRow) && !archiveRow.querySelector('a[href*="/c/"]')) return archiveRow;
    const sectionHeading = title.closest(SECTION_HEADING);
    if (sectionHeading && sidebar.contains(sectionHeading)) return sectionHeading;
    let heading = title.closest('button,[role="button"]')?.parentElement || title.parentElement;
    // Climb out of label wrappers, but never turn the history list into a toolbar.
    while (heading && heading !== sidebar && heading.parentElement !== sidebar &&
      !heading.querySelector('a[href*="/c/"]') &&
      heading.parentElement && !heading.parentElement.querySelector('a[href*="/c/"]') &&
      heading.parentElement.querySelectorAll('button').length > heading.querySelectorAll('button').length) {
      heading = heading.parentElement;
    }
    return heading && heading !== sidebar && heading !== history &&
      !heading.querySelector('a[href*="/c/"]') ? heading : null;
  }
  function getTarget() {
    // Current ChatGPT has a navigation rail beside the conversation sidebar.
    // Bind to its navigation, never the app-shell's page-wide parent.
    for (const sidebar of document.querySelectorAll('#app-shell-sidebar .sidebar-navigation nav')) {
      if (!visible(sidebar)) continue;
      const heading = getHeading(sidebar, sidebar);
      const history = heading?.closest('section');
      if (history && sidebar.contains(history)) return { history, sidebar, heading };
    }
    const candidates = [...document.querySelectorAll(HISTORY), ...document.querySelectorAll(SIDEBAR), ...document.querySelectorAll('aside')];
    for (const history of candidates) {
      if (!visible(history)) continue;
      const sidebar = history.closest(SIDEBAR) || history.closest('aside');
      if (!sidebar || sidebar === document.body) continue;
      const heading = getHeading(history, sidebar);
      if (heading) return { history, sidebar, heading };
    }
    return null;
  }
  function restoreRecord(record) {
    rowRecords.delete(record.row);
    record.restore.forEach(restore => restore()); record.marker.remove();
    record.row.classList.remove('gph-native-row', 'gph-shell-row', 'gph-selected', 'gph-active', 'gph-queued', 'gph-failed', 'gph-removed', 'gph-managing');
    record.anchor.classList.remove('gph-native-link');
    record.row.removeEventListener('click', record.click, true);
    record.row.removeEventListener('keydown', record.key, true);
    record.row.removeEventListener('pointerdown', record.pointer, true);
  }
  function detach() {
    for (const record of records.values()) restoreRecord(record);
    records.clear();
    if (!binding) return;
    binding.restore.forEach(restore => restore());
    binding.heading.classList.remove('gph-heading-row', 'gph-managing');
    binding.scroll.classList.remove('gph-history-active');
    binding.sidebar.classList.remove('gph-sidebar');
    header.remove(); footer.remove(); binding.fallback?.remove(); binding = null;
  }
  function decorate(anchor, id, index) {
    let row = anchor.closest('[data-sidebar-cycle-item], li, [data-testid^="history-item"], [data-history-item]');
    if (!row || !binding.history.contains(row) || row.querySelectorAll('a[href*="/c/"]').length > 1) row = anchor.parentElement?.querySelectorAll('a[href*="/c/"]').length === 1 ? anchor.parentElement : anchor;
    if (!row || row === binding.history) row = anchor;
    const marker = document.createElement('span'); marker.className = 'gph-marker'; marker.dataset.gphOwned = ''; marker.setAttribute('aria-hidden', 'true');
    marker.innerHTML = '<span class="gph-box"><span class="gph-fill"></span><svg viewBox="0 0 16 16"><path pathLength="1" d="M4 8.4l2.6 2.6L12 5.4"/></svg></span><span class="gph-spinner"></span><span class="gph-failure">!</span>';
    const restore = ['role', 'aria-checked', 'aria-disabled', 'aria-label', 'tabindex'].map(name => savedAttribute(anchor, name));
    const padding = getComputedStyle(anchor).paddingInlineStart || getComputedStyle(anchor).paddingLeft || '10px';
    const custom = ['--gph-indent','--gph-stagger'].map(name => [name, anchor.style.getPropertyValue(name)]);
    restore.push(() => custom.forEach(([name, value]) => value ? anchor.style.setProperty(name, value) : anchor.style.removeProperty(name)));
    anchor.style.setProperty('--gph-indent', padding); anchor.style.setProperty('--gph-stagger', `${Math.min(index, 7) * 18}ms`);
    const click = event => {
      if (!mode) return;
      event.preventDefault(); event.stopImmediatePropagation();
      if (phase === 'idle' || phase === 'confirm') onToggle(id);
    };
    const key = event => {
      if (!mode) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); onEscape(); }
      else if (event.key === 'Enter' || event.key === ' ') click(event);
    };
    const pointer = event => { if (mode && event.target.closest('button')) { event.preventDefault(); event.stopImmediatePropagation(); } };
    row.addEventListener('click', click, true); row.addEventListener('keydown', key, true); row.addEventListener('pointerdown', pointer, true);
    row.classList.add('gph-native-row'); anchor.classList.add('gph-native-link'); anchor.append(marker);
    if (row.matches('[data-sidebar-cycle-item]')) row.classList.add('gph-shell-row');
    const controls = [...row.querySelectorAll('button')].map(button => ({button, restore: savedAttribute(button, 'inert')}));
    restore.push(() => controls.forEach(control => control.restore()));
    const record = {id, row, anchor, marker, restore, controls, click, key, pointer, shell:row.matches('[data-sidebar-cycle-item]')};
    records.set(anchor, record); rowRecords.set(row, record);
    return record;
  }
  function paint(record) {
    const {row, anchor, id} = record;
    // React can rewrite className while preserving the row and its listeners.
    row.classList.add('gph-native-row');
    row.classList.toggle('gph-shell-row', record.shell);
    anchor.classList.add('gph-native-link');
    row.classList.toggle('gph-managing', mode);
    row.classList.toggle('gph-selected', mode && selected.has(id));
    for (const value of ['active','queued','failed','removed']) row.classList.toggle(`gph-${value}`, states.get(id) === value);
    if (mode) {
      anchor.setAttribute('role', 'checkbox'); anchor.setAttribute('aria-checked', String(selected.has(id)));
      anchor.setAttribute('aria-disabled', String(phase === 'running' || phase === 'done'));
      anchor.setAttribute('aria-label', `${titles.get(id) || '未命名对话'}${states.get(id) === 'failed' ? '，删除未确认，请核实' : ''}`);
    } else record.restore.slice(0,5).forEach(restore => restore());
    record.controls.forEach(control => mode ? control.button.setAttribute('inert','') : control.restore());
  }
  function scan() {
    const target = getTarget();
    if (!target) { if (binding) { detach(); onChange([]); } return; }
    const { history, sidebar, heading } = target;
    if (!binding || binding.history !== history || binding.heading !== heading || !header.isConnected || !footer.isConnected) {
      detach();
      const restore = [];
      for (const node of [sidebar, heading]) {
        if (getComputedStyle(node).position === 'static' || !getComputedStyle(node).position) {
          const position = node.style.position; node.style.position = 'relative'; restore.push(() => node.style.position = position);
        }
      }
      sidebar.classList.add('gph-sidebar'); heading.classList.add('gph-heading-row');
      // Reserve the rightmost slot so native hover controls cannot displace it.
      const firstAction = [...heading.children].find(child => !child.matches('h2,h3') && !child.querySelector('[data-app-action-sidebar-section-toggle]') &&
        (child.matches('button') || child.querySelector('button')) &&
        !/^(recents|recent chats|chats|chat history|最近|最近的对话|近期对话|聊天记录|对话)$/i.test(child.textContent.trim()));
      if (firstAction) {
        firstAction.classList.add('gph-heading-actions');
        restore.push(() => firstAction.classList.remove('gph-heading-actions'));
        // The current Recents toolbar uses a generated class on its collapsing wrapper.
        const reveal = heading.hasAttribute('data-sidebar-archive-motion')
          ? firstAction.querySelector(':scope > div:has(> div > button + button)')
          : firstAction.querySelector('[class~="w-0"][class~="opacity-0"]');
        if (reveal) {
          reveal.classList.add('gph-actions-reveal');
          restore.push(() => reveal.classList.remove('gph-actions-reveal'));
        }
      }
      heading.append(header); sidebar.append(footer);
      restore.push(() => { sidebar.style.removeProperty('--gph-surface'); sidebar.style.removeProperty('--gph-selected-surface'); });
      let scroll = history;
      for (let node = history; node && node !== sidebar; node = node.parentElement) {
        if (/(auto|scroll)/.test(getComputedStyle(node).overflowY)) { scroll = node; break; }
      }
      binding = { history, sidebar, heading, scroll, restore };
    }
    // Follow native theme changes without applying a theme to the page itself.
    let background = '', node = binding.heading;
    while (node && !background) {
      const color = getComputedStyle(node).backgroundColor;
      if (color && color !== 'rgba(0, 0, 0, 0)' && color !== 'transparent') background = color;
      node = node.parentElement;
    }
    const surface = background || 'var(--bg-elevated-secondary, #171717)';
    if (binding.sidebar.style.getPropertyValue('--gph-surface') !== surface) binding.sidebar.style.setProperty('--gph-surface',surface);
    const channels = background.match(/[\d.]+/g)?.slice(0,3).map(Number);
    const theme = channels?.length === 3 && channels.reduce((sum,n) => sum+n,0) > 510 ? 'light' : 'dark';
    for (const host of [header,footer]) if (host.dataset.gphTheme !== theme) host.dataset.gphTheme = theme;
    const selectedSurface = theme === 'light' ? 'rgba(0,0,0,.06)' : 'var(--sidebar-surface-tertiary,rgba(128,128,128,.15))';
    if (binding.sidebar.style.getPropertyValue('--gph-selected-surface') !== selectedSurface) binding.sidebar.style.setProperty('--gph-selected-surface',selectedSurface);
    for (const [anchor, record] of records) {
      if (!history.contains(anchor) || currentId(new URL(anchor.href, location.href).pathname) !== record.id) { restoreRecord(record); records.delete(anchor); }
    }
    const items = [], seen = new Set();
    for (const [index, anchor] of [...history.querySelectorAll('a[href*="/c/"]')].entries()) {
      const url = new URL(anchor.href, location.href), id = url.origin === location.origin ? currentId(url.pathname) : null;
      if (!id) continue;
      if (deleted.has(id)) { (records.get(anchor)?.row || anchor).remove(); continue; }
      let record = records.get(anchor);
      if (!record) {
        const name = anchor.querySelector('[data-testid="conversation-title"], .truncate')?.textContent || anchor.textContent;
        titles.set(id, name.trim() || '未命名对话'); record = decorate(anchor, id, index);
      }
      paint(record);
      if (!seen.has(id) && !anchor.closest('[hidden], [aria-hidden="true"]')) { items.push({id,title:titles.get(id)}); seen.add(id); }
    }
    binding.heading.classList.toggle('gph-managing', mode);
    binding.scroll.classList.toggle('gph-history-active', mode);
    const profile = sidebarProfile(binding.sidebar);
    footer.style.bottom = profile ? `${Math.max(14, binding.sidebar.getBoundingClientRect().bottom - profile.getBoundingClientRect().top + 10)}px` : '14px';
    onChange(items);
  }
  const sidebarProfile = sidebar => sidebar.querySelector('[data-testid="accounts-profile-button"], [data-testid="profile-button"]');
  const schedule = () => { clearTimeout(timer); timer = setTimeout(scan, 50); };
  const observer = new MutationObserver(mutations => {
    if (!document) return;
    // Repair lost decoration in this microtask, before the browser paints a
    // shifted checkbox. Ignore our own mutations once every class is correct.
    for (const mutation of mutations) {
      if (mutation.type !== 'attributes' || mutation.attributeName !== 'class') continue;
      const record = records.get(mutation.target) || rowRecords.get(mutation.target);
      if (!record) continue;
      const expected = [['gph-native-row',true], ['gph-shell-row',record.shell],
        ['gph-managing',mode], ['gph-selected',mode && selected.has(record.id)],
        ...['active','queued','failed','removed'].map(value => [`gph-${value}`,states.get(record.id) === value])];
      if (!record.anchor.classList.contains('gph-native-link') ||
        expected.some(([name,present]) => record.row.classList.contains(name) !== present)) paint(record);
    }
    const externalChange = mutations.some(mutation => {
      if (mutation.target.closest?.('[data-gph-owned]')) return false;
      if (mutation.type === 'attributes') {
        return ['hidden','aria-hidden','inert'].includes(mutation.attributeName) || mutation.attributeName === 'href' || mutation.target === document.documentElement || mutation.target === document.body || mutation.target === binding?.sidebar;
      }
      return [...mutation.addedNodes,...mutation.removedNodes].some(node => node.nodeType !== 1 || !node.matches('[data-gph-owned]'));
    });
    if (externalChange) schedule();
  });
  observer.observe(document.documentElement, { childList:true, subtree:true, attributes:true, attributeFilter:['href','class','style','data-theme','hidden','aria-hidden','inert'] });
  window.addEventListener('resize', schedule);
  scan();
  return {
    update(next) { ({ mode, phase, selected, states } = next); if (binding) { binding.heading.classList.toggle('gph-managing', mode); binding.scroll.classList.toggle('gph-history-active', mode); } for (const record of records.values()) paint(record); },
    remove(id) { deleted.add(id); for (const [anchor, record] of records) if (record.id === id) { record.row.remove(); records.delete(anchor); } },
    scan,
    title(id) { return titles.get(id) || id; },
    get connected() { return Boolean(binding); },
    destroy() { clearTimeout(timer); observer.disconnect(); window.removeEventListener('resize', schedule); detach(); }
  };
}
