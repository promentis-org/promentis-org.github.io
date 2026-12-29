(() => {
  'use strict';
  const {view} = document.currentScript.dataset;
  let revision;
  const endpoint = '/api/page-version?view=' + encodeURIComponent(view);
  const panel = document.createElement('div');
  panel.id = 'page-update';
  panel.innerHTML = '<span role="status" aria-live="polite"></span>' +
    '<button type="button" hidden title="An update is available for this page">' +
    '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M21 4v6h-6M3 20v-6h6M21 10a9.2 9.2 0 0 0-16.8-2M3 14a9.2 9.2 0 0 0 16.8 2"/></svg>Refresh</button>';
  const button = panel.querySelector('button');
  const status = panel.querySelector('[role=status]');
  document.body.append(panel);

  // Keep scroll state on this history entry only. Never persist form values,
  // identity details, invitation URLs or credentials.
  const position = history.state?.pageReadingPosition;
  if (position?.view === view && Date.now() - position.at < 60000) {
    const state = {...history.state};
    delete state.pageReadingPosition;
    history.replaceState(state, '');
    addEventListener('load', () => requestAnimationFrame(() => {
      scrollTo({top:position.top, left:position.left, behavior:'instant'});
    }), {once:true});
  }

  let probing = false;
  let pageChanged = false;
  const announce = message => {
    status.classList.toggle('announcement', message === 'Page update available');
    status.textContent = message;
  };
  function display() {
    const available = pageChanged;
    if (available === button.hidden) {
      button.hidden = !available;
      announce(available ? 'Page update available' : '');
    }
  }

  async function check() {
    if (document.hidden || probing) return;
    probing = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5500);
    try {
      const init = {cache:'no-store', credentials:'same-origin', mode:'same-origin', redirect:'error', referrerPolicy:'no-referrer', signal:controller.signal};
      const response = await fetch(endpoint, init);
      if (!response.ok) return;
      const data = await response.json();
      if (!/^[0-9a-f]{24}$/.test(data.page)) return;
      revision ??= data.page;
      pageChanged = data.page !== revision;
      display();
    } catch { /* Offline, sign-in and temporary failures leave the tab alone. */ }
    finally {
      clearTimeout(timeout);
      probing = false;
    }
  }
  function hasDraft() {
    return Array.from(document.querySelectorAll('form input:not([type=hidden]), form textarea, form select')).some(field => {
      if (field.disabled || field.readOnly) return false;
      if (field.type === 'checkbox' || field.type === 'radio') return field.checked !== field.defaultChecked;
      if (field.tagName === 'SELECT') return field.selectedIndex !== Math.max(0, [...field.options].findIndex(item => item.defaultSelected));
      return field.value !== field.defaultValue;
    });
  }

  button.addEventListener('click', async () => {
    if (document.querySelector('form button[type=submit]:disabled')) {
      announce('Please wait for the current action to finish.');
      return;
    }
    if (hasDraft() && !confirm('Refreshing will discard your form entries. Refresh anyway?')) return;
    try {
      history.replaceState({...history.state, pageReadingPosition:{view, top:scrollY, left:scrollX, at:Date.now()}}, '');
    } catch { /* The browser can restore its default scroll position. */ }
    location.reload();
  });
  document.addEventListener('visibilitychange', check);
  addEventListener('pageshow', event => { if (event.persisted) void check(); });
  setInterval(check, 6000);
  void check();
})();
