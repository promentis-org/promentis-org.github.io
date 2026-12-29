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
  let applying = false;
  let pageChanged = false;
  let baseline;
  let current;
  let options = {};
  const announce = message => { status.textContent = message; };
  function display() {
    const available = pageChanged || current !== baseline;
    if (available === button.hidden) {
      button.hidden = !available;
      announce(available ? 'Page update available' : '');
    }
  }

  async function check() {
    if (document.hidden || probing || applying) return;
    probing = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5500);
    const session = options;
    try {
      const headers = {};
      const invite = view === '/professional-feedback' && new URLSearchParams(location.search).get('invite');
      if (invite && /^[A-Za-z0-9_-]{43}$/.test(invite)) headers['X-Invitation'] = invite;
      const init = {cache:'no-store', credentials:'same-origin', mode:'same-origin', redirect:'error', referrerPolicy:'no-referrer', signal:controller.signal, headers};
      const response = await (session.probe || fetch)(endpoint, init);
      if (!response.ok) return;
      const data = await response.json();
      if (session !== options || applying || !/^[0-9a-f]{24}$/.test(data.page)) return;
      revision ??= data.page;
      pageChanged = data.page !== revision;
      if (/^[0-9a-f]{64}$/.test(data.records)) {
        current = data.records;
        baseline ??= current;
      }
      display();
    } catch { /* Offline, sign-in and temporary failures leave the tab alone. */ }
    finally {
      clearTimeout(timeout);
      probing = false;
      if (session !== options) void check();
    }
  }
  window.pageRefresh = {
    connect(next = {}) {
      options = next;
      baseline = current = undefined;
      display();
      void check();
    }
  };

  function hasDraft() {
    if (document.querySelector('#invitation-result:not([hidden])')) return true;
    return Array.from(document.querySelectorAll('form input:not([type=hidden]), form textarea, form select')).some(field => {
      if (field.disabled || field.readOnly) return false;
      if (field.type === 'checkbox' || field.type === 'radio') return field.checked !== field.defaultChecked;
      if (field.tagName === 'SELECT') return field.selectedIndex !== Math.max(0, [...field.options].findIndex(item => item.defaultSelected));
      return field.value !== field.defaultValue;
    });
  }

  button.addEventListener('click', async () => {
    if (applying) return;
    if (options.busy?.() || document.querySelector('form button[type=submit]:disabled')) {
      announce('Please wait for the current action to finish.');
      return;
    }
    if (!pageChanged && options.read) {
      const seen = current;
      const session = options;
      applying = true;
      button.setAttribute('aria-busy','true');
      try {
        if (await session.read() === false) throw Error();
        if (session === options) baseline = seen;
        display();
      } catch { announce('Update unavailable. Try again.'); }
      finally { applying = false; button.removeAttribute('aria-busy'); }
      return;
    }
    if (hasDraft() && !confirm('Refreshing will discard your form entries or invitation link. Refresh anyway?')) return;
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
