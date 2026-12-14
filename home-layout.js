/* DELC Apps Hub — editable Home page (2026-12-13)
   Loaded by the live Hub (index.html) and the TEST Hub (test/index.html). Both read the same layout:
   table public.hub_layout, row id "main", column data = {v:1, sections:[…]}.
   Section types:
     apps  {id,type,title,apps:[hub_apps keys | 'admin'],cols:'2'|'3'|'4'|'fit',size:'regular'|'compact',folded,who,hidden}
     note  {id,type,title,text,color:'green'|'navy'|'red',until:'YYYY-MM-DD',who,hidden}
     links {id,type,title,links:[{name,url}],who,hidden}
   who: 'all' (default) | 'admins' | 'app:<key>' (people who can open that app).
   Apps that aren't placed in any section show under "More apps". Only admins can edit (Edit Home button).
   The page's own draw()/showHub() hand over to this file when it has loaded. */
(function () {
  var REST = 'https://ksdxhqyusaylfpyeecbv.supabase.co/rest/v1/';
  var KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtzZHhocXl1c2F5bGZweWVlY2J2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg1NTE1NDgsImV4cCI6MjEwNDEyNzU0OH0.6HI0XWmlIfzyVy0iRH2GkAVNqYIZQwMeNhr4drTOUNo';
  var HDR = {apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json'};
  /* every app's Home button comes back to the Hub you opened it from (live or TEST) */
  try { localStorage.setItem('delc_hub_home', location.origin + location.pathname.replace(/[^\/]*$/, '')); } catch (_) {}

  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]; }); };
  var uid = function () { return 's' + Math.random().toString(36).slice(2, 9); };
  var clone = function (o) { return JSON.parse(JSON.stringify(o)); };
  var today = function () { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  var safeUrl = function (u) { u = String(u || '').trim(); return /^(https?:\/\/|mailto:)/i.test(u) ? u : ''; };
  var el = function (id) { return document.getElementById(id); };

  function defaults() {
    return {v: 1, sections: [
      {id: 's-council', type: 'apps', title: 'Council & ministry', apps: ['board', 'education', 'people', 'facilities'], cols: 'fit'},
      {id: 's-service', type: 'apps', title: 'Service & hospitality', apps: ['fb', 'delcdining', 'pantry', 'pet', 'mug'], cols: 'fit'},
      {id: 's-office', type: 'apps', title: 'Office & giving', apps: ['delc_attendance_and_offe', 'attendance'], cols: 'fit'},
      {id: 's-admin', type: 'apps', title: 'Admin', apps: ['admin'], cols: 'fit', who: 'admins'}
    ]};
  }
  function tidy(L) {
    L = L && Array.isArray(L.sections) ? L : defaults();
    L.sections.forEach(function (s) { if (!s.id) s.id = uid(); if (s.type === 'apps' && !Array.isArray(s.apps)) s.apps = []; if (s.type === 'links' && !Array.isArray(s.links)) s.links = []; });
    return L;
  }

  var D = {loaded: false, layout: defaults(), stamp: null, by: '', editing: false, work: null, preview: null, users: null, drag: null, saving: false};

  /* ---------- styles ---------- */
  var st = document.createElement('style');
  st.textContent = [
    '.hl-c2{grid-template-columns:repeat(2,minmax(0,1fr))!important}.hl-c3{grid-template-columns:repeat(3,minmax(0,1fr))!important}.hl-c4{grid-template-columns:repeat(4,minmax(0,1fr))!important}',
    '.hl-compact .tile .bd{display:none}.hl-compact .tile .top{min-height:54px;padding:11px 14px}.hl-compact .tile .nm{font-size:16px}',
    'details.sec>summary{list-style:none;cursor:pointer}details.sec>summary::-webkit-details-marker{display:none}details.sec>summary h2::before{content:"▸";transition:transform .15s}details.sec[open]>summary h2::before{transform:rotate(90deg)}',
    '.hl-note{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px 18px;display:flex;gap:14px}.hl-note .bar{width:6px;border-radius:3px;flex:none;background:#84c225}.hl-note.navy .bar{background:#1B3254}.hl-note.red .bar{background:#b4232c}',
    '.hl-note .txt{white-space:pre-wrap;font-size:15px;line-height:1.5;min-width:0;overflow-wrap:anywhere}',
    '.hl-links{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:8px;display:flex;flex-wrap:wrap;gap:8px}.hl-links a{padding:10px 14px;border-radius:10px;background:var(--soft);font-weight:700;text-decoration:none;min-height:44px;box-sizing:border-box;display:inline-flex;align-items:center}.hl-links a:hover{background:#e3e9f3}',
    '@media (max-width:760px){.hl-c3,.hl-c4{grid-template-columns:repeat(2,minmax(0,1fr))!important}}@media (max-width:560px){.hl-c2,.hl-c3,.hl-c4{grid-template-columns:1fr!important}.hl-compact{grid-template-columns:repeat(2,minmax(0,1fr))!important}}',
    'body.hl-editing .hero .search,body.hl-editing #links,body.hl-editing .footnote{display:none}',
    '.hl-bar{position:sticky;top:0;z-index:5;background:#e3f3f6;border:1px solid #b9dde6;color:#0b5d70;border-radius:14px;padding:10px 14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:16px;font-size:14px}',
    '.hl-card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px 16px;display:flex;flex-direction:column;gap:12px;margin-bottom:14px}.hl-card.hid{opacity:.6}.hl-card.over{outline:3px dashed #2F80ED;outline-offset:2px}',
    '.hl-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.hl-lab{font-size:12px;font-weight:700;color:var(--muted)}',
    '.hl-b{font:700 13px var(--body);border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:8px;padding:6px 10px;min-height:34px;cursor:pointer}.hl-b.on{background:var(--navy);color:#fff;border-color:var(--navy)}.hl-b.pri{background:var(--navy);color:#fff;border-color:var(--navy)}.hl-b.bad{color:var(--bad)}.hl-b.ic{width:34px;padding:0}.hl-b:disabled{opacity:.45;cursor:default}',
    '.hl-in{font:600 15px var(--body);border:1.5px solid var(--line);border-radius:8px;padding:7px 10px;color:var(--ink);background:var(--card);min-width:0}.hl-in.sm{font-size:13px;padding:6px 8px}',
    '.hl-chip{font-size:11.5px;font-weight:800;border-radius:999px;padding:3px 9px;background:#e7edf6;color:#1B3254;text-transform:uppercase;letter-spacing:.04em}',
    '.hl-grip{color:#7d8aa3;font-size:18px;letter-spacing:-2px;cursor:grab;user-select:none;padding:0 4px}',
    '.hl-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px}',
    '.hl-mt{background:#1B3254;color:#fff;border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:8px;cursor:grab}.hl-mt.over{outline:3px dashed #2F80ED}.hl-mt .n{font:800 15px var(--display)}.hl-mt .n b{color:#84c225}.hl-mt.adm{background:var(--soft);color:var(--ink);border:1px dashed var(--navy)}',
    '.hl-mt .mv{display:flex;gap:4px;flex-wrap:wrap}.hl-mt button,.hl-mt select{font:700 12px var(--body);background:rgba(255,255,255,.16);color:#fff;border:0;border-radius:6px;padding:4px 8px;min-height:28px}.hl-mt{min-width:0}.hl-mt select{max-width:100%;min-width:0}.hl-mt select option{color:#18233a}.hl-mt.adm button,.hl-mt.adm select{background:#e3e9f3;color:var(--ink)}',
    '.hl-add{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.hl-add button{text-align:left;font:inherit;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px 14px;cursor:pointer;color:var(--ink)}.hl-add button:hover{border-color:var(--navy)}',
    '.hl-lk{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr) auto;gap:8px;align-items:center}',
    '@media (max-width:640px){.hl-add{grid-template-columns:1fr}.hl-lk{grid-template-columns:1fr}}'
  ].join('\n');
  document.head.appendChild(st);

  /* ---------- data ---------- */
  async function load() {
    try {
      var r = await fetch(REST + 'hub_layout?select=data,updated_at,updated_by&id=eq.main', {headers: HDR});
      var rows = r.ok ? await r.json() : [];
      if (rows[0] && rows[0].data && rows[0].data.sections) { D.layout = tidy(rows[0].data); D.stamp = rows[0].updated_at; D.by = rows[0].updated_by || ''; }
      else { D.layout = defaults(); D.stamp = null; }
    } catch (_) { D.layout = defaults(); }
    D.loaded = true;
  }
  async function save() {
    if (D.saving) return; D.saving = true; paint();
    try {
      var cur = await fetch(REST + 'hub_layout?select=updated_at,updated_by&id=eq.main', {headers: HDR}).then(function (r) { return r.ok ? r.json() : []; });
      var now = cur[0] ? cur[0].updated_at : null;
      if (now && D.stamp && now !== D.stamp && !confirm((cur[0].updated_by || 'Someone') + ' changed the Home page while you were editing. Save yours over theirs?')) { D.saving = false; paint(); return; }
      var me = (SESSION && (SESSION.username || SESSION.displayName)) || 'admin';
      var body = {id: 'main', data: D.work, updated_at: new Date().toISOString(), updated_by: me};
      var r = await fetch(REST + 'hub_layout?on_conflict=id', {method: 'POST', headers: Object.assign({}, HDR, {Prefer: 'resolution=merge-duplicates,return=minimal'}), body: JSON.stringify(body)});
      if (!r.ok) throw new Error('Save failed (' + r.status + ')');
      D.layout = tidy(clone(D.work)); D.stamp = body.updated_at; D.by = me; D.editing = false; D.work = null; D.preview = null;
      document.body.classList.remove('hl-editing'); D.saving = false; redraw(); toast('Home page saved — everyone sees it now.');
    } catch (e) { D.saving = false; paint(); alert('The Home page couldn’t be saved: ' + (e.message || e) + '. Your changes are still here — try again.'); }
  }
  async function loadUsers() {
    if (D.users) return;
    try { var r = await fetch(REST + 'hub_users?select=username,display_name,allowed_apps,is_admin&order=display_name.asc', {headers: HDR}); D.users = r.ok ? await r.json() : []; } catch (_) { D.users = []; }
  }

  /* ---------- who sees what ---------- */
  function viewer() {
    if (D.preview) return {admin: !!D.preview.is_admin, keys: D.preview.is_admin ? null : (D.preview.allowed_apps || [])};
    return {admin: !!(SESSION && SESSION.isAdmin), keys: null};
  }
  function appsFor(v) {
    if (!D.preview) return APPS;
    return APPS.filter(function (a) { return v.admin || v.keys.indexOf(a.key) !== -1; });
  }
  function allowed(s, v, apps) {
    var w = s.who || 'all'; if (w === 'all') return true; if (w === 'admins') return v.admin;
    if (w.indexOf('app:') === 0) return v.admin || apps.some(function (a) { return a.key === w.slice(4); });
    return true;
  }

  /* ---------- the Home page ---------- */
  var ADMIN_TILE = '<a class="tile admin" data-app="admin" href="' + (/\/test\/[^\/]*$/.test(location.pathname) ? '../' : './') + 'admin.html"><div class="top"><span class="ic" aria-hidden="true">🛠️</span><span class="nm">Admin Portal</span></div><div class="bd"><div class="ds">Add people, choose which apps each person can open, and manage the apps on this hub.</div><div class="go">Open →</div></div></a>';
  function grid(s, T) {
    var c = s.cols === '2' || s.cols === '3' || s.cols === '4' ? ' hl-c' + s.cols : '';
    return '<div class="grid' + c + (s.size === 'compact' ? ' hl-compact' : '') + '">' + T.map(function (a) { return a === 'admin' ? ADMIN_TILE : tile(a); }).join('') + '</div>';
  }
  function wrap(s, inner) {
    var h = '<h2>' + esc(s.title || '') + '</h2>';
    if (s.folded) return '<details class="sec"><summary>' + h + '</summary>' + inner + '</details>';
    return '<section class="sec">' + (s.title ? h : '') + inner + '</section>';
  }
  function homeHtml(q) {
    var L = D.editing ? D.work : D.layout; var v = viewer(); var apps = appsFor(v);
    var byKey = {}; apps.forEach(function (a) { byKey[a.key] = a; });
    var qq = String(q || '').trim().toLowerCase();
    var match = function (a) { return !qq || (a.name + ' ' + (a.description || '')).toLowerCase().indexOf(qq) !== -1; };
    var adminMatch = v.admin && (!qq || 'admin portal users'.indexOf(qq) !== -1 || qq.indexOf('admin') !== -1);
    var used = {}, out = '';
    L.sections.forEach(function (s) { if (s.type === 'apps') (s.apps || []).forEach(function (k) { used[k] = 1; }); });
    L.sections.forEach(function (s) {
      if (s.hidden || !allowed(s, v, apps)) return;
      if (s.type === 'apps') {
        var T = (s.apps || []).map(function (k) { return k === 'admin' ? (adminMatch ? 'admin' : null) : (byKey[k] && match(byKey[k]) ? byKey[k] : null); }).filter(Boolean);
        if (T.length) out += wrap(s, grid(s, T));
      } else if (qq) {
        return;
      } else if (s.type === 'note') {
        if (s.until && s.until < today()) return; if (!String(s.text || '').trim()) return;
        out += wrap(s, '<div class="hl-note ' + esc(s.color || 'green') + '"><div class="bar"></div><div class="txt">' + esc(s.text) + '</div></div>');
      } else if (s.type === 'links') {
        var K = (s.links || []).filter(function (x) { return x.name && safeUrl(x.url); });
        if (K.length) out += wrap(s, '<div class="hl-links">' + K.map(function (x) { return '<a href="' + esc(safeUrl(x.url)) + '" target="_blank" rel="noopener">' + esc(x.name) + ' ↗</a>'; }).join('') + '</div>');
      }
    });
    var rest = apps.filter(function (a) { return !used[a.key] && match(a); });
    if (rest.length) out += wrap({title: 'More apps'}, grid({cols: 'fit'}, rest));
    if (adminMatch && !used.admin) out += wrap({title: 'Admin'}, grid({cols: 'fit'}, ['admin']));
    return out || (qq ? '<div class="empty-note">No app matches “' + esc(qq) + '”.</div>' : '');
  }

  /* ---------- the editor ---------- */
  var nm = function (k) { if (k === 'admin') return 'Admin Portal'; var a = APPS.find(function (x) { return x.key === k; }); return a ? a.name : k; };
  var nmHtml = function (k) { return k === 'admin' ? 'Admin Portal' : nameHtml(nm(k)); };
  var TYPE = {apps: 'Apps', note: 'Note', links: 'Links'};
  function whoSel(s, i) {
    var w = s.who || 'all';
    var o = [['all', 'Everyone'], ['admins', 'Admins only']].concat(APPS.map(function (a) { return ['app:' + a.key, 'People who can open ' + a.name]; }));
    return '<label class="hl-row"><span class="hl-lab">Who sees it</span><select class="hl-in sm" data-f="who" data-i="' + i + '">' + o.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (x[0] === w ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select></label>';
  }
  function pick(i, field, val, label, cur) { return '<button type="button" class="hl-b' + (cur === val ? ' on' : '') + '" data-a="set" data-i="' + i + '" data-k="' + field + '" data-v="' + val + '">' + label + '</button>'; }
  function moveSel(i, j, k) {
    var L = D.work; var o = '<option value="">Move to…</option>';
    L.sections.forEach(function (s, n) { if (s.type === 'apps' && n !== i) o += '<option value="' + n + '">' + esc(s.title || 'Untitled section') + '</option>'; });
    if (i >= 0) o += '<option value="out">Take off the page (shows in More apps)</option>';
    return '<select data-a="moveto" data-i="' + i + '" data-j="' + j + '" data-key="' + esc(k) + '" aria-label="Move ' + esc(nm(k)) + ' to another section">' + o + '</select>';
  }
  function card(s, i, n) {
    var h = '<div class="hl-card' + (s.hidden ? ' hid' : '') + '" data-drop="sec" data-i="' + i + '">';
    h += '<div class="hl-row"><span class="hl-grip" draggable="true" data-drag="sec" data-i="' + i + '" title="Drag to move this section" aria-hidden="true">⋮⋮</span>' +
      '<button type="button" class="hl-b ic" data-a="up" data-i="' + i + '" aria-label="Move section up"' + (i === 0 ? ' disabled' : '') + '>▲</button>' +
      '<button type="button" class="hl-b ic" data-a="down" data-i="' + i + '" aria-label="Move section down"' + (i === n - 1 ? ' disabled' : '') + '>▼</button>' +
      '<span class="hl-chip">' + TYPE[s.type] + '</span>' +
      '<input class="hl-in" data-f="title" data-i="' + i + '" value="' + esc(s.title || '') + '" placeholder="Section title" aria-label="Section title" style="flex:1;min-width:180px">' +
      '<button type="button" class="hl-b" data-a="hide" data-i="' + i + '">' + (s.hidden ? 'Show' : 'Hide') + '</button>' +
      '<button type="button" class="hl-b bad" data-a="del" data-i="' + i + '">Delete</button></div>';
    if (s.hidden) h += '<div class="hl-lab">Hidden — nobody sees this section until you press Show.</div>';
    if (s.type === 'apps') {
      h += '<div class="hl-row"><span class="hl-lab">Tiles across</span>' + pick(i, 'cols', '2', '2', s.cols || 'fit') + pick(i, 'cols', '3', '3', s.cols || 'fit') + pick(i, 'cols', '4', '4', s.cols || 'fit') + pick(i, 'cols', 'fit', 'Fit', s.cols || 'fit') +
        '<span class="hl-lab" style="margin-left:10px">Tile size</span>' + pick(i, 'size', 'regular', 'Regular', s.size || 'regular') + pick(i, 'size', 'compact', 'Compact', s.size || 'regular') +
        '<span class="hl-lab" style="margin-left:10px">Start</span>' + pick(i, 'folded', 'open', 'Open', s.folded ? 'folded' : 'open') + pick(i, 'folded', 'folded', 'Folded', s.folded ? 'folded' : 'open') + '</div>';
      h += '<div class="hl-tiles">' + (s.apps || []).map(function (k, j) {
        return '<div class="hl-mt' + (k === 'admin' ? ' adm' : '') + '" draggable="true" data-drag="tile" data-drop="tile" data-i="' + i + '" data-j="' + j + '"><span class="n">' + nmHtml(k) + '</span><div class="mv">' +
          '<button type="button" data-a="tl" data-i="' + i + '" data-j="' + j + '" aria-label="Move ' + esc(nm(k)) + ' left"' + (j === 0 ? ' disabled' : '') + '>◀</button>' +
          '<button type="button" data-a="tr" data-i="' + i + '" data-j="' + j + '" aria-label="Move ' + esc(nm(k)) + ' right"' + (j === s.apps.length - 1 ? ' disabled' : '') + '>▶</button>' + moveSel(i, j, k) + '</div></div>';
      }).join('') + '</div>';
      if (!(s.apps || []).length) h += '<div class="hl-lab">No apps here yet — add one below, or drag a tile onto this section.</div>';
      var inSec = {}; (s.apps || []).forEach(function (k) { inSec[k] = 1; });
      var cand = APPS.map(function (a) { return a.key; }).concat(['admin']).filter(function (k) { return !inSec[k]; });
      if (cand.length) h += '<div class="hl-row"><select class="hl-in sm" data-a="addapp" data-i="' + i + '" aria-label="Add an app to this section"><option value="">+ Add an app…</option>' + cand.map(function (k) { return '<option value="' + esc(k) + '">' + esc(nm(k)) + '</option>'; }).join('') + '</select><span class="hl-lab">An app sits in one section — adding it here takes it out of the other one.</span></div>';
      h += '<div class="hl-row">' + whoSel(s, i) + '</div>';
    } else if (s.type === 'note') {
      h += '<label style="display:flex;flex-direction:column;gap:4px"><span class="hl-lab">Message</span><textarea class="hl-in" rows="3" data-f="text" data-i="' + i + '" style="font-weight:500;resize:vertical" placeholder="Type the message people should see">' + esc(s.text || '') + '</textarea></label>';
      h += '<div class="hl-row">' + whoSel(s, i) + '<span class="hl-lab" style="margin-left:10px">Color bar</span>' + pick(i, 'color', 'green', 'Green', s.color || 'green') + pick(i, 'color', 'navy', 'Navy', s.color || 'green') + pick(i, 'color', 'red', 'Red (urgent)', s.color || 'green') +
        '<label class="hl-row" style="margin-left:10px"><span class="hl-lab">Show until</span><input class="hl-in sm" type="date" data-f="until" data-i="' + i + '" value="' + esc(s.until || '') + '"></label>' + (s.until ? '<button type="button" class="hl-b" data-a="set" data-i="' + i + '" data-k="until" data-v="">No end date</button>' : '') + '</div>';
      if (s.until && s.until < today()) h += '<div class="hl-lab" style="color:var(--bad)">This note’s end date has passed, so nobody sees it.</div>';
    } else if (s.type === 'links') {
      h += (s.links || []).map(function (x, j) {
        return '<div class="hl-lk"><input class="hl-in sm" data-f="lname" data-i="' + i + '" data-j="' + j + '" value="' + esc(x.name || '') + '" placeholder="Name" aria-label="Link name"><input class="hl-in sm" data-f="lurl" data-i="' + i + '" data-j="' + j + '" value="' + esc(x.url || '') + '" placeholder="https://…" aria-label="Web address"><div class="hl-row">' +
          '<button type="button" class="hl-b ic" data-a="lup" data-i="' + i + '" data-j="' + j + '" aria-label="Move link up"' + (j === 0 ? ' disabled' : '') + '>▲</button><button type="button" class="hl-b" data-a="ldel" data-i="' + i + '" data-j="' + j + '">Remove</button></div></div>' +
          (x.url && !safeUrl(x.url) ? '<div class="hl-lab" style="color:var(--bad)">The address must start with https:// — this link won’t show until it does.</div>' : '');
      }).join('');
      h += '<div class="hl-row"><button type="button" class="hl-b" data-a="ladd" data-i="' + i + '">+ Add a link</button>' + whoSel(s, i) + '</div>';
    }
    return h + '</div>';
  }
  function editorHtml() {
    var L = D.work; var n = L.sections.length;
    var bar = '<div class="hl-bar"><span><b>Editing the Home page.</b> Only admins see this. Nothing changes for anyone until you press Save. The live Hub and the TEST Hub use the same layout.</span><span style="flex:1"></span>' +
      '<label class="hl-row"><span class="hl-lab" style="color:#0b5d70">Preview as</span><select class="hl-in sm" id="hl-pv"><option value="">Me</option>' + (D.users || []).map(function (u) { return '<option value="' + esc(u.username) + '">' + esc(u.display_name || u.username) + (u.is_admin ? ' (admin)' : '') + '</option>'; }).join('') + '</select></label>' +
      '<button type="button" class="hl-b" data-a="preview">Preview</button><button type="button" class="hl-b" data-a="cancel">Cancel</button><button type="button" class="hl-b pri" data-a="save"' + (D.saving ? ' disabled' : '') + '>' + (D.saving ? 'Saving…' : 'Save changes') + '</button></div>';
    var used = {}; L.sections.forEach(function (s) { if (s.type === 'apps') (s.apps || []).forEach(function (k) { used[k] = 1; }); });
    var loose = APPS.filter(function (a) { return !used[a.key]; });
    var more = loose.length ? '<div class="hl-card" style="background:var(--soft)"><div class="hl-row"><span class="hl-chip">Automatic</span><b>More apps</b><span class="hl-lab">Apps that aren’t in a section show here, at the bottom of the page.</span></div><div class="hl-tiles">' +
      loose.map(function (a) { return '<div class="hl-mt" draggable="true" data-drag="loose" data-key="' + esc(a.key) + '"><span class="n">' + nameHtml(a.name) + '</span><div class="mv">' + moveSel(-1, -1, a.key) + '</div></div>'; }).join('') + '</div></div>' : '';
    var add = '<div class="hl-card" style="border:2px dashed #9aa7bd;background:transparent"><div style="font:800 17px var(--display)">+ Add a section</div><div class="hl-add">' +
      '<button type="button" data-a="add" data-v="apps"><b>Apps</b><br><span style="color:var(--muted);font-size:14px">A group of app tiles.</span></button>' +
      '<button type="button" data-a="add" data-v="note"><b>Note</b><br><span style="color:var(--muted);font-size:14px">A message or reminder, with an optional end date.</span></button>' +
      '<button type="button" data-a="add" data-v="links"><b>Links</b><br><span style="color:var(--muted);font-size:14px">Buttons to other websites the church uses.</span></button></div>' +
      '<div class="hl-row hl-lab"><span>New apps added in the Admin Portal land in “More apps” until you place them.</span><span style="flex:1"></span><button type="button" class="hl-b" data-a="reset">Put back the original layout</button></div>' +
      (D.stamp ? '<div class="hl-lab">Last saved ' + esc(new Date(D.stamp).toLocaleString()) + (D.by ? ' by ' + esc(D.by) : '') + '.</div>' : '') + '</div>';
    return bar + L.sections.map(function (s, i) { return card(s, i, n); }).join('') + more + add;
  }
  function previewBar() {
    var u = D.preview; return '<div class="hl-bar"><span><b>Previewing as ' + esc(u.display_name || u.username) + '.</b> This is what they’ll see, including your unsaved changes.</span><span style="flex:1"></span><button type="button" class="hl-b pri" data-a="back">Back to editing</button></div>';
  }

  /* ---------- drawing ---------- */
  function paint() {
    var box = el('sections'); if (!box) return;
    if (D.editing && !D.preview) { var y = window.scrollY; box.innerHTML = editorHtml(); window.scrollTo(0, y); return; }
    box.innerHTML = (D.preview ? previewBar() : '') + homeHtml(D.preview ? '' : (el('q') ? el('q').value : ''));
  }
  function redraw() { if (typeof draw === 'function') draw(); else paint(); }
  function editBtn() {
    var b = el('edit-home-btn');
    if (!b) { var w = document.querySelector('#hub-screen .who'); var lo = el('logout-btn'); if (!w || !lo) return; b = document.createElement('button'); b.id = 'edit-home-btn'; b.className = 'nav-btn'; b.type = 'button'; b.textContent = 'Edit Home'; w.insertBefore(b, lo); b.addEventListener('click', start); }
    b.hidden = !(SESSION && SESSION.isAdmin) || D.editing;
  }
  function toast(t) { var d = document.createElement('div'); d.textContent = t; d.setAttribute('role', 'status'); d.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#1B3254;color:#fff;padding:10px 16px;border-radius:12px;font-weight:700;z-index:50;box-shadow:0 8px 24px rgba(0,0,0,.2)'; document.body.appendChild(d); setTimeout(function () { d.remove(); }, 3200); }

  async function start() {
    if (!(SESSION && SESSION.isAdmin)) return;
    await load(); D.work = tidy(clone(D.layout));
    var known = {admin: 1}; APPS.forEach(function (a) { known[a.key] = 1; });
    D.work.sections.forEach(function (s) { if (s.type === 'apps') s.apps = s.apps.filter(function (k) { return known[k]; }); }); D.editing = true; D.preview = null;
    document.body.classList.add('hl-editing'); editBtn(); paint(); window.scrollTo(0, 0);
    loadUsers().then(function () { if (D.editing && !D.preview) paint(); });
  }
  function stop() { D.editing = false; D.work = null; D.preview = null; document.body.classList.remove('hl-editing'); editBtn(); redraw(); }

  /* ---------- editing actions ---------- */
  var S = function () { return D.work.sections; };
  function takeOut(k) { S().forEach(function (s) { if (s.type === 'apps') s.apps = s.apps.filter(function (x) { return x !== k; }); }); }
  function putIn(n, k, at) { var s = S()[n]; if (!s || s.type !== 'apps') return; takeOut(k); var a = s.apps; if (at == null || at < 0 || at > a.length) a.push(k); else a.splice(at, 0, k); }
  function moveSec(from, to) { var A = S(); if (from === to || from < 0 || to < 0 || from >= A.length || to >= A.length) return; var x = A.splice(from, 1)[0]; A.splice(to, 0, x); }

  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-a]'); if (!t || !el('sections') || !el('sections').contains(t)) return;
    if (t.tagName === 'SELECT') return;
    var a = t.dataset.a, i = +t.dataset.i, j = +t.dataset.j, s = D.work && S()[i];
    if (a === 'back') { D.preview = null; paint(); return; }
    if (!D.editing) return;
    if (a === 'save') return save();
    if (a === 'cancel') { if (confirm('Throw away your changes to the Home page?')) stop(); return; }
    if (a === 'preview') { var u = el('hl-pv') && el('hl-pv').value; D.preview = u ? (D.users || []).find(function (x) { return x.username === u; }) : {username: SESSION.username, display_name: 'you', is_admin: !!SESSION.isAdmin, allowed_apps: SESSION.allowedApps || []}; paint(); window.scrollTo(0, 0); return; }
    if (a === 'reset') { if (confirm('Put back the original layout? Your notes and links will be removed when you save.')) { D.work = defaults(); paint(); } return; }
    if (a === 'add') { var v = t.dataset.v; var ns = {id: uid(), type: v, title: v === 'apps' ? 'New section' : v === 'note' ? 'Notice' : 'Quick links'}; if (v === 'apps') { ns.apps = []; ns.cols = 'fit'; } if (v === 'note') { ns.text = ''; ns.color = 'green'; } if (v === 'links') ns.links = [{name: '', url: ''}]; S().push(ns); paint(); var cs = document.querySelectorAll('.hl-card[data-i]'); var last = cs[cs.length - 1]; if (last) { last.scrollIntoView({block: 'center'}); var f = last.querySelector('input'); if (f) f.select(); } return; }
    if (!s) return;
    if (a === 'up') moveSec(i, i - 1);
    else if (a === 'down') moveSec(i, i + 1);
    else if (a === 'hide') s.hidden = !s.hidden;
    else if (a === 'del') { if (!confirm('Delete the section “' + (s.title || 'Untitled') + '”?' + (s.type === 'apps' && s.apps.length ? ' Its apps will show under More apps.' : ''))) return; S().splice(i, 1); }
    else if (a === 'set') { var k = t.dataset.k, val = t.dataset.v; if (k === 'folded') s.folded = val === 'folded'; else if (val === '') delete s[k]; else s[k] = val; }
    else if (a === 'tl' && j > 0) { var x = s.apps.splice(j, 1)[0]; s.apps.splice(j - 1, 0, x); }
    else if (a === 'tr' && j < s.apps.length - 1) { var y = s.apps.splice(j, 1)[0]; s.apps.splice(j + 1, 0, y); }
    else if (a === 'ladd') s.links.push({name: '', url: ''});
    else if (a === 'ldel') s.links.splice(j, 1);
    else if (a === 'lup' && j > 0) { var z = s.links.splice(j, 1)[0]; s.links.splice(j - 1, 0, z); }
    else return;
    paint();
  });
  document.addEventListener('change', function (e) {
    var t = e.target; if (!D.editing || D.preview || !el('sections') || !el('sections').contains(t)) return;
    var i = +t.dataset.i, s = S()[i];
    if (t.dataset.a === 'moveto') { var to = t.value, k = t.dataset.key; if (!to) return; if (to === 'out') takeOut(k); else putIn(+to, k); paint(); return; }
    if (t.dataset.a === 'addapp') { if (t.value) { putIn(i, t.value); paint(); } return; }
    if (!s) return;
    if (t.dataset.f === 'who') { if (t.value === 'all') delete s.who; else s.who = t.value; paint(); }
    if (t.dataset.f === 'until') { if (t.value) s.until = t.value; else delete s.until; paint(); }
  });
  document.addEventListener('input', function (e) {
    var t = e.target; if (!D.editing || D.preview || !t.dataset || !t.dataset.f || !el('sections') || !el('sections').contains(t)) return;
    var s = S()[+t.dataset.i]; if (!s) return; var f = t.dataset.f;
    if (f === 'title') s.title = t.value; else if (f === 'text') s.text = t.value;
    else if (f === 'lname') s.links[+t.dataset.j].name = t.value; else if (f === 'lurl') s.links[+t.dataset.j].url = t.value.trim();
  });

  /* drag & drop (desktop); the arrows and "Move to…" do the same on a phone */
  document.addEventListener('dragstart', function (e) {
    var t = e.target.closest && e.target.closest('[data-drag]'); if (!t || !D.editing) return;
    D.drag = {kind: t.dataset.drag, i: +t.dataset.i, j: +t.dataset.j, key: t.dataset.key};
    if (D.drag.kind === 'tile') D.drag.key = S()[D.drag.i].apps[D.drag.j];
    try { e.dataTransfer.setData('text/plain', 'delc'); e.dataTransfer.effectAllowed = 'move'; } catch (_) {}
  });
  function target(e) {
    if (!D.drag) return null;
    var tile = e.target.closest && e.target.closest('[data-drop="tile"]');
    if (tile && D.drag.kind !== 'sec') return tile;
    var c = e.target.closest && e.target.closest('[data-drop="sec"]');
    if (!c) return null; if (D.drag.kind !== 'sec' && S()[+c.dataset.i].type !== 'apps') return null; return c;
  }
  document.addEventListener('dragover', function (e) { var t = target(e); if (!t) return; e.preventDefault(); document.querySelectorAll('.over').forEach(function (x) { if (x !== t) x.classList.remove('over'); }); t.classList.add('over'); });
  document.addEventListener('dragleave', function (e) { var t = e.target.closest && e.target.closest('.over'); if (t && !t.contains(e.relatedTarget)) t.classList.remove('over'); });
  document.addEventListener('drop', function (e) {
    var t = target(e); var d = D.drag; D.drag = null; document.querySelectorAll('.over').forEach(function (x) { x.classList.remove('over'); });
    if (!t || !d) return; e.preventDefault();
    var i = +t.dataset.i;
    if (d.kind === 'sec') moveSec(d.i, i);
    else if (t.dataset.drop === 'tile') { var j = +t.dataset.j; if (d.kind === 'tile' && d.i === i && d.j < j) j--; putIn(i, d.key, j); }
    else putIn(i, d.key);
    paint();
  });
  document.addEventListener('dragend', function () { D.drag = null; document.querySelectorAll('.over').forEach(function (x) { x.classList.remove('over'); }); });

  window.DelcHome = {
    load: load,
    get loaded() { return D.loaded; },
    get editing() { return D.editing; },
    draw: function () { editBtn(); paint(); },
    stop: stop
  };
})();
