// DELC Apps Hub — shared sign-in, NEW version (Supabase Auth). 2026-11-22.
//
// Being tested side by side with shared-auth.js; only pages under /DELCAppsHub/test/ load this file for now.
// Passwords are checked by Supabase Auth on the server and never stored in a table anyone can read.
// It offers the same DelcAuth functions as shared-auth.js, so apps don't need changes. While both versions
// are in use, it also writes the same "delc_hub_session" record the apps already look for, so single
// sign-on into the apps keeps working.
//
// First sign-in on the new system ("moving over"): the person enters their current delcAPPs password,
// then picks a new one. The delc-auth server function checks the old password and creates their account.
(function (global) {
  var SESSION_KEY = 'delc_hub_session';
  var SUPABASE_URL = 'https://ksdxhqyusaylfpyeecbv.supabase.co';
  var SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtzZHhocXl1c2F5bGZweWVlY2J2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg1NTE1NDgsImV4cCI6MjEwNDEyNzU0OH0.6HI0XWmlIfzyVy0iRH2GkAVNqYIZQwMeNhr4drTOUNo';
  var FN_URL = SUPABASE_URL + '/functions/v1/delc-auth';
  var SB_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

  var DEFAULT_APPS = [
    { key: 'fb', name: 'delcEVENTS', icon: '🍽️', sort_order: 10, active: true,
      url: 'https://delcdata.github.io/FBEventPotal/',
      description: 'Plan and track food & beverage events, purchases, offerings, and volunteers.' },
    { key: 'mug', name: 'delcMUG', icon: '☕', sort_order: 20, active: true,
      url: 'https://delcdata.github.io/motivational-mug/',
      description: 'Motivational Mug coffee shop — orders, drink labels, menu and close-outs.' },
    { key: 'pantry', name: 'delcPANTRY', icon: '🥫', sort_order: 30, active: true,
      url: 'https://delcdata.github.io/HSPMugPantry/',
      description: 'Manage food pantry inventory, receiving, dispensing, and stock counts.' },
    { key: 'pet', name: 'delcPETPANTRY', icon: '🐾', sort_order: 40, active: true,
      url: 'https://delcdata.github.io/DELCPETPANTRY/',
      description: 'Manage pet food & supply inventory, donations, and client distributions.' }
  ];
  var APP_LABELS = {};
  DEFAULT_APPS.forEach(function (a) { APP_LABELS[a.key] = a.name; });

  // The real Supabase client is loaded on first use.
  var clientP = null;
  function client() {
    if (!clientP) clientP = import(SB_JS).then(function (m) {
      return m.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
    });
    return clientP;
  }

  function restHeaders() {
    return { 'apikey': SUPABASE_KEY, 'Authorization': 'Bearer ' + SUPABASE_KEY, 'Content-Type': 'application/json' };
  }

  // Kept so the Admin Portal keeps working while access is still managed in hub_users.
  async function sha256Hex(text) {
    var buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.prototype.map.call(new Uint8Array(buf), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }
  function genSalt() {
    var arr = new Uint8Array(16); crypto.getRandomValues(arr);
    return Array.prototype.map.call(arr, function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }
  function hashPassword(password, salt) { return sha256Hex(salt + ':' + password); }

  // Quick, synchronous copy of who is signed in (the apps read this on load).
  // Only sessions made by the new sign-in count here.
  function getSession() {
    try {
      var s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      return s && s.username && s.authMode === 'supabase' ? s : null;
    } catch (e) { return null; }
  }
  function setSession(session) { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); }
  function clearSession() {
    localStorage.removeItem(SESSION_KEY);
    client().then(function (c) { return c.auth.signOut(); }).catch(function () {});
  }

  function hasAppAccess(session, appKey) {
    if (!session) return false;
    if (session.isAdmin) return true;
    return Array.isArray(session.allowedApps) && session.allowedApps.indexOf(appKey) !== -1;
  }

  function sessionFrom(acct) {
    return {
      authMode: 'supabase',
      username: acct.username,
      displayName: acct.display_name || acct.username,
      email: acct.email,
      isAdmin: !!(acct.is_admin || acct.is_super),
      isSuper: !!acct.is_super,
      allowedApps: Array.isArray(acct.allowed_apps) ? acct.allowed_apps : [],
      loggedInAt: new Date().toISOString()
    };
  }

  async function lookup(login) {
    var res = await fetch(SUPABASE_URL + '/rest/v1/rpc/delc_login_lookup', {
      method: 'POST', headers: restHeaders(), body: JSON.stringify({ p_login: login })
    });
    if (!res.ok) throw new Error('lookup ' + res.status);
    return res.json();
  }

  async function loadAccount(c) {
    var u = await c.auth.getUser();
    if (!u.data || !u.data.user) return null;
    var r = await c.from('delc_accounts').select('*').eq('auth_id', u.data.user.id).maybeSingle();
    return r.data || null;
  }

  // Returns {ok:true, session} | {ok:false, error} | {ok:false, needsMove:true} (first time on the new sign-in).
  async function login(loginName, password) {
    loginName = (loginName || '').trim().toLowerCase();
    if (!loginName) return { ok: false, error: 'Please enter your username or email.' };
    if (!password) return { ok: false, error: 'Please enter your password.' };
    var info;
    try { info = await lookup(loginName); } catch (e) { return { ok: false, error: 'Could not reach the sign-in service. Try again.' }; }
    if (!info || !info.found) return { ok: false, error: 'Incorrect username or password.' };
    if (!info.linked) return { ok: false, needsMove: true };
    var c;
    try { c = await client(); } catch (e) { return { ok: false, error: 'Could not load the sign-in service. Check your connection.' }; }
    var r = await c.auth.signInWithPassword({ email: info.email, password: password });
    if (r.error) return { ok: false, error: /invalid/i.test(r.error.message) ? 'Incorrect username or password.' : r.error.message };
    var acct = await loadAccount(c);
    if (!acct) { await c.auth.signOut(); return { ok: false, error: 'This account isn’t set up for the DELC apps. Ask an admin.' }; }
    var s = sessionFrom(acct); setSession(s);
    return { ok: true, session: s };
  }

  // First time on the new sign-in: check the current password, set a new one, then sign in with it.
  async function moveAccount(loginName, oldPassword, newPassword) {
    var res, body;
    try {
      res = await fetch(FN_URL, { method: 'POST', headers: restHeaders(),
        body: JSON.stringify({ action: 'claim', login: loginName, old_password: oldPassword, new_password: newPassword }) });
      body = await res.json();
    } catch (e) { return { ok: false, error: 'Could not reach the sign-in service. Try again.' }; }
    if (!res.ok) return { ok: false, error: body.error || 'Could not move the account.' };
    return login(loginName, newPassword);
  }

  // Signed-in user's token, for calls that need to prove who is asking.
  async function accessToken() {
    try { var c = await client(); var r = await c.auth.getSession(); return r.data.session ? r.data.session.access_token : null; }
    catch (e) { return null; }
  }

  // Admin tools (the server re-checks that the caller is an admin).
  async function adminCall(payload) {
    var tok = await accessToken();
    if (!tok) return { ok: false, error: 'Sign in again first.' };
    try {
      var res = await fetch(FN_URL, { method: 'POST',
        headers: { 'apikey': SUPABASE_KEY, 'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload) });
      var body = await res.json();
      return res.ok ? Object.assign({ ok: true }, body) : { ok: false, error: body.error || ('Error ' + res.status) };
    } catch (e) { return { ok: false, error: 'Could not reach the sign-in service.' }; }
  }
  function adminSetPassword(username, password) { return adminCall({ action: 'set_password', username: username, password: password }); }

  async function fetchApps(includeInactive) {
    try {
      var res = await fetch(SUPABASE_URL + '/rest/v1/hub_apps?select=*&order=sort_order.asc,name.asc' + (includeInactive ? '' : '&active=eq.true'), { headers: restHeaders() });
      if (!res.ok) throw new Error('Apps lookup failed (' + res.status + ')');
      var rows = await res.json();
      rows.forEach(function (a) { APP_LABELS[a.key] = a.name; });
      return { ok: true, apps: rows };
    } catch (e) { return { ok: false, apps: DEFAULT_APPS.slice(), error: e.message }; }
  }

  // Re-read the account so new app access takes effect; signs out if the real session is gone.
  async function refreshSession() {
    var s = getSession();
    if (!s) return null;
    var c;
    try { c = await client(); } catch (e) { return s; }   // offline: keep the cached copy
    try {
      var r = await c.auth.getSession();
      if (!r.data.session) { localStorage.removeItem(SESSION_KEY); return null; }
      var acct = await loadAccount(c);
      if (!acct) { clearSession(); return null; }
      var fresh = sessionFrom(acct); fresh.loggedInAt = s.loggedInAt; setSession(fresh);
      return fresh;
    } catch (e) { return s; }
  }

  // Old-style lookups, kept for pages that still call them during the transition.
  async function fetchUserByUsername(username) {
    var res = await fetch(SUPABASE_URL + '/rest/v1/hub_users?username=eq.' + encodeURIComponent(String(username).toLowerCase()) + '&select=*', { headers: restHeaders() });
    if (!res.ok) throw new Error('Lookup failed (' + res.status + ')');
    var rows = await res.json(); return rows && rows.length ? rows[0] : null;
  }
  async function fetchUserByEmail(email) {
    var res = await fetch(SUPABASE_URL + '/rest/v1/hub_users?email=ilike.' + encodeURIComponent(String(email || '').trim().replace(/[%_*]/g, '')) + '&select=*', { headers: restHeaders() });
    if (!res.ok) throw new Error('Lookup failed (' + res.status + ')');
    var rows = await res.json(); return rows && rows.length ? rows[0] : null;
  }

  // "Who changed it" (2026-11-14): every write to the database from any delcAPP carries the signed-in
  // hub username inside the x-client-info header (already allowed by the database's CORS rules).
  // A database trigger copies it into the row's updated_by column. Reads are untouched.
  (function stampWrites() {
    if (global.__delcStamp || typeof global.fetch !== 'function') return;
    global.__delcStamp = true;
    var orig = global.fetch; global.__delcOrigFetch = orig;
    global.fetch = function (input, init) {
      try {
        var url = typeof input === 'string' ? input : (input && input.url) || '';
        var method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
        if (method !== 'GET' && method !== 'HEAD' && url.indexOf(SUPABASE_URL + '/rest/v1/') === 0) {
          var s = getSession(), u = s && String(s.username || '').replace(/[^A-Za-z0-9._-]/g, '');
          if (u) {
            init = Object.assign({}, init || {});
            var h = new Headers(init.headers || (input && input.headers) || {});
            var ci = h.get('x-client-info') || 'delc-apps';
            if (ci.indexOf('delc-user=') < 0) h.set('x-client-info', ci + ' delc-user=' + u);
            init.headers = h;
          }
        }
      } catch (e) { /* never block a save over this */ }
      return orig.call(this, input, init);
    };
  })();

  // "Last changed by …" (2026-11-14): an app puts <span class="delc-changed" data-t="<table>" data-id="<row id>"></span>
  // where it wants the line; this fills it from the row's updated_by / updated_at (recorded by the database on every save).
  (function lastChanged() {
    if (global.__delcChanged || typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    global.__delcChanged = true;
    var names = null, namesAt = 0, cache = {};
    function hdr() { return {apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY}; }
    function loadNames() {
      if (names && Date.now() - namesAt < 600000) return Promise.resolve(names);
      if (loadNames.p) return loadNames.p;
      return loadNames.p = orig(SUPABASE_URL + '/rest/v1/hub_users?select=username,display_name', {headers: hdr()}).then(function (r) { return r.ok ? r.json() : []; })
        .then(function (L) { names = {}; (L || []).forEach(function (u) { names[String(u.username).toLowerCase()] = u.display_name || u.username; }); namesAt = Date.now(); return names; })
        .catch(function () { names = names || {}; return names; }).then(function (N) { loadNames.p = null; return N; });
    }
    var orig = function (u, o) { return (global.__delcOrigFetch || global.fetch)(u, o); };
    function when(ts) { var d = new Date(ts); if (isNaN(d)) return ''; var now = new Date(), same = d.toDateString() === now.toDateString();
      var t = d.toLocaleTimeString('en-US', {hour: 'numeric', minute: '2-digit'});
      return same ? 'today at ' + t : d.toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric'}) + ' at ' + t; }
    function who(by, N) { if (!by) return ''; var k = String(by).toLowerCase(); if (N[k]) return N[k];
      if (/^delc|apps admin|public form|daily/i.test(by)) return 'through ' + by;   // sync between apps, the admin page, public forms
      return by; }
    function fill(el) {
      var t = el.getAttribute('data-t'), id = el.getAttribute('data-id'); if (!t || !id || !/^[a-z_]+$/.test(t)) return;
      el.setAttribute('data-done', '1');
      var key = t + '|' + id, c;
      // data-also="table:column" also looks at related rows (e.g. a meeting's agenda items) and shows the newest change
      var also = (el.getAttribute('data-also') || '').split(',').map(function (x) { return x.trim().split(':'); }).filter(function (a) { return a.length === 2 && /^[a-z_]+$/.test(a[0]) && /^[a-z_]+$/.test(a[1]); });
      key += '|' + (el.getAttribute('data-also') || ''); c = cache[key];
      var get = function (url) { return orig(url, {headers: hdr()}).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }); };
      var p = c && Date.now() - c.at < 5000 ? Promise.resolve(c.row) : Promise.all([get(SUPABASE_URL + '/rest/v1/' + t + '?select=updated_by,updated_at&id=eq.' + encodeURIComponent(id))].concat(also.map(function (a) {
          return get(SUPABASE_URL + '/rest/v1/' + a[0] + '?select=updated_by,updated_at&' + a[1] + '=eq.' + encodeURIComponent(id) + '&order=updated_at.desc.nullslast&limit=1'); })))
        .then(function (R) { var row = null; R.forEach(function (L) { var x = L && L[0]; if (x && x.updated_at && (!row || new Date(x.updated_at) > new Date(row.updated_at))) row = x; }); cache[key] = {at: Date.now(), row: row}; return row; });
      Promise.all([p, loadNames()]).then(function (a) {
        var row = a[0], N = a[1]; if (!row || !row.updated_at) { el.textContent = ''; return; }
        var w = who(row.updated_by, N);
        el.textContent = 'Last changed ' + (w ? (/^through /.test(w) ? w + ' ' : 'by ' + w + ' ') : '') + when(row.updated_at);
        el.title = row.updated_by ? 'Saved by ' + row.updated_by : '';
      }).catch(function () {});
    }
    function scan(root) { var L = (root || document).querySelectorAll ? (root || document).querySelectorAll('.delc-changed[data-t][data-id]:not([data-done])') : []; for (var i = 0; i < L.length; i++) fill(L[i]); }
    function start() {
      var st = document.createElement('style'); st.textContent = '.delc-changed{display:block;font-size:12px;color:#5d6a82;margin-top:4px}.delc-changed:empty{display:none}@media print{.delc-changed{display:none}}'; document.head.appendChild(st);
      scan(document); new MutationObserver(function () { scan(document); }).observe(document.body, {childList: true, subtree: true});
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  })();

  global.DelcAuth = {
    VERSION: 'next',
    SESSION_KEY: SESSION_KEY,
    SUPABASE_URL: SUPABASE_URL,
    SUPABASE_KEY: SUPABASE_KEY,
    APP_LABELS: APP_LABELS,
    DEFAULT_APPS: DEFAULT_APPS,
    fetchApps: fetchApps,
    refreshSession: refreshSession,
    restHeaders: restHeaders,
    sha256Hex: sha256Hex,
    genSalt: genSalt,
    hashPassword: hashPassword,
    getSession: getSession,
    setSession: setSession,
    clearSession: clearSession,
    hasAppAccess: hasAppAccess,
    fetchUserByUsername: fetchUserByUsername,
    fetchUserByEmail: fetchUserByEmail,
    login: login,
    moveAccount: moveAccount,
    accessToken: accessToken,
    adminSetPassword: adminSetPassword,
    client: client
  };
})(window);
