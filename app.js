/* Analyte MDM demo – simulates the NN Investigational Analyte create / approve / reject workflow.
   All state lives in localStorage so it survives logout / login between roles (same browser).
   URL params:  ?reset=1  -> wipe demo data   |  ?mode=defect -> force wrong behaviour (test FAILS)
                ?mode=normal -> correct behaviour (test PASSES, default) */
(function () {
  'use strict';

  const STORE_KEY = 'analyteMdmDemo.v1';
  const MODE_KEY = 'analyteMdmDemo.mode';

  const USERS = {
    'analyte.master':   { password: 'Master@123',   name: 'Alex Master',   role: 'Analyte Master' },
    'analyte.approver': { password: 'Approver@123', name: 'Avery Approver', role: 'Analyte Approver' },
    'sdm.user':         { password: 'Sdm@123',      name: 'Sam Maintainer', role: 'Substance Data Maintainer' }
  };

  // Simulated confidential NN ID registry -> molecular weight (g/mol)
  const NN_REGISTRY = {
    'NN1001': '312.45',
    'NN2002': '478.62',
    'NN3003': '1024.80',
    'NN9472': '589.71'
  };

  const APPS = [
    { name: 'Informatica MDM QA',  desc: 'Master Data Management – QA environment', target: 'mdm' },
    { name: 'Informatica MDM DEV', desc: 'Master Data Management – DEV environment', target: null },
    { name: 'Expense Tracker',     desc: 'Submit and approve expenses', target: null },
    { name: 'HR Self Service',     desc: 'Leave, payslips and profile', target: null },
    { name: 'Lab Inventory',       desc: 'Track lab consumables', target: null }
  ];

  const ENTITY_TYPES = [
    'Active Analyte',
    'Active Analyte NN Investigational',
    'Active Analyte Non-NN',
    'Substance',
    'Reference Standard'
  ];
  const ORIGINS = ['Synthetic', 'Biological', 'Recombinant', 'Natural Product'];
  const PCLASSES = ['GLP-1 Receptor Agonist', 'Insulin Analogue', 'Amylin Analogue', 'Factor VIII', 'Growth Hormone'];

  // ---------------- state ----------------
  function freshState() {
    return { records: [], tasks: [], emails: [], session: null, seq: { rec: 0, task: 0, mail: 0 } };
  }
  function load() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || freshState(); }
    catch (e) { return freshState(); }
  }
  let state = load();
  function save() { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
  function defectMode() { return localStorage.getItem(MODE_KEY) === 'defect'; }

  // URL params
  (function handleParams() {
    const p = new URLSearchParams(location.search);
    let changed = false;
    if (p.get('reset') === '1') { state = freshState(); save(); p.delete('reset'); changed = true; }
    if (p.get('mode') === 'defect') { localStorage.setItem(MODE_KEY, 'defect'); p.delete('mode'); changed = true; }
    if (p.get('mode') === 'normal') { localStorage.removeItem(MODE_KEY); p.delete('mode'); changed = true; }
    if (changed) {
      const q = p.toString();
      history.replaceState(null, '', location.pathname + (q ? '?' + q : '') + location.hash);
    }
  })();

  // ---------------- helpers ----------------
  const $ = (id) => document.getElementById(id);
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function now() { return new Date().toLocaleString(); }
  function pad(n) { return String(n).padStart(4, '0'); }
  function currentUser() { return state.session ? Object.assign({ username: state.session.username }, USERS[state.session.username]) : null; }
  function recordById(id) { return state.records.find((r) => r.id === id); }
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add('hidden'), 3500);
  }
  function stageBadge(stage) { return `<span class="stage-badge stage-${esc(stage)}" data-stage="${esc(stage)}">${esc(stage)}</span>`; }

  function showPage(name) {
    ['login', 'portal', 'mdm'].forEach((p) => $('page-' + p).classList.toggle('hidden', p !== name));
  }

  // ---------------- modal ----------------
  function openModal(title, bodyHtml, actions) {
    $('modal-title').textContent = title;
    $('modal-body').innerHTML = bodyHtml;
    const box = $('modal-actions'); box.innerHTML = '';
    actions.forEach((a) => {
      const b = document.createElement('button');
      b.className = 'btn ' + (a.cls || ''); b.textContent = a.label; if (a.id) b.id = a.id;
      b.addEventListener('click', a.onClick); box.appendChild(b);
    });
    $('modal-backdrop').classList.remove('hidden');
  }
  function closeModal() { $('modal-backdrop').classList.add('hidden'); }

  // ---------------- auth ----------------
  $('login-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const u = $('username').value.trim().toLowerCase();
    const pw = $('password').value;
    if (!USERS[u] || USERS[u].password !== pw) { $('login-error').textContent = 'Invalid username or password.'; return; }
    $('login-error').textContent = '';
    state.session = { username: u, app: null }; save();
    $('username').value = ''; $('password').value = '';
    renderPortal();
  });
  function logout() { state.session = null; save(); showPage('login'); toast('You have been logged out.'); }
  $('btn-logout').addEventListener('click', logout);
  $('btn-portal-logout').addEventListener('click', logout);

  // ---------------- portal ----------------
  function renderPortal() {
    const u = currentUser();
    $('portal-user').textContent = `${u.name} (${u.role})`;
    $('app-search').value = '';
    renderAppResults('');
    showPage('portal');
  }
  function renderAppResults(q) {
    const list = APPS.filter((a) => a.name.toLowerCase().includes(q.toLowerCase()));
    $('app-results').innerHTML = list.length
      ? list.map((a, i) => `<button class="app-tile" data-app="${esc(a.name)}" id="app-tile-${i}"><strong>${esc(a.name)}</strong><span>${esc(a.desc)}</span></button>`).join('')
      : '<div class="empty">No applications found.</div>';
    $('app-results').querySelectorAll('.app-tile').forEach((t) => t.addEventListener('click', () => {
      const app = APPS.find((a) => a.name === t.dataset.app);
      if (app.target !== 'mdm') { toast(app.name + ' is not available in this demo.'); return; }
      state.session.app = 'mdm'; save(); openMdm();
    }));
  }
  $('app-search').addEventListener('input', (e) => renderAppResults(e.target.value));

  // ---------------- MDM shell ----------------
  function openMdm() {
    const u = currentUser();
    $('mdm-user').textContent = `Logged in as: ${u.name} | Role: ${u.role}`;
    showPage('mdm');
    renderHome();
  }
  function setActiveNav(id) {
    document.querySelectorAll('.nav-item').forEach((n) => n.classList.toggle('active', n.id === id));
  }
  function renderHome() {
    setActiveNav(null);
    const u = currentUser();
    $('mdm-content').innerHTML = `<div class="panel"><h2>Welcome, ${esc(u.name)}</h2>
      <p>Use the left navigation panel: <b>New</b> to create a record, <b>Task Manager</b> to work on tasks,
      <b>Analyte Records</b> to view record stages, and <b>Email Notifications</b> to see emails triggered by the workflow.</p></div>`;
  }

  $('nav-new').addEventListener('click', () => {
    setActiveNav('nav-new');
    if (currentUser().role !== 'Analyte Master') {
      $('mdm-content').innerHTML = '<div class="panel"><h2>New</h2><p class="error" id="not-authorised">You are not authorised to create records. Only Analyte Master can create records.</p></div>';
      return;
    }
    let chosen = null;
    openModal('Select Entity Type',
      `<ul class="option-list" id="entity-list">${ENTITY_TYPES.map((t) => `<li data-type="${esc(t)}">${esc(t)}</li>`).join('')}</ul>`,
      [{ label: 'Cancel', id: 'btn-entity-cancel', onClick: closeModal },
       { label: 'OK', id: 'btn-entity-ok', cls: 'primary', onClick: () => {
          if (!chosen) { toast('Please select an entity type.'); return; }
          closeModal();
          if (chosen === 'Active Analyte NN Investigational') renderCreateForm();
          else $('mdm-content').innerHTML = `<div class="panel"><h2>${esc(chosen)}</h2><p>This entity type is not part of the demo.</p></div>`;
        } }]);
    $('entity-list').querySelectorAll('li').forEach((li) => li.addEventListener('click', () => {
      $('entity-list').querySelectorAll('li').forEach((x) => x.classList.remove('selected'));
      li.classList.add('selected'); chosen = li.dataset.type;
    }));
  });
  $('nav-tasks').addEventListener('click', () => renderTaskManager('available'));
  $('nav-records').addEventListener('click', renderRecords);
  $('nav-email').addEventListener('click', renderEmails);

  // ---------------- create form ----------------
  function opts(list) { return '<option value="">-- Select --</option>' + list.map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join(''); }

  function renderCreateForm() {
    $('mdm-content').innerHTML = `
      <div class="panel">
        <h2>Active Analyte NN Investigational – New Record</h2>
        <p>Stage: ${stageBadge('Draft')}</p>
        <div class="form-grid">
          <div><label for="f-sendapproval" class="req">Send for Approval</label>
            <select id="f-sendapproval" name="Send for Approval">${opts(['Yes', 'No'])}</select></div>
          <div><label for="f-innncd" class="req">In NNCD</label>
            <select id="f-innncd" name="In NNCD">${opts(['Yes', 'No'])}</select></div>
          <div><label for="f-nnid" class="req">NN ID</label>
            <input type="password" id="f-nnid" name="NN ID" placeholder="Enter NN ID (confidential)" />
            <div class="hint">Highly confidential – value is masked. Molecular weight is fetched automatically.</div>
            <div id="nnid-error" class="error"></div></div>
          <div><label for="f-mw">Molecular Weight (g/mol)</label>
            <input type="text" id="f-mw" name="Molecular Weight" readonly placeholder="Auto-populated from NN ID" /></div>
          <div><label for="f-origin" class="req">Origin</label>
            <select id="f-origin" name="Origin">${opts(ORIGINS)}</select></div>
          <div><label for="f-name" class="req">Analyte Name (--TEST)</label>
            <input type="text" id="f-name" name="Analyte Name" placeholder="e.g. Analyte-Alpha--TEST" /></div>
          <div><label for="f-pclass" class="req">Pharmacological Class (PCLASS)</label>
            <select id="f-pclass" name="Pharmacological Class">${opts(PCLASSES)}</select></div>
          <div><label for="f-pptmda" class="req">Planned Pharmacologic Target Mode of Action (PPTMDA)</label>
            <input type="text" id="f-pptmda" name="PPTMDA" placeholder="e.g. Agonist" /></div>
          <div><label for="f-pptcnam" class="req">Planned Pharmacologic Target Common Name (PPTCNAM)</label>
            <input type="text" id="f-pptcnam" name="PPTCNAM" placeholder="e.g. GLP-1 receptor" /></div>
        </div>
        <div id="form-error" class="error" role="alert"></div>
        <div class="form-actions">
          <button id="btn-save" class="btn primary">Save</button>
          <button id="btn-cancel" class="btn">Cancel</button>
        </div>
      </div>`;
    const lookup = () => {
      const v = $('f-nnid').value.trim().toUpperCase();
      $('nnid-error').textContent = '';
      if (!v) { $('f-mw').value = ''; return; }
      if (NN_REGISTRY[v]) $('f-mw').value = NN_REGISTRY[v];
      else { $('f-mw').value = ''; $('nnid-error').textContent = 'NN ID not found in registry.'; }
    };
    $('f-nnid').addEventListener('input', lookup);
    $('f-nnid').addEventListener('blur', lookup);
    $('btn-cancel').addEventListener('click', renderHome);
    $('btn-save').addEventListener('click', onSaveRecord);
  }

  function onSaveRecord() {
    const f = {
      sendForApproval: $('f-sendapproval').value,
      inNncd: $('f-innncd').value,
      nnId: $('f-nnid').value.trim().toUpperCase(),
      mw: $('f-mw').value,
      origin: $('f-origin').value,
      name: $('f-name').value.trim(),
      pclass: $('f-pclass').value,
      pptmda: $('f-pptmda').value.trim(),
      pptcnam: $('f-pptcnam').value.trim()
    };
    const missing = [];
    if (!f.sendForApproval) missing.push('Send for Approval');
    if (!f.inNncd) missing.push('In NNCD');
    if (!f.nnId) missing.push('NN ID');
    if (!f.origin) missing.push('Origin');
    if (!f.name) missing.push('Analyte Name');
    if (!f.pclass) missing.push('Pharmacological Class (PCLASS)');
    if (!f.pptmda) missing.push('PPTMDA');
    if (!f.pptcnam) missing.push('PPTCNAM');
    if (missing.length) { $('form-error').textContent = 'Please fill mandatory fields: ' + missing.join(', '); return; }
    if (!f.mw) { $('form-error').textContent = 'Invalid NN ID – molecular weight could not be verified.'; return; }
    if (!/--TEST$/i.test(f.name)) { $('form-error').textContent = 'Analyte Name must end with "--TEST".'; return; }
    if (state.records.some((r) => r.name.toLowerCase() === f.name.toLowerCase())) { $('form-error').textContent = 'An analyte with this name already exists.'; return; }
    $('form-error').textContent = '';

    openModal('Task Attachments/Comments',
      `<label for="task-comment">Comments</label><textarea id="task-comment" placeholder="Enter comments"></textarea>
       <label for="task-attachment">Attachment (optional)</label><input type="text" id="task-attachment" placeholder="File name" />
       <div id="comment-error" class="error"></div>`,
      [{ label: 'Cancel', id: 'btn-comment-cancel', onClick: closeModal },
       { label: 'Save', id: 'btn-comment-save', cls: 'primary', onClick: () => {
          const c = $('task-comment').value.trim();
          if (!c) { $('comment-error').textContent = 'Comments are required.'; return; }
          closeModal(); createRecord(f, c);
        } }]);
  }

  function createRecord(f, comment) {
    const u = currentUser();
    const rec = Object.assign({}, f, {
      id: 'ANL-' + pad(++state.seq.rec), stage: 'Draft', createdBy: u.username, createdAt: now(),
      history: [{ at: now(), by: u.name, action: 'Created (Draft)', comment }]
    });
    state.records.push(rec);
    let taskMsg = 'Record saved as Draft (not sent for approval).';
    if (f.sendForApproval === 'Yes') {
      const task = { id: 'TSK-' + pad(++state.seq.task), type: 'Approve Analyte - Create Task', recordId: rec.id,
        assignedRole: 'Analyte Approver', owner: null, status: 'Available', createdAt: now(), comments: [{ by: u.name, text: comment }] };
      state.tasks.push(task);
      rec.history.push({ at: now(), by: u.name, action: 'Sent for approval – task ' + task.id });
      taskMsg = `Task <b>${task.id}</b> "Approve Analyte - Create Task" sent to Analyte Approver.`;
    }
    save();
    $('mdm-content').innerHTML = `<div class="msg-success" id="save-success">Record <b id="saved-record-id">${rec.id}</b> saved successfully. Stage: ${stageBadge(rec.stage)}. ${taskMsg}</div>` + recordDetailHtml(rec);
  }

  function recordDetailHtml(r) {
    return `<div class="panel" id="record-detail"><h2>Record ${esc(r.id)} – ${esc(r.name)}</h2>
      <table class="grid">
        <tr><th>Stage</th><td id="record-stage">${stageBadge(r.stage)}</td></tr>
        <tr><th>In NNCD</th><td>${esc(r.inNncd)}</td></tr>
        <tr><th>NN ID</th><td>●●●●${esc(r.nnId.slice(-2))} (masked)</td></tr>
        <tr><th>Molecular Weight</th><td>${esc(r.mw)} g/mol</td></tr>
        <tr><th>Origin</th><td>${esc(r.origin)}</td></tr>
        <tr><th>Pharmacological Class</th><td>${esc(r.pclass)}</td></tr>
        <tr><th>PPTMDA</th><td>${esc(r.pptmda)}</td></tr>
        <tr><th>PPTCNAM</th><td>${esc(r.pptcnam)}</td></tr>
      </table>
      <h3>History</h3>
      <ul>${r.history.map((h) => `<li>${esc(h.at)} – ${esc(h.by)}: ${esc(h.action)}${h.comment ? ' – "' + esc(h.comment) + '"' : ''}</li>`).join('')}</ul></div>`;
  }

  // ---------------- task manager ----------------
  function tasksFor(tab) {
    const u = currentUser();
    if (tab === 'available') return state.tasks.filter((t) => t.status === 'Available' && t.assignedRole === u.role);
    if (tab === 'my') return state.tasks.filter((t) => t.owner === u.username && t.status === 'Claimed');
    if (tab === 'closed') return state.tasks.filter((t) => t.closedBy === u.username && t.status === 'Closed');
    return [];
  }

  function renderTaskManager(tab, selectedId) {
    setActiveNav('nav-tasks');
    const list = tasksFor(tab);
    const tabs = [['available', 'Available Tasks'], ['my', 'My Tasks'], ['closed', 'My Closed Tasks']];
    const rows = list.map((t) => {
      const r = recordById(t.recordId) || {};
      return `<tr class="selectable ${t.id === selectedId ? 'selected' : ''}" data-task="${t.id}" data-analyte="${esc(r.name)}">
        <td>${esc(t.id)}</td><td>${esc(t.type)}</td><td class="col-analyte">${esc(r.name)}</td><td>${esc(r.id)}</td>
        <td>${stageBadge(r.stage)}</td><td>${esc(t.status)}</td><td>${esc(t.createdAt)}</td></tr>`;
    }).join('');
    let toolbar = '';
    if (tab === 'available') toolbar = `<button id="btn-claim" class="btn primary" ${selectedId ? '' : 'disabled'}>Claim</button>`;
    if (tab === 'my') toolbar = `<button id="btn-approve" class="btn success" ${selectedId ? '' : 'disabled'}>Approve</button>
                                 <button id="btn-reject" class="btn danger" ${selectedId ? '' : 'disabled'}>Reject</button>`;

    $('mdm-content').innerHTML = `<div class="panel"><h2>Task Manager</h2>
      <div class="tabs">${tabs.map(([k, l]) => `<button class="tab ${k === tab ? 'active' : ''}" id="tab-${k}" data-tab="${k}">${l}</button>`).join('')}</div>
      <div class="toolbar">${toolbar}</div>
      ${list.length ? `<table class="grid" id="task-table"><thead><tr><th>Task ID</th><th>Task Type</th><th>Analyte Name</th><th>Record ID</th><th>Stage</th><th>Status</th><th>Created</th></tr></thead><tbody>${rows}</tbody></table>`
                    : `<div class="empty" id="no-tasks">No tasks available.</div>`}
      </div>
      <div id="task-detail"></div>`;

    document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => renderTaskManager(b.dataset.tab)));
    document.querySelectorAll('#task-table tr.selectable').forEach((tr) => tr.addEventListener('click', () => renderTaskManager(tab, tr.dataset.task)));
    if (selectedId) {
      const t = state.tasks.find((x) => x.id === selectedId);
      const r = t && recordById(t.recordId);
      if (r) $('task-detail').innerHTML = recordDetailHtml(r);
    }
    if ($('btn-claim')) $('btn-claim').addEventListener('click', () => claimTask(selectedId));
    if ($('btn-approve')) $('btn-approve').addEventListener('click', () => decide(selectedId, 'approve'));
    if ($('btn-reject')) $('btn-reject').addEventListener('click', () => decide(selectedId, 'reject'));
  }

  function claimTask(id) {
    const t = state.tasks.find((x) => x.id === id); if (!t) return;
    t.status = 'Claimed'; t.owner = currentUser().username; save();
    toast(`Task ${t.id} claimed. It is now in My Tasks.`);
    renderTaskManager('my', t.id);
  }

  function decide(id, action) {
    const t = state.tasks.find((x) => x.id === id); if (!t) return;
    const title = 'Approve Analyte - - Create Task';
    openModal(title,
      `<p>You are about to <b>${action === 'reject' ? 'REJECT' : 'APPROVE'}</b> task ${esc(t.id)}.</p>
       <label for="decision-comment">Comments</label><textarea id="decision-comment" placeholder="Enter comments"></textarea>
       <div id="decision-error" class="error"></div>`,
      [{ label: 'Cancel', id: 'btn-decision-cancel', onClick: closeModal },
       { label: 'Save', id: 'btn-decision-save', cls: 'primary', onClick: () => {
          const c = $('decision-comment').value.trim();
          if (!c) { $('decision-error').textContent = 'Comments are required.'; return; }
          closeModal(); action === 'reject' ? rejectTask(t, c) : approveTask(t, c);
        } }]);
  }

  function sendEmail(code, subject, to, rec, body) {
    state.emails.push({ id: 'MAIL-' + pad(++state.seq.mail), code, subject, to, recordId: rec.id, analyte: rec.name, at: now(), body });
  }

  function rejectTask(t, comment) {
    const u = currentUser();
    const r = recordById(t.recordId);
    t.comments.push({ by: u.name, text: comment });
    if (!defectMode()) {
      // CORRECT behaviour: stage stays Draft, task returned to Analyte Master for rework, email 005 sent
      t.status = 'Returned'; t.owner = null; t.assignedRole = 'Analyte Master';
      t.type = 'Rework Analyte - Create Task (Rejected)';
      r.history.push({ at: now(), by: u.name, action: 'Create task rejected – stage remains Draft', comment });
      sendEmail('005', 'Email 005 – Analyte Create Task Rejected', 'Analyte Master', r,
        `The create task for analyte "${r.name}" (${r.id}) was rejected by ${u.name}. Comments: ${comment}. Record stage: Draft.`);
    } else {
      // DEFECT behaviour: wrong stage, task closed, no 005 email, task leaks to SDM
      t.status = 'Closed'; t.closedBy = u.username; t.owner = u.username;
      r.stage = 'Active';
      r.history.push({ at: now(), by: u.name, action: 'Create task rejected', comment });
      state.tasks.push({ id: 'TSK-' + pad(++state.seq.task), type: 'NN Investigational Creation - Substance Data Maintenance',
        recordId: r.id, assignedRole: 'Substance Data Maintainer', owner: null, status: 'Available', createdAt: now(), comments: [] });
    }
    save();
    toast(`Task ${t.id} rejected.`);
    $('mdm-content').innerHTML = `<div class="msg-success" id="reject-success">Task <b>${esc(t.id)}</b> has been rejected. Record ${esc(r.id)} stage: ${stageBadge(r.stage)}</div>`;
    const wrap = document.createElement('div'); wrap.innerHTML = recordDetailHtml(r);
    $('mdm-content').appendChild(wrap);
  }

  function approveTask(t, comment) {
    const u = currentUser();
    const r = recordById(t.recordId);
    t.comments.push({ by: u.name, text: comment });
    t.status = 'Closed'; t.closedBy = u.username;
    r.stage = 'Active';
    r.history.push({ at: now(), by: u.name, action: 'Create task approved – stage Active', comment });
    state.tasks.push({ id: 'TSK-' + pad(++state.seq.task), type: 'NN Investigational Creation - Substance Data Maintenance',
      recordId: r.id, assignedRole: 'Substance Data Maintainer', owner: null, status: 'Available', createdAt: now(), comments: [] });
    sendEmail('004', 'Email 004 – Analyte Create Task Approved', 'Analyte Master', r,
      `The create task for analyte "${r.name}" (${r.id}) was approved by ${u.name}.`);
    save();
    toast(`Task ${t.id} approved.`);
    $('mdm-content').innerHTML = `<div class="msg-success" id="approve-success">Task <b>${esc(t.id)}</b> approved. Record ${esc(r.id)} stage: ${stageBadge(r.stage)}</div>`;
  }

  // ---------------- records & emails ----------------
  function renderRecords() {
    setActiveNav('nav-records');
    const rows = state.records.map((r) => `<tr data-record="${r.id}" data-analyte="${esc(r.name)}"><td>${esc(r.id)}</td><td class="col-analyte">${esc(r.name)}</td>
      <td>${esc(r.mw)}</td><td>${stageBadge(r.stage)}</td><td>${esc(r.createdBy)}</td><td>${esc(r.createdAt)}</td></tr>`).join('');
    $('mdm-content').innerHTML = `<div class="panel"><h2>Analyte Records</h2>
      ${state.records.length ? `<table class="grid" id="records-table"><thead><tr><th>Record ID</th><th>Analyte Name</th><th>Mol. Weight</th><th>Stage</th><th>Created By</th><th>Created</th></tr></thead><tbody>${rows}</tbody></table>`
                             : '<div class="empty">No records yet.</div>'}</div>`;
  }

  function renderEmails() {
    setActiveNav('nav-email');
    const rows = state.emails.slice().reverse().map((m) => `<tr data-email="${esc(m.code)}" data-analyte="${esc(m.analyte)}">
      <td class="col-code">${esc(m.code)}</td><td>${esc(m.subject)}</td><td>${esc(m.to)}</td><td class="col-analyte">${esc(m.analyte)}</td>
      <td>${esc(m.at)}</td><td>${esc(m.body)}</td></tr>`).join('');
    $('mdm-content').innerHTML = `<div class="panel"><h2>Email Notifications</h2>
      ${state.emails.length ? `<table class="grid" id="email-table"><thead><tr><th>Email Code</th><th>Subject</th><th>To</th><th>Analyte Name</th><th>Sent</th><th>Body</th></tr></thead><tbody>${rows}</tbody></table>`
                            : '<div class="empty" id="no-emails">No emails have been triggered.</div>'}</div>`;
  }

  // ---------------- footer controls ----------------
  $('btn-reset').addEventListener('click', () => {
    if (!confirm('Reset all demo data?')) return;
    state = freshState(); save(); showPage('login'); toast('Demo data reset.');
  });
  $('chk-defect').addEventListener('change', (e) => {
    if (e.target.checked) localStorage.setItem(MODE_KEY, 'defect'); else localStorage.removeItem(MODE_KEY);
    syncMode();
  });
  function syncMode() {
    $('chk-defect').checked = defectMode();
    $('mode-indicator').textContent = defectMode() ? '[DEFECT MODE ON – workflow intentionally broken]' : '';
  }

  // ---------------- boot ----------------
  syncMode();
  if (!state.session) showPage('login');
  else if (state.session.app === 'mdm') openMdm();
  else renderPortal();
})();
