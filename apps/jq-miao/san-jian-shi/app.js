(function () {
  'use strict';

  var hasData = !!(window.Pocket && window.Pocket.data);
  var LS_KEY = 'three-things.tasks.v1';
  var SLOT_TEXT = { 1: '写下最重要的一件事', 2: '第二件重要的事', 3: '第三件重要的事' };
  var WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  var tasks = [];
  var importantMode = false;
  var toastTimer = 0;

  var el = {};

  function $(id) { return document.getElementById(id); }

  function normalize(rec) {
    return {
      id: rec.id,
      revision: rec.revision,
      title: typeof rec.title === 'string' ? rec.title : '',
      done: !!rec.done,
      important: !!rec.important,
      order: typeof rec.order === 'number' ? rec.order : 0,
      createdAt: rec.createdAt || ''
    };
  }

  /* ---------- local fallback storage ---------- */
  function lsRead() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      var list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }
  function lsWrite() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(tasks)); } catch (e) {}
  }

  /* ---------- data layer ---------- */
  async function loadTasks() {
    if (hasData) {
      var res = await Pocket.data.query('Task', {
        orderBy: { field: 'createdAt', direction: 'asc' },
        limit: 200
      });
      tasks = res.items.map(normalize);
    } else {
      tasks = lsRead().map(normalize);
    }
  }

  async function createTask(title, important) {
    var order = nextOrder(important);
    if (hasData) {
      var rec = await Pocket.data.create('Task', {
        title: title, done: false, important: important, order: order
      });
      tasks.push(normalize(rec));
    } else {
      tasks.push({
        id: 'local-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
        title: title, done: false, important: important, order: order,
        createdAt: new Date().toISOString()
      });
      lsWrite();
    }
  }

  async function savePatch(task, patch) {
    var prev = {};
    for (var k in patch) prev[k] = task[k];
    Object.assign(task, patch);
    try {
      if (hasData) {
        var rec = await Pocket.data.update('Task', task.id, patch, { expectedRevision: task.revision });
        if (rec && rec.revision !== undefined) task.revision = rec.revision;
      } else {
        lsWrite();
      }
      return true;
    } catch (err) {
      for (var key in prev) task[key] = prev[key];
      return false;
    }
  }

  async function deleteTask(task) {
    try {
      if (hasData) await Pocket.data.remove('Task', task.id, { expectedRevision: task.revision });
      tasks = tasks.filter(function (t) { return t.id !== task.id; });
      if (!hasData) lsWrite();
      render();
    } catch (err) {
      toast('删除失败，请重试');
    }
  }

  /* ---------- helpers ---------- */
  function importantTasks() {
    return tasks
      .filter(function (t) { return t.important; })
      .sort(function (a, b) { return (a.order - b.order) || compareCreated(a, b); });
  }
  function otherTasks() {
    return tasks
      .filter(function (t) { return !t.important; })
      .sort(compareCreated);
  }
  function compareCreated(a, b) {
    return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0;
  }
  function nextOrder(important) {
    var max = 0;
    tasks.forEach(function (t) {
      if (t.important === important && typeof t.order === 'number' && t.order > max) max = t.order;
    });
    return max + 1;
  }
  function importantCount() {
    return tasks.filter(function (t) { return t.important; }).length;
  }

  /* ---------- toast ---------- */
  function toast(msg) {
    if (!el.toast) return;
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, 1900);
  }

  /* ---------- actions ---------- */
  async function toggleDone(task) {
    var ok = await savePatch(task, { done: !task.done });
    if (!ok) { toast('保存失败，请重试'); return; }
    render();
  }

  async function toggleImportant(task) {
    if (!task.important) {
      if (importantCount() >= 3) { toast('三件事已经满了，先移出一件吧'); return; }
      var ok = await savePatch(task, { important: true, order: nextOrder(true) });
      if (!ok) { toast('保存失败，请重试'); return; }
    } else {
      var ok2 = await savePatch(task, { important: false, order: 0 });
      if (!ok2) { toast('保存失败，请重试'); return; }
    }
    render();
  }

  function setImportantMode(on) {
    importantMode = !!on;
    el.starToggle.classList.toggle('on', importantMode);
    el.starToggle.setAttribute('aria-pressed', String(importantMode));
    el.input.placeholder = importantMode ? '写下最重要的一件事…' : '添加待办…';
  }

  async function onSubmit(e) {
    e.preventDefault();
    var title = el.input.value.trim();
    if (!title) { toast('先写点什么吧'); el.input.focus(); return; }
    if (importantMode && importantCount() >= 3) { toast('三件事已经满了，先移出一件吧'); return; }
    var important = importantMode;
    el.input.disabled = true;
    try {
      await createTask(title, important);
      el.input.value = '';
      setImportantMode(false);
      render();
    } catch (err) {
      toast('添加失败，请重试');
    }
    el.input.disabled = false;
  }

  /* ---------- rendering ---------- */
  function buildRow(task) {
    var li = document.createElement('li');
    li.className = 'row' + (task.done ? ' done' : '') + (task.important ? ' important' : '');

    var check = document.createElement('button');
    check.type = 'button';
    check.className = 'check';
    check.setAttribute('aria-label', task.done ? '标记为未完成' : '标记为完成');
    check.setAttribute('aria-pressed', String(task.done));
    check.innerHTML = '<i class="ic ic-check"></i>';
    check.addEventListener('click', function () { toggleDone(task); });

    var title = document.createElement('span');
    title.className = 'title';
    title.textContent = task.title;
    title.addEventListener('click', function () { toggleDone(task); });

    var star = document.createElement('button');
    star.type = 'button';
    star.className = 'icon-btn star' + (task.important ? ' on' : '');
    star.setAttribute('aria-label', task.important ? '移出最重要的三件事' : '设为最重要的事');
    star.setAttribute('aria-pressed', String(task.important));
    star.innerHTML = '<i class="ic ic-star"></i>';
    star.addEventListener('click', function () { toggleImportant(task); });

    var del = document.createElement('button');
    del.type = 'button';
    del.className = 'icon-btn del';
    del.setAttribute('aria-label', '删除');
    del.innerHTML = '<i class="ic ic-trash"></i>';
    del.addEventListener('click', function () { deleteTask(task); });

    li.appendChild(check);
    li.appendChild(title);
    li.appendChild(star);
    li.appendChild(del);
    return li;
  }

  function buildSlot(n) {
    var li = document.createElement('li');
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'slot';
    btn.innerHTML = '<i class="ic ic-plus"></i>';
    var label = document.createElement('span');
    label.textContent = SLOT_TEXT[n] || '添加重要的事';
    btn.appendChild(label);
    btn.addEventListener('click', function () {
      setImportantMode(true);
      el.input.focus();
    });
    li.appendChild(btn);
    return li;
  }

  function renderTop3() {
    var list = importantTasks();
    el.top3List.textContent = '';
    list.forEach(function (t) { el.top3List.appendChild(buildRow(t)); });
    for (var i = list.length; i < 3; i++) {
      el.top3List.appendChild(buildSlot(i + 1));
    }
  }

  function renderOthers() {
    var list = otherTasks();
    el.otherList.textContent = '';
    list.forEach(function (t) { el.otherList.appendChild(buildRow(t)); });
    el.otherCount.textContent = list.length ? String(list.length) : '';
    el.emptyOthers.style.display = list.length ? 'none' : '';
  }

  function renderProgress() {
    var total = tasks.length;
    var done = tasks.filter(function (t) { return t.done; }).length;
    el.progress.textContent = total ? '已完成 ' + done + ' / ' + total : '今天开始吧';
  }

  function renderDate() {
    var d = new Date();
    el.dateLine.textContent = (d.getMonth() + 1) + '月' + d.getDate() + '日 · ' + WEEK[d.getDay()];
  }

  function render() {
    renderTop3();
    renderOthers();
    renderProgress();
  }

  /* ---------- init ---------- */
  async function init() {
    el.top3List = $('top3List');
    el.otherList = $('otherList');
    el.otherCount = $('otherCount');
    el.emptyOthers = $('emptyOthers');
    el.input = $('input');
    el.composer = $('composer');
    el.starToggle = $('starToggle');
    el.progress = $('progress');
    el.dateLine = $('dateLine');
    el.toast = $('toast');

    renderDate();
    setImportantMode(false);
    render();

    el.composer.addEventListener('submit', onSubmit);
    el.starToggle.addEventListener('click', function () {
      setImportantMode(!importantMode);
      if (importantMode) el.input.focus();
    });

    try {
      await loadTasks();
    } catch (err) {
      toast('读取待办失败，请稍后重试');
    }
    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
