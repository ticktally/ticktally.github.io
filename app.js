/* The cash clock itself. All data lives in this browser's localStorage. */
(function () {
  'use strict';
  var C = window.SITE_CONFIG || {};
  var esc = window.escapeHtml;
  var KEY = 'cashclock.state.v2';
  var OLD_KEY = 'cashclock.state.v1'; // read once to upgrade earlier visitors, then left alone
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
  // A timer stays open across days and visits until it is saved & reset. Its time is kept
  // per calendar day in t.log = { 'YYYY-MM-DD': { ms, count } }, so weekly totals stay right.
  // While running, the time since t.startedAt is added on top.
  var DEFAULT_PLATFORMS = C.defaultPlatforms || ['DA', 'HAI', 'micro1', 'Mercor'];

  function newTask(name, rate, platform) {
    return {
      id: uid(), name: name, platform: platform || '', rate: rate != null ? rate : (C.defaultRate || 20),
      mode: 'hourly', perTask: C.defaultPerTask || 2, log: {}, startedAt: null
    };
  }
  function isDay(v) { return /^2\d{3}-\d\d-\d\d$/.test(v || ''); }
  function cleanPlatforms(list) {
    var seen = {};
    return list.map(function (p) { return String(p).trim().slice(0, 24); }).filter(function (p) {
      var k = p.toLowerCase();
      if (!p || seen['$' + k]) return false;
      return (seen['$' + k] = true);
    });
  }
  function defaultSettings() {
    return { currency: C.defaultCurrency || '$', single: false, platforms: DEFAULT_PLATFORMS.slice() };
  }
  function defaultState() {
    return { v: 2, tasks: [newTask('Task 1')], history: {}, settings: defaultSettings() };
  }
  // Cleans saved data, and upgrades v1 data (one running total per timer, plus a shared day).
  function normalize(s) {
    if (!s || !Array.isArray(s.tasks)) return null;
    s.history = s.history && typeof s.history === 'object' ? s.history : {};
    s.settings = Object.assign(defaultSettings(), s.settings);
    s.settings.platforms = cleanPlatforms(Array.isArray(s.settings.platforms) ? s.settings.platforms : DEFAULT_PLATFORMS);
    Object.keys(s.history).forEach(function (k) {
      if (!Array.isArray(s.history[k])) { delete s.history[k]; return; }
      s.history[k].forEach(function (r) {
        r.sid = r.sid || uid(); r.platform = String(r.platform || ''); r.ms = +r.ms || 0;
        if (!isDay(r.done)) { delete r.done; delete r.on; } else if (!isDay(r.on)) r.on = k;
      });
    });
    s.tasks.forEach(function (t) {
      t.id = String(t.id || uid()).replace(/[^\w-]/g, '') || uid(); t.rate = +t.rate || 0;
      t.startedAt = t.startedAt ? +t.startedAt || null : null; t.name = String(t.name || '');
      t.platform = String(t.platform || '');
      t.mode = t.mode === 'task' ? 'task' : 'hourly';
      t.perTask = t.perTask != null ? +t.perTask || 0 : (C.defaultPerTask || 2);
      if (!t.log || typeof t.log !== 'object') {
        t.log = {};
        if (+t.baseMs > 0 || +t.count > 0) t.log[s.dayKey || dayKey()] = { ms: t.baseMs, count: t.count };
      }
      Object.keys(t.log).forEach(function (k) {
        var c = t.log[k] || {};
        t.log[k] = { ms: Math.max(0, +c.ms || 0), count: Math.max(0, parseInt(c.count, 10) || 0) };
      });
      delete t.baseMs; delete t.count;
    });
    delete s.dayKey; s.v = 2;
    return s;
  }
  function load() {
    var keys = [KEY, OLD_KEY];
    for (var i = 0; i < keys.length; i++) {
      try { var s = normalize(JSON.parse(localStorage.getItem(keys[i]))); if (s) return s; } catch (e) {}
    }
    return defaultState();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { toast('Could not save. Your browser may be blocking storage.'); }
  }
  var state = load();

  // The timer's per-day log including the part still running, split at midnight.
  function liveLog(t, now) {
    var out = {};
    Object.keys(t.log).forEach(function (k) { out[k] = { ms: t.log[k].ms, count: t.log[k].count }; });
    var a = t.startedAt, b = now || Date.now();
    while (a && a < b) {
      var d = new Date(a), end = Math.min(b, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime()), k = dayKey(d);
      out[k] = out[k] || { ms: 0, count: 0 };
      out[k].ms += end - a;
      a = end;
    }
    return out;
  }
  function sumLog(log) {
    return Object.keys(log).reduce(function (r, k) { r.ms += log[k].ms; r.count += log[k].count; return r; }, { ms: 0, count: 0 });
  }
  function total(t, now) { return sumLog(liveLog(t, now)); }
  function elapsed(t) { return total(t).ms; }
  function bank(t) {
    if (!t.startedAt) return;
    var now = Date.now();
    t.log = liveLog(t, now); t.startedAt = now;
  }
  // Change a timer's total time or task count. Additions count toward today;
  // removals come off the most recent day first.
  function setTotal(t, field, value) {
    bank(t);
    var delta = Math.max(0, Math.round(value)) - sumLog(t.log)[field];
    if (delta > 0) {
      var k = dayKey();
      t.log[k] = t.log[k] || { ms: 0, count: 0 };
      t.log[k][field] += delta;
    } else {
      Object.keys(t.log).sort().reverse().forEach(function (day) {
        var cut = Math.min(-delta, t.log[day][field]);
        t.log[day][field] -= cut; delta += cut;
      });
    }
  }

  // What a timer (or one day of it) has earned: hourly = time × rate; per-task = tasks done × pay per task.
  function taskEarn(t, c) { return t.mode === 'task' ? c.count * t.perTask : earn(c.ms, t.rate); }
  function hasWork(t, c) { return c.ms > 0 || (t.mode === 'task' && c.count > 0); }
  function effHourly(t, c) { return c.ms >= MIN && c.count > 0 ? taskEarn(t, c) / (c.ms / HOUR) : null; }

  function startTask(t) {
    if (state.settings.single) state.tasks.forEach(function (o) { if (o !== t) stopTask(o); });
    if (!t.startedAt) t.startedAt = Date.now();
  }
  function stopTask(t) { bank(t); t.startedAt = null; }
  function anyRunning() { return state.tasks.some(function (t) { return t.startedAt; }); }
  function findTask(id) { return state.tasks.filter(function (t) { return t.id === id; })[0]; }

  // One finished-work row per day, the shape kept in history and exported to CSV.
  function logRows(t, log, sid) {
    return Object.keys(log).filter(function (k) { return hasWork(t, log[k]); }).map(function (k) {
      return { day: k, row: {
        sid: sid, tid: t.id, name: t.name || 'Untitled', platform: t.platform, mode: t.mode,
        rate: t.rate, perTask: t.perTask, count: log[k].count, ms: log[k].ms, earned: taskEarn(t, log[k])
      } };
    });
  }
  // Save a timer's work to history and set it back to zero (name, platform and rate are kept).
  // Returns the id of the saved entry, or null if there was nothing to save.
  function archiveTask(t) {
    stopTask(t);
    var sid = uid(), rows = logRows(t, t.log, sid);
    rows.forEach(function (x) { (state.history[x.day] = state.history[x.day] || []).push(x.row); });
    t.log = {};
    return rows.length ? sid : null;
  }
  // Mark a saved entry completed on a date. Work can't come after completion, so any later
  // days count on the completion date. r.on remembers the real day, so this can be undone.
  function setDone(sid, date) {
    var rows = [];
    Object.keys(state.history).forEach(function (k) {
      state.history[k] = state.history[k].filter(function (r) {
        if (r.sid !== sid) return true;
        r.on = r.on || k; r.done = date;
        rows.push(r);
        return false;
      });
      if (!state.history[k].length) delete state.history[k];
    });
    rows.forEach(function (r) {
      var k = r.on > date ? date : r.on;
      (state.history[k] = state.history[k] || []).push(r);
    });
  }
  // Put a saved timer back on the page so it can be continued or corrected.
  function reopen(sid) {
    var log = {}, src = null;
    Object.keys(state.history).forEach(function (k) {
      state.history[k] = state.history[k].filter(function (r) {
        if (r.sid !== sid) return true;
        src = r;
        log[k] = log[k] || { ms: 0, count: 0 };
        log[k].ms += r.ms; log[k].count += r.count || 0;
        return false;
      });
      if (!state.history[k].length) delete state.history[k];
    });
    if (!src) return null;
    var t = state.tasks.filter(function (x) {
      return !x.startedAt && !hasWork(x, total(x)) && (src.tid ? x.id === src.tid : x.name === src.name);
    })[0];
    if (!t) { t = newTask(''); state.tasks.push(t); }
    t.name = src.name; t.platform = src.platform; t.mode = src.mode === 'task' ? 'task' : 'hourly';
    if (src.rate != null) t.rate = +src.rate || 0;
    if (src.perTask != null) t.perTask = +src.perTask || 0;
    t.log = log;
    return t;
  }

  function niceDate(k, opts) {
    return keyToDate(k).toLocaleDateString(undefined, opts || { weekday: 'short', month: 'short', day: 'numeric' });
  }

  // ---------- rendering ----------
  var tasksEl = $('tasks');

  function platformOptions(sel) {
    var list = state.settings.platforms.slice();
    if (sel && list.indexOf(sel) < 0) list.push(sel);
    return '<option value="">No platform</option>' + list.map(function (p) {
      return '<option value="' + esc(p) + '"' + (p === sel ? ' selected' : '') + '>' + esc(p) + '</option>';
    }).join('') + '<option value="+">+ Add platform…</option>';
  }

  function taskHtml(t) {
    var run = !!t.startedAt, per = t.mode === 'task';
    return '<article class="task' + (run ? ' running' : '') + '" data-id="' + t.id + '">' +
      '<div class="task-head">' +
        '<input class="task-name" value="' + esc(t.name) + '" placeholder="Name this task" maxlength="60" aria-label="Task name">' +
        '<button class="icon-btn" data-act="reset" title="Save and reset to zero" aria-label="Save and reset timer">&#8634;</button>' +
        '<button class="icon-btn" data-act="delete" title="Delete task" aria-label="Delete task">&times;</button>' +
      '</div>' +
      '<select class="task-plat" aria-label="Platform">' + platformOptions(t.platform) + '</select>' +
      '<div class="money" aria-label="Earned"><span class="m-main"></span><span class="m-sub"></span></div>' +
      '<button class="time" data-act="edit" title="Click to type an exact time"></button>' +
      '<div class="carry"></div>' +
      '<div class="adjust">' +
        ['-15', '-5', '-1', '+1', '+5', '+15'].map(function (d) {
          return '<button data-act="adj" data-min="' + d + '" aria-label="' + (d[0] === '+' ? 'Add ' : 'Remove ') + d.slice(1) + ' minutes">' + d.replace('-', '&minus;') + 'm</button>';
        }).join('') +
      '</div>' +
      (per
        ? '<div class="counter">' +
            '<button data-act="cnt" data-d="-1" aria-label="Remove one finished task">&minus;1</button>' +
            '<label class="cnt-label"><input type="number" class="task-count" min="0" step="1" inputmode="numeric" value="' + total(t).count + '" aria-label="Tasks finished"> tasks done</label>' +
            '<button data-act="cnt" data-d="1" class="cnt-add" aria-label="Add one finished task">+1 task</button>' +
          '</div>' +
          '<div class="eff" aria-live="off"></div>'
        : '') +
      '<div class="task-foot">' +
        '<label class="rate">' + esc(cur()) + '<input type="number" class="task-rate" min="0" step="0.01" inputmode="decimal" value="' + (per ? t.perTask : t.rate) + '" aria-label="' + (per ? 'Pay per task' : 'Hourly rate') + '">' +
          '<select class="task-mode" aria-label="Pay type"><option value="hourly"' + (per ? '' : ' selected') + '>/hr</option><option value="task"' + (per ? ' selected' : '') + '>/task</option></select></label>' +
        '<button class="go" data-act="toggle">' + (run ? 'Pause' : 'Start') + '</button>' +
      '</div>' +
      '<button class="btn done-btn" data-act="complete">&#10003; Complete</button>' +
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
    $('platforms').value = state.settings.platforms.join(', ');
  }

  function tick() {
    var now = Date.now(), today = dayKey();
    state.tasks.forEach(function (t) {
      var card = tasksEl.querySelector('[data-id="' + t.id + '"]');
      if (!card) return;
      var log = liveLog(t, now), c = sumLog(log), e = taskEarn(t, c);
      card.querySelector('.m-main').textContent = money(e);
      card.querySelector('.m-sub').textContent = subCents(e);
      var tb = card.querySelector('button.time');
      if (tb) tb.textContent = fmtTime(c.ms);
      var earlier = c.ms - (log[today] ? log[today].ms : 0);
      card.querySelector('.carry').textContent = earlier >= MIN ? 'Includes ' + fmtShort(earlier) + ' from earlier days' : '';
      var eff = card.querySelector('.eff');
      if (eff) {
        var h = effHourly(t, c);
        eff.innerHTML = h == null
          ? 'Start the timer and tap <b>+1 task</b> after each one to see your hourly rate.'
          : '&asymp; <b>' + money(h) + '/hr</b> effective · ' + fmtPer(c.ms / c.count) + ' per task';
      }
    });

    var day = weekData(0, now).days.filter(function (x) { return x.k === today; })[0];
    $('sumEarn').textContent = money(day.earn);
    $('sumTime').textContent = fmtTime(day.ms);
    $('sumAvg').textContent = day.ms > 0 ? money(day.earn / (day.ms / HOUR)) + '/hr avg' : '';
    var running = state.tasks.filter(function (t) { return t.startedAt; }).length;
    $('runningNote').textContent = running ? running + ' running' : 'All paused';
    $('runningNote').classList.toggle('live', !!running);
    document.title = running ? money(day.earn) + ' · ' + (C.siteName || BASE_TITLE) : BASE_TITLE;
  }

  // ---------- weekly totals ----------
  var weekOffset = 0;
  var platFilter = null; // null = every platform, '' = timers without one
  function mondayOf(d) {
    var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return x;
  }
  function rowEarn(r) { return r.earned != null ? +r.earned || 0 : earn(r.ms, r.rate); }
  function platName(p) { return p || 'No platform'; }

  // Everything worked in one Monday–Sunday week: per day, per platform and overall.
  function weekData(offset, now) {
    var start = mondayOf(new Date());
    start.setDate(start.getDate() + offset * 7);
    var logs = state.tasks.map(function (t) { return liveLog(t, now); });
    var w = { start: start, days: [], plats: new Map(), ms: 0, earn: 0 };
    function add(day, p, ms, e) {
      if (!w.plats.has(p)) w.plats.set(p, { ms: 0, earn: 0 });
      [w, w.plats.get(p), day].forEach(function (x) { x.ms += ms; x.earn += e; });
    }
    for (var i = 0; i < 7; i++) {
      var d = new Date(start); d.setDate(start.getDate() + i);
      var day = { k: dayKey(d), ms: 0, earn: 0 };
      (state.history[day.k] || []).forEach(function (r) { add(day, r.platform, r.ms, rowEarn(r)); });
      state.tasks.forEach(function (t, n) {
        var c = logs[n][day.k];
        if (c && hasWork(t, c)) add(day, t.platform, c.ms, taskEarn(t, c));
      });
      w.days.push(day);
    }
    return w;
  }

  // The week's total bar, then a bar per platform (its share of the week). Tapping one
  // filters the timers below. Rebuilt only when the list of platforms changes, so a live
  // update never swallows a click.
  function renderPlats(w) {
    var el = $('weekPlats'), order = state.settings.platforms, keys = order.slice();
    w.plats.forEach(function (v, p) { if (keys.indexOf(p) < 0) keys.push(p); });
    if (platFilter !== null && keys.indexOf(platFilter) < 0) platFilter = null;
    function rank(p) { var i = order.indexOf(p); return p === '' ? 1e6 : i < 0 ? 1e5 : i; }
    keys.sort(function (a, b) { return rank(a) - rank(b) || (a < b ? -1 : 1); });
    var sig = JSON.stringify(keys);
    if (el._sig !== sig) {
      el._sig = sig; el._keys = [null].concat(keys);
      el.innerHTML = el._keys.map(function (p, i) {
        return '<button class="plat' + (p === null ? ' plat-total' : '') + '" data-i="' + i + '"><span class="p-name">' +
          (p === null ? 'Week total' : esc(platName(p))) +
          '</span><span class="wbar"><i></i></span><span class="wtime"></span><span class="wearn"></span></button>';
      }).join('');
    }
    el._keys.forEach(function (p, i) {
      var b = el.children[i], v = p === null ? w : (w.plats.get(p) || { ms: 0, earn: 0 });
      b.setAttribute('aria-pressed', String(platFilter === p));
      b.querySelector('i').style.width = (v.earn > 0 ? Math.max(2, v.earn / w.earn * 100) : 0) + '%';
      b.querySelector('.wtime').textContent = v.ms ? fmtShort(v.ms) : '–';
      b.querySelector('.wearn').textContent = money(v.earn);
    });
  }
  $('weekPlats').addEventListener('click', function (e) {
    var b = e.target.closest('.plat');
    if (!b) return;
    var p = this._keys[+b.getAttribute('data-i')];
    platFilter = platFilter === p ? null : p;
    renderWeek();
  });

  function renderWeek() {
    var w = weekData(weekOffset);
    renderPlats(w);
    var end = new Date(w.start); end.setDate(w.start.getDate() + 6);
    var range = w.start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' – ' + end.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    $('weekLabel').textContent = (weekOffset === 0 ? 'This week' : weekOffset === -1 ? 'Last week' : 'Week of ' + range);
    $('weekRange').textContent = range;
    $('weekNext').disabled = weekOffset >= 0;
    $('weekTotal').innerHTML = '<strong>' + money(w.earn) + '</strong> · ' + fmtShort(w.ms);
    renderSaved(w);
  }

  function setHtml(el, html) { if (el._html !== html) { el._html = html; el.innerHTML = html; } }
  function editingDate() { var a = document.activeElement; return !!(a && a.classList.contains('done-date')); }

  // Two lists for the week on show: timers saved with the reset button (by day worked), and
  // completed tasks (by completion date, with the whole task's time and pay).
  function renderSaved(w) {
    if (editingDate()) return; // don't pull the date field out from under someone typing
    var by = {}, saved = [], done = [], a = w.days[0].k, z = w.days[6].k;
    Object.keys(state.history).sort().forEach(function (k) {
      state.history[k].forEach(function (r) {
        if (platFilter !== null && r.platform !== platFilter) return;
        var at = r.done || k;
        if (at < a || at > z) return;
        if (!by[r.sid]) { by[r.sid] = { sid: r.sid, r: r, first: k, last: k, ms: 0, earn: 0 }; (r.done ? done : saved).push(by[r.sid]); }
        var g = by[r.sid]; g.last = k; g.ms += r.ms; g.earn += rowEarn(r);
      });
    });
    function row(g) {
      var name = esc(g.r.name), sid = esc(g.sid);
      return '<div class="srow" data-sid="' + sid + '"><span class="s-main"><strong>' + name + '</strong><span class="muted small">' +
        (g.r.platform ? esc(g.r.platform) + ' · ' : '') +
        (g.r.done ? '' : niceDate(g.first) + (g.last !== g.first ? ' – ' + niceDate(g.last) : '') + ' · ') +
        fmtShort(g.ms) + ' · ' + money(g.earn) + '</span></span><span class="s-acts">' +
        (g.r.done
          ? '<label class="small muted">Completed <input type="date" class="done-date" min="2000-01-01" max="' + dayKey() + '" value="' + g.r.done + '" aria-label="Completion date for ' + name + '"></label>'
          : '<button class="btn" data-sact="complete" aria-label="Complete ' + name + '">&#10003; Complete</button>') +
        '<button class="btn" data-sact="reopen" aria-label="Reopen ' + name + '">Reopen</button></span></div>';
    }
    var suffix = platFilter === null ? '' : ' · ' + platName(platFilter);
    done.sort(function (x, y) { return x.r.done < y.r.done ? 1 : x.r.done > y.r.done ? -1 : 0; });
    $('savedBox').hidden = !saved.length;
    $('savedTitle').textContent = 'Saved timers' + suffix;
    setHtml($('savedRows'), saved.reverse().map(row).join(''));
    $('doneFold').hidden = !done.length;
    $('doneTitle').textContent = 'Completed (' + done.length + ')' + suffix;
    setHtml($('doneRows'), done.map(row).join(''));
  }
  var DONE_MSG = 'Completed. To change the date, open "This week", then "Completed".';
  ['savedRows', 'doneRows'].forEach(function (id) {
    $(id).addEventListener('click', function (e) {
      var b = e.target.closest('[data-sact]');
      if (!b) return;
      var sid = b.closest('.srow').getAttribute('data-sid');
      if (b.getAttribute('data-sact') === 'complete') {
        setDone(sid, dayKey());
        save(); tick(); renderWeek(); toast(DONE_MSG);
        return;
      }
      var t = reopen(sid);
      if (!t) return;
      save(); renderTasks(); renderWeek();
      tasksEl.querySelector('[data-id="' + t.id + '"]').scrollIntoView({ block: 'center' });
      toast('Reopened. Press Start to pick up where you left off.');
    });
  });
  $('doneRows').addEventListener('change', function (e) {
    if (!e.target.classList.contains('done-date')) return;
    var v = e.target.value;
    if (!isDay(v) || v > dayKey()) return; // half-typed or in the future
    setDone(e.target.closest('.srow').getAttribute('data-sid'), v);
    save(); tick(); renderWeek();
    toast('Completion date set to ' + niceDate(v) + '.');
  });
  // Re-sort once the date field is left. The short wait lets a click on a nearby button land first.
  $('doneRows').addEventListener('focusout', function () { setTimeout(renderWeek, 300); });

  // ---------- inline time editor ----------
  function openTimeEditor(card, t) {
    var btn = card.querySelector('.time');
    var input = document.createElement('input');
    input.className = 'time time-input';
    var before = input.value = fmtTime(elapsed(t));
    input.setAttribute('aria-label', 'Type a time, e.g. 1:30:00, 90 or 1h 30m');
    btn.replaceWith(input);
    input.focus(); input.select();
    var done = false;
    function finish(commit) {
      if (done) return; done = true;
      if (commit) {
        var ms = parseTime(input.value);
        if (ms == null) toast('Try a format like 1:30:00, 1:30, 90 (minutes) or 1h 15m.');
        else { if (input.value !== before) setTotal(t, 'ms', ms); save(); }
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
      var t = newTask('', last ? last.rate : null, last ? last.platform : '');
      state.tasks.push(t); save(); renderTasks(); renderWeek();
      var inp = tasksEl.querySelector('[data-id="' + t.id + '"] .task-name');
      if (inp) inp.focus();
      return;
    }
    var card = b.closest('.task'), task = card && findTask(card.getAttribute('data-id'));
    if (!task) return;
    if (act === 'toggle') { task.startedAt ? stopTask(task) : startTask(task); }
    else if (act === 'adj') { setTotal(task, 'ms', elapsed(task) + parseInt(b.getAttribute('data-min'), 10) * MIN); }
    else if (act === 'edit') { openTimeEditor(card, task); return; }
    else if (act === 'cnt') { setTotal(task, 'count', total(task).count + parseInt(b.getAttribute('data-d'), 10)); }
    else if (act === 'complete') {
      if (!hasWork(task, total(task))) { toast('Nothing tracked on this timer yet. Use × to remove it.'); return; }
      setDone(archiveTask(task), dayKey());
      state.tasks = state.tasks.filter(function (x) { return x !== task; });
      toast(DONE_MSG);
    }
    else if (act === 'reset' || act === 'delete') {
      var c = total(task), label = '"' + (task.name || 'this task') + '"';
      var sum = fmtTime(c.ms) + ' (' + money(taskEarn(task, c)) + ')';
      if (hasWork(task, c) && !confirm(act === 'reset'
        ? 'Save ' + label + ' and reset it to zero?\n\n' + sum + ' stays in your weekly totals.'
        : 'Remove ' + label + ' from your timers?\n\n' + sum + ' stays in your weekly totals. To leave it out of your totals, cancel and set it to 0 first.')) return;
      if (archiveTask(task)) toast('Saved. You can reopen it under "This week".');
      if (act === 'delete') state.tasks = state.tasks.filter(function (x) { return x !== task; });
    }
    save(); renderTasks(); renderWeek();
  });

  tasksEl.addEventListener('input', function (e) {
    var card = e.target.closest('.task'), task = card && findTask(card.getAttribute('data-id'));
    if (!task) return;
    var cl = e.target.classList, v = Math.max(0, parseFloat(e.target.value) || 0);
    if (cl.contains('task-name')) task.name = e.target.value;
    else if (cl.contains('task-rate')) { if (task.mode === 'task') task.perTask = v; else task.rate = v; }
    else if (cl.contains('task-count')) setTotal(task, 'count', Math.floor(v));
    else return;
    save(); tick(); renderWeek();
  });

  tasksEl.addEventListener('change', function (e) {
    var card = e.target.closest('.task'), task = card && findTask(card.getAttribute('data-id'));
    if (!task) return;
    if (e.target.classList.contains('task-plat')) {
      var p = e.target.value;
      if (p === '+') {
        p = cleanPlatforms([prompt('Platform name:') || ''])[0];
        if (p) {
          var same = state.settings.platforms.filter(function (x) { return x.toLowerCase() === p.toLowerCase(); })[0];
          if (same) p = same; else state.settings.platforms.push(p);
        } else p = task.platform;
      }
      task.platform = p;
      save(); renderAll();
      return;
    }
    if (!e.target.classList.contains('task-mode')) return;
    task.mode = e.target.value === 'task' ? 'task' : 'hourly';
    save(); renderTasks(); renderWeek();
    if (task.mode === 'task') toast('Pay per task: tap +1 task after each one and watch your effective hourly rate.');
  });

  $('resetAll').addEventListener('click', function () {
    if (!state.tasks.some(function (t) { return hasWork(t, total(t)); })) { toast('All timers are already at zero.'); return; }
    if (!confirm('Save and reset every timer?\n\nAll timers stop and go back to zero. Their time and pay stay in your weekly totals, and names, platforms and rates are kept.')) return;
    state.tasks.forEach(archiveTask);
    save(); renderTasks(); renderWeek();
    toast('Saved. Every timer is back to zero.');
  });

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

  $('platforms').addEventListener('change', function (e) {
    state.settings.platforms = cleanPlatforms(e.target.value.split(','));
    save(); renderAll();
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
    try { localStorage.removeItem(KEY); localStorage.removeItem(OLD_KEY); } catch (err) {}
    platFilter = null; state = defaultState(); save(); renderAll(); toast('All data deleted.');
  });

  // Another tab changed the data: pick it up.
  window.addEventListener('storage', function (e) {
    if (e.key === KEY && !document.querySelector('.time-input') && !editingDate()) { state = load(); renderAll(); }
  });

  // ---------- CSV ----------
  function csvCell(v) {
    v = String(v);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; // keep spreadsheets from treating names as formulas
    return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function exportCsv() {
    var rows = [['Date', 'Platform', 'Task', 'Pay type', 'Rate', 'Tasks done', 'Time (h:mm:ss)', 'Hours', 'Earnings', 'Effective hourly', 'Completed']];
    var all = {};
    Object.keys(state.history).forEach(function (k) { all[k] = state.history[k].slice(); });
    state.tasks.forEach(function (t) {
      logRows(t, liveLog(t)).forEach(function (x) { (all[x.day] = all[x.day] || []).push(x.row); });
    });
    Object.keys(all).sort().forEach(function (k) {
      all[k].forEach(function (r) {
        var per = r.mode === 'task';
        var e = rowEarn(r);
        rows.push([k, r.platform, r.name, per ? 'Per task' : 'Hourly', (+(per ? r.perTask : r.rate)).toFixed(2), per ? r.count : '',
          fmtTime(r.ms), (r.ms / HOUR).toFixed(4), e.toFixed(2), r.ms >= MIN ? (e / (r.ms / HOUR)).toFixed(2) : '', r.done || '']);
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
  ['weekFold', 'settingsFold', 'doneFold'].forEach(function (id) {
    var el = $(id), k = 'cashclock.fold.' + id;
    try { if (localStorage.getItem(k) === 'open') el.open = true; } catch (e) {}
    el.addEventListener('toggle', function () {
      try { localStorage.setItem(k, el.open ? 'open' : 'closed'); } catch (e) {}
    });
  });

  // ---------- go ----------
  save(); // keep upgraded data
  renderAll();
  setInterval(tick, 250);
  setInterval(function () { if (anyRunning()) renderWeek(); }, 1000);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && !document.querySelector('.time-input') &&
        !(document.activeElement && document.activeElement.closest && document.activeElement.closest('.task'))) {
      renderAll();
    }
  });
})();
