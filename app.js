/* The cash clock itself. All data lives in this browser's localStorage. */
(function () {
  'use strict';
  var C = window.SITE_CONFIG || {};
  var esc = window.escapeHtml;
  var KEY = 'cashclock.state.v1';
  var SEC = 1000, MIN = 60 * SEC, HOUR = 60 * MIN;
  var BASE_TITLE = document.title;

  // ---------- helpers ----------
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayKey(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function keyToDate(k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function $(id) { return document.getElementById(id); }

  function fmtTime(ms) {
    var s = Math.floor(ms / SEC);
    return pad(Math.floor(s / 3600)) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60);
  }
  function fmtShort(ms) {
    var m = Math.floor(ms / MIN);
    var h = Math.floor(m / 60);
    return h ? h + 'h ' + pad(m % 60) + 'm' : m + 'm';
  }
  function fmtPer(ms) {
    var s = Math.round(ms / SEC), m = Math.floor(s / 60);
    return m >= 60 ? fmtShort(ms) : m ? m + 'm ' + pad(s % 60) + 's' : s + 's';
  }
  function money(v) {
    var cents = Math.floor(v * 100 + 1e-7) / 100;
    return cur() + cents.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function subCents(v) { return pad(Math.floor(v * 10000 + 1e-7) % 100); }
  function cur() { return state.settings.currency || '$'; }
  function earn(ms, rate) { return ms / HOUR * (Number(rate) || 0); }

  // Accepts "1:30:00", "1:30" (h:mm), "90" (minutes), "1h 30m", "1.5h", "45m", "30s".
  function parseTime(str) {
    str = String(str || '').trim().toLowerCase();
    if (!str) return null;
    if (/^\d+(\.\d+)?$/.test(str)) return Math.round(parseFloat(str) * MIN);
    var m = str.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
    if (m) return (+m[1]) * HOUR + (+m[2]) * MIN + (m[3] ? (+m[3]) * SEC : 0);
    var re = /(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b/g, total = 0, hit = false, r;
    while ((r = re.exec(str))) {
      hit = true;
      var u = r[2][0];
      total += parseFloat(r[1]) * (u === 'h' ? HOUR : u === 'm' ? MIN : SEC);
    }
    if (!hit || str.replace(re, '').replace(/[\s,]+/g, '') !== '') return null;
    return Math.round(total);
  }

  // ---------- state ----------
  function newTask(name, rate) {
    return {
      id: uid(), name: name, rate: rate != null ? rate : (C.defaultRate || 20), baseMs: 0, startedAt: null,
      mode: 'hourly', perTask: C.defaultPerTask || 2, count: 0
    };
  }
  function defaultState() {
    return {
      v: 1, dayKey: dayKey(), tasks: [newTask('Task 1')], history: {},
      settings: { currency: C.defaultCurrency || '$', single: false }
    };
  }
  function normalize(s) {
    if (!s || !Array.isArray(s.tasks)) return null;
    s.history = s.history && typeof s.history === 'object' ? s.history : {};
    s.settings = Object.assign({ currency: C.defaultCurrency || '$', single: false }, s.settings);
    s.dayKey = s.dayKey || dayKey();
    s.tasks.forEach(function (t) {
      t.id = t.id || uid(); t.baseMs = +t.baseMs || 0; t.rate = +t.rate || 0;
      t.startedAt = t.startedAt ? +t.startedAt : null; t.name = String(t.name || '');
      t.mode = t.mode === 'task' ? 'task' : 'hourly';
      t.perTask = t.perTask != null ? +t.perTask || 0 : (C.defaultPerTask || 2);
      t.count = Math.max(0, parseInt(t.count, 10) || 0);
    });
    return s;
  }
  function load() {
    try { var s = normalize(JSON.parse(localStorage.getItem(KEY))); if (s) return s; } catch (e) {}
    return defaultState();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { toast('Could not save. Your browser may be blocking storage.'); }
  }
  var state = load();

  // What a task has earned: hourly = time × rate; per-task = tasks done × pay per task.
  function taskEarn(t, ms) { return t.mode === 'task' ? t.count * t.perTask : earn(ms, t.rate); }
  function effHourly(t, ms) { return ms >= MIN && t.count > 0 ? taskEarn(t, ms) / (ms / HOUR) : null; }

  function elapsed(t, now) { return Math.max(0, t.baseMs + (t.startedAt ? (now || Date.now()) - t.startedAt : 0)); }
  function setElapsed(t, ms) {
    ms = Math.max(0, Math.round(ms));
    t.baseMs = ms;
    if (t.startedAt) t.startedAt = Date.now();
  }
  function startTask(t) {
    if (state.settings.single) state.tasks.forEach(function (o) { if (o !== t) stopTask(o); });
    if (!t.startedAt) t.startedAt = Date.now();
  }
  function stopTask(t) {
    if (t.startedAt) { t.baseMs = elapsed(t); t.startedAt = null; }
  }
  function anyRunning() { return state.tasks.some(function (t) { return t.startedAt; }); }
  function findTask(id) { return state.tasks.filter(function (t) { return t.id === id; })[0]; }

  // Save today's totals to history and zero every timer (task names and rates are kept).
  function archiveDay() {
    var rows = [];
    state.tasks.forEach(function (t) {
      stopTask(t);
      if (t.baseMs > 0 || (t.mode === 'task' && t.count > 0)) {
        rows.push(t.mode === 'task'
          ? { name: t.name || 'Untitled', mode: 'task', perTask: t.perTask, count: t.count, ms: t.baseMs, earned: taskEarn(t, t.baseMs) }
          : { name: t.name || 'Untitled', rate: t.rate, ms: t.baseMs, earned: earn(t.baseMs, t.rate) });
      }
      t.baseMs = 0; t.count = 0;
    });
    if (rows.length) state.history[state.dayKey] = (state.history[state.dayKey] || []).concat(rows);
    var oldKey = state.dayKey;
    state.dayKey = dayKey();
    return { saved: rows.length, day: oldKey };
  }

  // A new calendar day and nothing running? Roll over automatically.
  function checkRollover() {
    if (state.dayKey === dayKey() || anyRunning()) return;
    var r = archiveDay();
    save();
    if (r.saved) toast('Saved your totals from ' + niceDate(r.day) + ' to the weekly history.');
  }

  function niceDate(k, opts) {
    return keyToDate(k).toLocaleDateString(undefined, opts || { weekday: 'short', month: 'short', day: 'numeric' });
  }

  // ---------- rendering ----------
  var tasksEl = $('tasks');

  function taskHtml(t) {
    var run = !!t.startedAt, per = t.mode === 'task';
    return '<article class="task' + (run ? ' running' : '') + '" data-id="' + t.id + '">' +
      '<div class="task-head">' +
        '<input class="task-name" value="' + esc(t.name) + '" placeholder="Name this task" maxlength="60" aria-label="Task name">' +
        '<button class="icon-btn" data-act="reset" title="Reset this timer to zero" aria-label="Reset timer">&#8634;</button>' +
        '<button class="icon-btn" data-act="delete" title="Delete task" aria-label="Delete task">&times;</button>' +
      '</div>' +
      '<div class="money" aria-label="Earned"><span class="m-main"></span><span class="m-sub"></span></div>' +
      '<button class="time" data-act="edit" title="Click to type an exact time"></button>' +
      '<div class="adjust">' +
        ['-15', '-5', '-1', '+1', '+5', '+15'].map(function (d) {
          return '<button data-act="adj" data-min="' + d + '" aria-label="' + (d[0] === '+' ? 'Add ' : 'Remove ') + d.slice(1) + ' minutes">' + d.replace('-', '&minus;') + 'm</button>';
        }).join('') +
      '</div>' +
      (per
        ? '<div class="counter">' +
            '<button data-act="cnt" data-d="-1" aria-label="Remove one finished task">&minus;1</button>' +
            '<label class="cnt-label"><input type="number" class="task-count" min="0" step="1" inputmode="numeric" value="' + t.count + '" aria-label="Tasks finished"> tasks done</label>' +
            '<button data-act="cnt" data-d="1" class="cnt-add" aria-label="Add one finished task">+1 task</button>' +
          '</div>' +
          '<div class="eff" aria-live="off"></div>'
        : '') +
      '<div class="task-foot">' +
        '<label class="rate">' + esc(cur()) + '<input type="number" class="task-rate" min="0" step="0.01" inputmode="decimal" value="' + (per ? t.perTask : t.rate) + '" aria-label="' + (per ? 'Pay per task' : 'Hourly rate') + '">' +
          '<select class="task-mode" aria-label="Pay type"><option value="hourly"' + (per ? '' : ' selected') + '>/hr</option><option value="task"' + (per ? ' selected' : '') + '>/task</option></select></label>' +
        '<button class="go" data-act="toggle">' + (run ? 'Pause' : 'Start') + '</button>' +
      '</div>' +
    '</article>';
  }

  function renderTasks() {
    tasksEl.innerHTML = state.tasks.map(taskHtml).join('') +
      '<button class="add-card" data-act="add"><span>+</span>Add a task</button>';
    tick();
  }

  function renderSettings() {
    $('currency').value = state.settings.currency;
    $('single').checked = !!state.settings.single;
  }

  function tick() {
    var now = Date.now(), totalMs = 0, totalEarn = 0;
    state.tasks.forEach(function (t) {
      var ms = elapsed(t, now), e = taskEarn(t, ms);
      totalMs += ms; totalEarn += e;
      var card = tasksEl.querySelector('[data-id="' + t.id + '"]');
      if (!card) return;
      card.querySelector('.m-main').textContent = money(e);
      card.querySelector('.m-sub').textContent = subCents(e);
      var tb = card.querySelector('.time');
      if (tb) tb.textContent = fmtTime(ms);
      var eff = card.querySelector('.eff');
      if (eff) {
        var h = effHourly(t, ms);
        eff.innerHTML = h == null
          ? 'Start the timer and tap <b>+1 task</b> after each one to see your hourly rate.'
          : '&asymp; <b>' + money(h) + '/hr</b> effective · ' + fmtPer(ms / t.count) + ' per task';
      }
    });
    $('todayEarn').textContent = money(totalEarn);
    $('todayTime').textContent = fmtTime(totalMs);
    var avg = totalMs > 0 ? totalEarn / (totalMs / HOUR) : 0;
    $('todayAvg').textContent = totalMs > 0 ? money(avg) + '/hr avg' : '';
    var running = state.tasks.filter(function (t) { return t.startedAt; }).length;
    $('runningNote').textContent = running ? running + ' running' : 'All paused';
    $('runningNote').classList.toggle('live', !!running);
    document.title = running ? money(totalEarn) + ' · ' + (C.siteName || BASE_TITLE) : BASE_TITLE;

    var stale = state.dayKey !== dayKey();
    $('staleBanner').hidden = !stale;
    if (stale) $('staleDay').textContent = niceDate(state.dayKey);
    $('todayLabel').textContent = stale ? niceDate(state.dayKey) : 'Today';
  }

  // ---------- weekly history ----------
  var weekOffset = 0;
  function mondayOf(d) {
    var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return x;
  }
  function dayTotals(k) {
    var ms = 0, e = 0;
    (state.history[k] || []).forEach(function (r) { ms += r.ms; e += r.earned != null ? r.earned : earn(r.ms, r.rate); });
    if (k === state.dayKey) state.tasks.forEach(function (t) { var m = elapsed(t); ms += m; e += taskEarn(t, m); });
    return { ms: ms, earn: e };
  }
  function renderWeek() {
    var start = mondayOf(new Date());
    start.setDate(start.getDate() + weekOffset * 7);
    var days = [], max = 0, wMs = 0, wEarn = 0, today = dayKey();
    for (var i = 0; i < 7; i++) {
      var d = new Date(start); d.setDate(start.getDate() + i);
      var k = dayKey(d), tot = dayTotals(k);
      days.push({ k: k, tot: tot });
      max = Math.max(max, tot.earn); wMs += tot.ms; wEarn += tot.earn;
    }
    var end = new Date(start); end.setDate(start.getDate() + 6);
    var range = start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' – ' + end.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    $('weekLabel').textContent = weekOffset === 0 ? 'This week' : weekOffset === -1 ? 'Last week' : 'Week of ' + range;
    $('weekRange').textContent = range;
    $('weekNext').disabled = weekOffset >= 0;
    $('weekTotal').innerHTML = '<strong>' + money(wEarn) + '</strong> · ' + fmtShort(wMs);
    $('weekRows').innerHTML = days.map(function (x) {
      var pct = max > 0 ? Math.max(2, x.tot.earn / max * 100) : 0;
      return '<div class="wrow' + (x.k === today ? ' today' : '') + (x.k > today ? ' future' : '') + '">' +
        '<span class="wday">' + niceDate(x.k, { weekday: 'short', day: 'numeric' }) + '</span>' +
        '<span class="wbar"><i style="width:' + (x.tot.earn > 0 ? pct : 0) + '%"></i></span>' +
        '<span class="wtime">' + (x.tot.ms ? fmtShort(x.tot.ms) : '–') + '</span>' +
        '<span class="wearn">' + (x.tot.ms || x.tot.earn ? money(x.tot.earn) : '') + '</span></div>';
    }).join('');
  }

  // ---------- inline time editor ----------
  function openTimeEditor(card, t) {
    var btn = card.querySelector('.time');
    var input = document.createElement('input');
    input.className = 'time time-input';
    input.value = fmtTime(elapsed(t));
    input.setAttribute('aria-label', 'Type a time, e.g. 1:30:00, 90 or 1h 30m');
    btn.replaceWith(input);
    input.focus(); input.select();
    var done = false;
    function finish(commit) {
      if (done) return; done = true;
      if (commit) {
        var ms = parseTime(input.value);
        if (ms == null) toast('Try a format like 1:30:00, 1:30, 90 (minutes) or 1h 15m.');
        else { setElapsed(t, ms); save(); }
      }
      renderTasks(); renderWeek();
    }
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', function () { finish(true); });
  }

  // ---------- events ----------
  tasksEl.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b) return;
    var act = b.getAttribute('data-act');
    if (act === 'add') {
      var last = state.tasks[state.tasks.length - 1];
      var t = newTask('', last ? last.rate : null);
      state.tasks.push(t); save(); renderTasks(); renderWeek();
      var inp = tasksEl.querySelector('[data-id="' + t.id + '"] .task-name');
      if (inp) inp.focus();
      return;
    }
    var card = b.closest('.task'), task = card && findTask(card.getAttribute('data-id'));
    if (!task) return;
    if (act === 'toggle') { task.startedAt ? stopTask(task) : startTask(task); }
    else if (act === 'adj') { setElapsed(task, elapsed(task) + parseInt(b.getAttribute('data-min'), 10) * MIN); }
    else if (act === 'edit') { openTimeEditor(card, task); return; }
    else if (act === 'cnt') { task.count = Math.max(0, task.count + parseInt(b.getAttribute('data-d'), 10)); }
    else if (act === 'reset') {
      if ((elapsed(task) > 0 || task.count > 0) &&
          !confirm('Reset "' + (task.name || 'this task') + '" to 0:00:00' + (task.mode === 'task' ? ' and 0 tasks' : '') + '?')) return;
      stopTask(task); task.baseMs = 0; task.count = 0;
    }
    else if (act === 'delete') {
      var ms = elapsed(task);
      if ((ms > 0 || task.count > 0) && !confirm('Delete "' + (task.name || 'this task') + '"? Its ' + fmtTime(ms) + ' (' + money(taskEarn(task, ms)) + ') today will be lost.')) return;
      state.tasks = state.tasks.filter(function (x) { return x !== task; });
    }
    save(); renderTasks(); renderWeek();
  });

  tasksEl.addEventListener('input', function (e) {
    var card = e.target.closest('.task'), task = card && findTask(card.getAttribute('data-id'));
    if (!task) return;
    var cl = e.target.classList, v = Math.max(0, parseFloat(e.target.value) || 0);
    if (cl.contains('task-name')) task.name = e.target.value;
    else if (cl.contains('task-rate')) { if (task.mode === 'task') task.perTask = v; else task.rate = v; }
    else if (cl.contains('task-count')) task.count = Math.floor(v);
    else return;
    save(); tick(); renderWeek();
  });

  tasksEl.addEventListener('change', function (e) {
    if (!e.target.classList.contains('task-mode')) return;
    var card = e.target.closest('.task'), task = card && findTask(card.getAttribute('data-id'));
    if (!task) return;
    task.mode = e.target.value === 'task' ? 'task' : 'hourly';
    save(); renderTasks(); renderWeek();
    if (task.mode === 'task') toast('Pay per task: tap +1 task after each one and watch your effective hourly rate.');
  });

  $('newDay').addEventListener('click', function () {
    var has = state.tasks.some(function (t) { return elapsed(t) > 0 || t.count > 0; });
    if (!confirm(has
      ? 'Start a new day?\n\nAll timers stop, today\'s totals are saved to your weekly history, and every timer goes back to zero. Your task names and rates stay.'
      : 'Start a new day? All timers will be set to zero.')) return;
    var r = archiveDay(); save(); renderTasks(); renderWeek();
    toast(r.saved ? 'Saved to history. Fresh day, fresh timers.' : 'New day started.');
  });
  $('staleNewDay').addEventListener('click', function () { $('newDay').click(); });

  $('exportCsv').addEventListener('click', exportCsv);
  $('weekPrev').addEventListener('click', function () { weekOffset--; renderWeek(); });
  $('weekNext').addEventListener('click', function () { if (weekOffset < 0) weekOffset++; renderWeek(); });

  $('currency').addEventListener('change', function (e) { state.settings.currency = e.target.value; save(); renderTasks(); renderWeek(); });
  $('single').addEventListener('change', function (e) {
    state.settings.single = e.target.checked;
    if (e.target.checked) {
      var running = state.tasks.filter(function (t) { return t.startedAt; });
      running.slice(0, -1).forEach(stopTask);
    }
    save(); renderTasks();
  });

  $('backup').addEventListener('click', function () {
    download(JSON.stringify(state, null, 2), 'cash-clock-backup-' + dayKey() + '.json', 'application/json');
  });
  $('restoreFile').addEventListener('change', function (e) {
    var f = e.target.files[0]; if (!f) return;
    var reader = new FileReader();
    reader.onload = function () {
      var s; try { s = normalize(JSON.parse(reader.result)); } catch (err) {}
      if (!s) { toast('That file is not a valid backup.'); return; }
      if (!confirm('Replace everything on this device with the backup?')) return;
      state = s; save(); renderAll(); toast('Backup restored.');
    };
    reader.readAsText(f);
    e.target.value = '';
  });
  $('wipe').addEventListener('click', function () {
    if (!confirm('Delete ALL timers and history stored on this device? This cannot be undone.')) return;
    try { localStorage.removeItem(KEY); } catch (err) {}
    state = defaultState(); save(); renderAll(); toast('All data deleted.');
  });

  // Another tab changed the data: pick it up.
  window.addEventListener('storage', function (e) {
    if (e.key === KEY && !document.querySelector('.time-input')) { state = load(); renderAll(); }
  });

  // ---------- CSV ----------
  function csvCell(v) {
    v = String(v);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; // keep spreadsheets from treating names as formulas
    return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function exportCsv() {
    var rows = [['Date', 'Task', 'Pay type', 'Rate', 'Tasks done', 'Time (h:mm:ss)', 'Hours', 'Earnings', 'Effective hourly']];
    var all = {};
    Object.keys(state.history).forEach(function (k) { all[k] = state.history[k].slice(); });
    state.tasks.forEach(function (t) {
      var ms = elapsed(t);
      if (ms > 0 || (t.mode === 'task' && t.count > 0)) {
        (all[state.dayKey] = all[state.dayKey] || []).push(t.mode === 'task'
          ? { name: t.name || 'Untitled', mode: 'task', perTask: t.perTask, count: t.count, ms: ms, earned: taskEarn(t, ms) }
          : { name: t.name || 'Untitled', rate: t.rate, ms: ms, earned: earn(ms, t.rate) });
      }
    });
    Object.keys(all).sort().forEach(function (k) {
      all[k].forEach(function (r) {
        var per = r.mode === 'task';
        var e = r.earned != null ? r.earned : earn(r.ms, r.rate);
        rows.push([k, r.name, per ? 'Per task' : 'Hourly', (+(per ? r.perTask : r.rate)).toFixed(2), per ? r.count : '',
          fmtTime(r.ms), (r.ms / HOUR).toFixed(4), e.toFixed(2), r.ms >= MIN ? (e / (r.ms / HOUR)).toFixed(2) : '']);
      });
    });
    if (rows.length === 1) { toast('Nothing to export yet. Start a timer first.'); return; }
    download(rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n'), 'cash-clock-' + dayKey() + '.csv', 'text/csv');
    if (window.track) window.track('export-csv', 'Exported CSV');
  }
  function download(text, name, type) {
    var blob = new Blob([text], { type: type + ';charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  // ---------- toast ----------
  var toastTimer;
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 3500);
  }

  function renderAll() { renderSettings(); renderTasks(); renderWeek(); }

  // ---------- collapsible sections: closed by default, remember the user's choice ----------
  ['weekFold', 'settingsFold'].forEach(function (id) {
    var el = $(id), k = 'cashclock.fold.' + id;
    try { if (localStorage.getItem(k) === 'open') el.open = true; } catch (e) {}
    el.addEventListener('toggle', function () {
      try { localStorage.setItem(k, el.open ? 'open' : 'closed'); } catch (e) {}
    });
  });

  // ---------- go ----------
  checkRollover();
  renderAll();
  setInterval(tick, 250);
  setInterval(function () { if (anyRunning()) renderWeek(); }, 5000);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && !document.querySelector('.time-input') &&
        !(document.activeElement && document.activeElement.closest && document.activeElement.closest('.task'))) {
      checkRollover(); renderAll();
    }
  });
})();
