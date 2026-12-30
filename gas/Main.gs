/**
 * 5/6  批处理入口、扫描游标、去重与恢复、触发器。
 * 公开入口没有文件写入参数，来源永远来自索引与本人 Drive。
 */
function scanSources() { return runLibrary_('scan', 'manual'); }
function previewSource(docId) { return runLibrary_('inspect', 'web', String(docId || '')); }
function revisePreview(noteId) { return runLibrary_('revise', 'web', String(noteId || '')); }
function runPreviewBatch() { return runLibrary_('preview', 'web'); }
function runArchiveBatch() { return runLibrary_('archive', 'web'); }
function retryFailedBatch() { return runLibrary_('retry', 'web'); }
function approvePreview(noteId) { return runLibrary_('approve', 'web', String(noteId || '')); }

// 编辑器手工执行时不传任何参数，默认只预览。正式运行可直接选择 runArchiveBatch。
function runBatch(dryRun) { return runLibrary_(dryRun === false ? 'archive' : 'preview', 'manual'); }

function dailyJob() {
  const mode = config_().autoMode;
  if (mode !== 'off') return runLibrary_(mode, 'daily');
}

function removeDailyTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (trigger.getHandlerFunction() === 'dailyJob') ScriptApp.deleteTrigger(trigger);
  });
}

function installDailyTrigger() {
  const cfg = config_();
  if (!cfg.ready) throw new Error('请先运行 setupLibrary。');
  removeDailyTrigger();
  if (cfg.autoMode === 'off') { console.log('每日整理已关闭。'); return; }
  ScriptApp.newTrigger('dailyJob').timeBased().atHour(cfg.hour).everyDays(1).inTimezone(cfg.timezone).create();
  console.log('已设置每日单批任务，时区 ' + cfg.timezone + '，时段 ' + cfg.hour + ' 点。');
}

function requireTime_(ctx, seconds) {
  if (Date.now() + seconds * 1000 >= ctx.deadline) throw problem_('到达时间预算，已保存进度。', 'defer');
}

function status_(ctx, label, finished) {
  const log = ctx.log;
  const value = {
    running: !finished, started: ctx.started, mode: log.run_mode, label: label,
    done: log.done_count, duplicates: log.duplicate_count, preview: log.preview_count,
    processed: log.processed_count, failures: log.error_count, calls: log.llm_calls,
    scanned: log.scanned_count, added: log.added_count, updated: Date.now()
  };
  // 进度快照不是恢复依据，写入配额耗尽时不能破坏正文事务。
  try { properties_().setProperty('RUN_STATE', JSON.stringify(value)); } catch (ignored) {}
}

function runState_() {
  try {
    const state = JSON.parse(properties_().getProperty('RUN_STATE') || '{}');
    if (state.running && Date.now() - state.started > 380000) {
      state.running = false;
      state.label = '上次执行未正常结束，可再次运行以续传。';
    }
    return state;
  } catch (ignored) { return {}; }
}

function prepareContext_(ctx) {
  const db = ctx.db;
  const cfg = ctx.cfg;
  ctx.root = rootFolder_(cfg);
  ctx.email = ownerEmail_();
  const indexFile = DriveApp.getFileById(cfg.sheetId);
  if (!mine_(indexFile, ctx.email) || indexFile.isTrashed() || !hasParent_(indexFile, cfg.rootId)) {
    throw problem_('索引表不在归档根目录或已不可用。', 'fatal');
  }
  ctx.parentCache = Object.create(null);
  ctx.folders = Object.create(null);
  ctx.outputs = Object.create(null);
  ctx.markers = Object.create(null);
  ctx.rows = rows_(db, 'Index');
  ctx.byDoc = keyed_(ctx.rows, 'doc_id');
  const notes = rows_(db, 'Notes');
  ctx.byHash = keyed_(notes, 'content_hash');
  ctx.byNote = keyed_(notes, 'note_id');
  notes.forEach(function (n) {
    if (n.archived_doc_id) ctx.outputs[n.archived_doc_id] = true;
    if (n.archive_marker) ctx.markers[n.archive_marker] = true;
  });
  ctx.rows.forEach(function (r) {
    if (r.archived_doc_id) ctx.outputs[r.archived_doc_id] = true;
  });
  // 单篇重做只触及被选中的笔记，其他任务留到正常批次修复。
  if (ctx.log.run_mode === 'revise') return;
  // 中断可能发生在 Notes 完成与 Index 更新之间，先修复遗漏的状态和链接。
  const fixes = [];
  ctx.rows.forEach(function (r) {
    const n = ctx.byNote[r.master_note_id];
    if (!n || n.content_hash !== r.content_hash) return;
    const master = r.doc_id === n.master_doc_id;
    if (master && r.status === 'preview' && r.intent === 'preview' && n.archive_stage === 'generated' &&
        n.note_json && !samePreviewFields_(r, n)) {
      finishRow_(r, n, 'preview');
      fixes.push(r);
      return;
    }
    if ((n.archive_stage === 'completed' && (r.archived_url !== n.archived_url ||
        r.status !== (master ? 'done' : 'duplicate'))) ||
        (!master && r.status === 'duplicate' && !samePreviewFields_(r, n))) {
      finishRow_(r, n, master ? 'done' : 'duplicate');
      fixes.push(r);
    }
  });
  updateMany_(db, 'Index', fixes);
}

function sourceIterator_() {
  const token = properties_().getProperty('SCAN_CONTINUATION_TOKEN');
  if (token) {
    try { return DriveApp.continueFileIterator(token); } catch (ignored) {
      properties_().deleteProperty('SCAN_CONTINUATION_TOKEN');
    }
  }
  return DriveApp.searchFiles("mimeType = 'application/vnd.google-apps.document' and trashed = false and 'me' in owners");
}

function discover_(ctx) {
  const pending = [];
  const it = sourceIterator_();
  const until = Math.min(ctx.deadline - 65000, Date.now() + 30000);
  while (ctx.log.scanned_count < ctx.cfg.scan && Date.now() < until && it.hasNext()) {
    const file = it.next();
    ctx.log.scanned_count++;
    try {
      const id = file.getId();
      if (ctx.byDoc[id] || !sourceAllowed_(ctx, file)) continue;
      const now = stamp_();
      const row = { doc_id: id, original_title: file.getName(), original_url: docLink_(id),
        status: 'pending', retry_count: 0, source_updated_at: file.getLastUpdated().toISOString(),
        created_at: now, updated_at: now };
      ctx.byDoc[id] = row;
      ctx.rows.push(row);
      pending.push(row);
    } catch (e) {
      // 未能证明归属及目录边界的文件永不入队，下轮全盘扫描还会再次检查。
      ctx.log.scan_errors++;
    }
  }
  writeRows_(ctx.db, 'Index', pending, false);
  SpreadsheetApp.flush(); // 先落来源记录，再推进游标。令牌过期后仍可按 doc_id 幂等重扫。
  ctx.log.added_count = pending.length;
  if (it.hasNext()) properties_().setProperty('SCAN_CONTINUATION_TOKEN', it.getContinuationToken());
  else properties_().deleteProperty('SCAN_CONTINUATION_TOKEN');
}

function canRevise_(row, note) {
  return !!(row && note && row.status === 'preview' && row.intent === 'preview' &&
    row.master_note_id === note.note_id && row.doc_id === note.master_doc_id &&
    row.content_hash && row.content_hash === note.content_hash && note.note_json &&
    note.archive_stage === 'generated' && !note.archive_marker && !note.archived_doc_id &&
    !note.archived_url && !row.archived_doc_id && !row.archived_url &&
    Number(note.prompt_version || 0) < Number(KA_PROMPT));
}

function queue_(ctx, targetId) {
  const mode = ctx.log.run_mode;
  const daily = ctx.log.trigger_type === 'daily';
  if (mode === 'revise') {
    const note = ctx.byNote[targetId];
    const row = note && ctx.byDoc[note.master_doc_id];
    if (!canRevise_(row, note)) throw problem_('只可更新使用旧提示词的待确认主笔记，请刷新列表。');
    return [row];
  }
  if (mode === 'inspect') {
    const r = ctx.byDoc[targetId];
    if (!r || r.status !== 'pending' || (r.intent && r.intent !== 'preview')) {
      throw problem_('该条目已处理或有归档任务待恢复，请刷新列表。');
    }
    return [r];
  }
  if (mode === 'approve') {
    const row = ctx.rows.find(function (r) { return r.status === 'preview' && r.master_note_id === targetId; });
    if (!row) throw problem_('该预览已经处理或不存在，请刷新列表。');
    return [row];
  }
  if (mode === 'retry') {
    return ctx.rows.filter(function (r) { return r.status === 'error'; })
      .sort(function (a, b) { return String(a.updated_at).localeCompare(String(b.updated_at)); });
  }
  const approved = [], due = [], pending = [];
  ctx.rows.forEach(function (r) {
    if (r.status === 'preview' && mode === 'archive' && !daily) approved.push(r);
    if (r.status === 'pending') {
      // 预览中断后的来源仍保持预览意图，自动任务不得将其静默发布。
      if (mode === 'preview' && (r.intent === 'archive' || r.intent === 'approve')) return;
      pending.push(r);
    }
    if (r.status === 'error' && r.next_retry_at && Date.parse(r.next_retry_at) <= Date.now() &&
        Number(r.retry_count) < 3 && (mode !== 'preview' || r.intent === 'preview') &&
        !(daily && r.intent === 'approve')) due.push(r);
  });
  return approved.concat(due, pending);
}

function copyFields_(r, n) {
  r.master_note_id = n.note_id;
  r.master_doc_id = n.master_doc_id;
  r.new_title = n.title || '';
  r.category = n.category || '';
  r.subcategory = n.subcategory || '';
  r.tags = n.tags || '';
  r.summary = n.summary || '';
  r.suggested_category = n.suggested_category || '';
  r.llm_input_length = n.input_length || 0;
  r.is_truncated = n.is_truncated === true || String(n.is_truncated).toLowerCase() === 'true';
  r.archived_doc_id = n.archived_doc_id || '';
  r.archived_url = n.archive_stage === 'completed' ? n.archived_url : '';
}

function finishRow_(r, n, status) {
  copyFields_(r, n);
  r.status = status;
  r.processed_at = r.updated_at = stamp_();
  r.error_stage = r.error_msg = r.next_retry_at = '';
  r.retry_count = 0;
  r.intent = status === 'preview' ? 'preview' : '';
}

function samePreviewFields_(r, n) {
  return r.master_doc_id === n.master_doc_id && r.new_title === n.title &&
    r.summary === n.summary && r.tags === n.tags && r.category === n.category &&
    r.subcategory === n.subcategory && r.suggested_category === n.suggested_category;
}

function refreshCopies_(ctx, n) {
  const changed = [];
  ctx.rows.forEach(function (r) {
    if (r.status !== 'duplicate' || r.master_note_id !== n.note_id ||
        r.content_hash !== n.content_hash || r.doc_id === n.master_doc_id) return;
    if (samePreviewFields_(r, n) && r.archived_url === n.archived_url) return;
    finishRow_(r, n, 'duplicate');
    changed.push(r);
  });
  updateMany_(ctx.db, 'Index', changed);
}

// 预览后原文有变化，旧内容优先交给仍指向它的一份副本。新内容需重新预览。
function releaseChanged_(ctx, row) {
  const old = ctx.byHash[row.content_hash];
  if (old && old.master_doc_id === row.doc_id) {
    if (old.archive_marker || old.archived_doc_id) throw problem_('归档中断后原文发生变化，请人工核对旧草稿。');
    const next = ctx.rows.find(function (r) {
      return r.doc_id !== row.doc_id && r.content_hash === old.content_hash && r.status === 'duplicate';
    });
    old.master_doc_id = next ? next.doc_id : '';
    if (next) {
      next.master_doc_id = next.doc_id;
      next.status = 'pending';
      next.intent = 'preview';
      save_(ctx.db, 'Index', next);
    }
    save_(ctx.db, 'Notes', old);
    refreshCopies_(ctx, old);
  }
  ['master_note_id', 'master_doc_id', 'archived_doc_id', 'archived_url', 'new_title', 'category',
    'subcategory', 'tags', 'summary', 'suggested_category', 'llm_input_length', 'is_truncated'].forEach(function (key) {
    row[key] = '';
  });
  row.status = 'pending';
  row.intent = 'preview';
  row.retry_count = 0;
}

function primary_(ctx, row) {
  let n = ctx.byHash[row.content_hash];
  if (!n) {
    n = { note_id: Utilities.getUuid(), content_hash: row.content_hash,
      master_doc_id: row.doc_id, archive_stage: 'hashed', created_at: stamp_() };
    save_(ctx.db, 'Notes', n);
    ctx.byHash[n.content_hash] = n;
    ctx.byNote[n.note_id] = n;
  } else if (!n.master_doc_id) {
    n.master_doc_id = row.doc_id;
    save_(ctx.db, 'Notes', n);
  }
  return n;
}

// 保留原哈希和主笔记 ID，在新 JSON 通过校验、搜索块写入、来源复核后才切换版本。
function reviseOne_(ctx, row) {
  const old = ctx.byNote[row.master_note_id];
  if (!canRevise_(row, old)) throw problem_('这篇预览已更新或已进入归档流程。');
  ctx.stage = 'read';
  status_(ctx, '正在核对原文');
  const source = readSource_(ctx, row);
  if (source.title !== row.original_title || digest_(source.text) !== row.content_hash) {
    throw problem_('原始标题或正文已变化，本次未发送给模型。');
  }
  const note = Object.assign({}, old);
  const next = Object.assign({}, row, { source_updated_at: source.modified, read_warning: source.warning });
  const data = obtainNote_(ctx, next, note, source.text, KA_PROMPT);
  SpreadsheetApp.flush();
  requireTime_(ctx, 15);
  if (getContent_(ctx.db, note.note_json) !== JSON.stringify(data)) {
    throw problem_('新版内容校验失败。');
  }
  ctx.parentCache = Object.create(null);
  const file = DriveApp.getFileById(row.doc_id);
  if (!sourceAllowed_(ctx, file) || file.getName() !== source.title ||
      file.getLastUpdated().toISOString() !== source.modified) {
    throw problem_('提炼期间原文已变化，已停止更新。');
  }
  finishRow_(next, note, 'preview');
  save_(ctx.db, 'Notes', note);
  try {
    save_(ctx.db, 'Index', next);
    SpreadsheetApp.flush();
  } catch (e) {
    save_(ctx.db, 'Notes', old);
    save_(ctx.db, 'Index', row);
    SpreadsheetApp.flush();
    throw e;
  }
  ctx.byHash[note.content_hash] = ctx.byNote[note.note_id] = note;
  refreshCopies_(ctx, note);
  return 'preview';
}

function processOne_(ctx, row) {
  const mode = ctx.log.run_mode;
  if (mode === 'revise') return reviseOne_(ctx, row);
  const wasPreview = row.status === 'preview';
  const oldHash = row.content_hash;
  if (wasPreview) row.intent = 'approve';
  else if (!row.intent) row.intent = mode === 'archive' ? 'archive' : 'preview';
  ctx.stage = 'read';
  // 先记意图。任务被强制终止后，未确认的预览不会意外变成正式归档。
  save_(ctx.db, 'Index', row);
  status_(ctx, '正在读取');
  ctx.parentCache = Object.create(null);
  const source = readSource_(ctx, row);
  ctx.stage = 'hash';
  const hash = digest_(source.text);
  if (oldHash && hash !== oldHash) releaseChanged_(ctx, row);
  row.original_title = source.title;
  row.source_updated_at = source.modified;
  row.read_warning = source.warning;
  row.original_length = source.text.length;
  row.content_hash = hash;
  row.cleaned_content = cutText_(source.text.replace(/\s+/g, ' '), 0, KA_PREVIEW_CHARS);
  putContent_(ctx.db, hash, 'cleaned', source.text);
  const n = primary_(ctx, row);
  copyFields_(row, n);
  save_(ctx.db, 'Index', row);
  if (n.master_doc_id !== row.doc_id) {
    finishRow_(row, n, 'duplicate');
  } else if (n.archive_stage === 'completed') {
    finishRow_(row, n, 'done');
  } else {
    const result = obtainNote_(ctx, row, n, source.text);
    copyFields_(row, n);
    if (row.intent === 'preview') {
      finishRow_(row, n, 'preview');
    } else {
      save_(ctx.db, 'Index', row);
      requireTime_(ctx, 25);
      ctx.stage = 'archive';
      status_(ctx, '正在归档');
      // 模型调用期间原文也可能变化。正式写入前再检查一次来源。
      ctx.parentCache = Object.create(null);
      const latest = DriveApp.getFileById(row.doc_id);
      if (!sourceAllowed_(ctx, latest) || latest.getLastUpdated().toISOString() !== source.modified) {
        throw problem_('整理过程中来源发生变化，请重新核对后重试。');
      }
      archiveDocument_(ctx, row, n, result);
      finishRow_(row, n, 'done');
    }
  }
  save_(ctx.db, 'Index', row);
  SpreadsheetApp.flush();
  if (row.status !== 'duplicate') refreshCopies_(ctx, n);
  return row.status;
}

function recordFailure_(ctx, row, e) {
  row.status = 'error';
  row.error_msg = safeMessage_(e);
  row.error_stage = ctx.stage;
  row.retry_count = Number(row.retry_count || 0) + 1;
  row.processed_at = stamp_();
  row.next_retry_at = e.kind === 'retry' && row.retry_count < 3 ?
    new Date(Date.now() + (row.retry_count === 1 ? 60000 : 300000)).toISOString() : '';
  save_(ctx.db, 'Index', row);
  SpreadsheetApp.flush();
}

function processQueue_(ctx, jobs) {
  const log = ctx.log;
  const max = Math.min(jobs.length, ctx.cfg.batch);
  for (let i = 0; i < max; i++) {
    requireTime_(ctx, 30);
    const row = jobs[i];
    try {
      const result = processOne_(ctx, row);
      log[result + '_count']++;
    } catch (e) {
      if (e.kind === 'defer') throw e;
      log.error_count++;
      log.message = safeMessage_(e);
      // 单篇更新失败仅记运行日志，仍可阅读旧预览，也不会进入批量重试。
      if (log.run_mode !== 'revise') recordFailure_(ctx, row, e);
      if (e.kind === 'fatal') {
        log.processed_count++;
        throw e;
      }
    }
    log.processed_count++;
    status_(ctx, '已处理 ' + log.processed_count + ' 篇');
  }
  log.stop_reason = jobs.length > max ? '本批已达篇数上限' :
    (max ? '本批完成' : (properties_().getProperty('SCAN_CONTINUATION_TOKEN') ? '本轮扫描未结束，可继续下一批' : '没有符合条件的任务'));
}

function runLibrary_(mode, trigger, targetId) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(500)) return { busy: true, message: '已有整理任务正在运行，请稍后刷新。' };
  const start = Date.now();
  const log = {
    run_id: Utilities.getUuid(), run_mode: mode, trigger_type: trigger, started_at: stamp_(),
    scanned_count: 0, processed_count: 0, preview_count: 0, done_count: 0, duplicate_count: 0,
    error_count: 0, llm_calls: 0, added_count: 0, scan_errors: 0, stop_reason: '运行中', message: ''
  };
  const ctx = { started: start, log: log };
  try {
    status_(ctx, '正在检查索引');
    ctx.cfg = config_();
    ctx.deadline = start + ctx.cfg.budget * 1000;
    ctx.db = database_(ctx.cfg);
    save_(ctx.db, 'RunLogs', log);
    prepareContext_(ctx);
    if (mode === 'preview' || mode === 'archive' || mode === 'scan') {
      status_(ctx, '正在扫描 Drive');
      discover_(ctx);
    }
    if (mode === 'scan') {
      log.stop_reason = '仅登记来源，未读取正文或请求模型';
    } else {
      processQueue_(ctx, queue_(ctx, targetId));
    }
  } catch (e) {
    log.stop_reason = e.kind === 'defer' ? '达到时间预算，下批继续' : '任务已停止';
    log.message = safeMessage_(e);
  } finally {
    log.finished_at = stamp_();
    log.duration_seconds = Math.round((Date.now() - start) / 1000);
    try {
      if (ctx.db && log._row) {
        save_(ctx.db, 'RunLogs', log);
        SpreadsheetApp.flush();
      }
    } catch (ignored) {
      log.message = '保存运行日志失败，请检查 RunLogs 工作表及配额。';
    } finally {
      status_(ctx, log.stop_reason, true);
      lock.releaseLock();
    }
  }
  console.log(JSON.stringify(log));
  return log;
}
