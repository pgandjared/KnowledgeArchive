/**
 * 6/6  仅本人访问的 HTML Service 页面。所有接口只返回显示所需字段。
 * 所有 helper 以 _ 结尾，不能被 google.script.run 直接调用。
 */
function doGet() {
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle('知识笔记库')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}

function clientScript_() { return HtmlService.createHtmlOutputFromFile('Client').getContent(); }

function getRunStatus() { return runState_(); }

function setAutoCategory(enabled) {
  if (typeof enabled !== 'boolean') throw new Error('请选择开启或关闭自动扩展分类。');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) throw new Error('正在整理，请在本批结束后再调整。');
  try {
    properties_().setProperty('AUTO_CATEGORY', enabled ? 'on' : 'off');
    kaCatalogCache = null;
    return enabled;
  } catch (e) {
    throw new Error(safeMessage_(e));
  } finally {
    lock.releaseLock();
  }
}

function webRow_(r) {
  return {
    docId: r.doc_id, noteId: r.master_note_id || '', status: r.status,
    title: r.new_title || r.original_title, sourceTitle: r.original_title,
    category: r.category || '', sub: r.subcategory || '',
    tags: String(r.tags || '').split('、').filter(Boolean), summary: r.summary || '',
    suggestion: r.suggested_category || '', error: r.error_msg || '', stage: r.error_stage || '',
    warning: r.read_warning || '', truncated: r.is_truncated === true,
    canPreview: r.status === 'pending' && (!r.intent || r.intent === 'preview'),
    at: r.processed_at || r.created_at || '', url: docLink_(r.doc_id),
    archivedUrl: r.archived_url ? docLink_(r.archived_doc_id) : ''
  };
}

function getLibraryPage(params) {
  try {
    const cfg = config_();
    const db = database_(cfg);
    const p = params || {};
    const query = normalSearch_(p.q);
    if (query.length > KA_MAX_QUERY) throw problem_('搜索关键词请控制在 80 个字符内。');
    const status = ['done', 'duplicate', 'preview', 'error', 'pending'].indexOf(p.status) >= 0 ? p.status : 'done';
    const top = String(p.top || '');
    const sub = String(p.sub || '');
    const offset = Math.max(0, Math.floor(Number(p.offset) || 0));
    const size = 20;
    const counts = { done: 0, duplicate: 0, preview: 0, pending: 0, error: 0 };
    const rows = rows_(db, 'Index');
    const bodies = query ? findBodyHashes_(db, query) : {};
    const filtered = rows.filter(function (r) {
      if (Object.prototype.hasOwnProperty.call(counts, r.status)) counts[r.status]++;
      if (r.status !== status || (top && r.category !== top) || (sub && r.subcategory !== sub)) return false;
      if (!query || bodies[r.content_hash]) return true;
      return normalSearch_([r.original_title, r.new_title, r.tags, r.summary].join(' ')).indexOf(query) >= 0;
    });
    filtered.sort(function (a, b) {
      return String(b.processed_at || b.created_at).localeCompare(String(a.processed_at || a.created_at)) || b._row - a._row;
    });
    const book = categoryCatalog_();
    return {
      items: filtered.slice(offset, offset + size).map(webRow_), total: filtered.length, counts: counts,
      categories: book.categories, autoCategory: book.enabled,
      batch: cfg.batch, zone: cfg.timezone, mode: cfg.autoMode,
      indexUrl: sheetLink_(cfg.sheetId), scanning: !!properties_().getProperty('SCAN_CONTINUATION_TOKEN'),
      state: runState_()
    };
  } catch (e) { throw new Error(safeMessage_(e)); }
}

function getNoteDetail(docId) {
  try {
    const db = database_(config_());
    const row = rows_(db, 'Index').find(function (r) { return r.doc_id === docId; });
    if (!row) throw problem_('未找到该条记录，请刷新列表。');
    const item = webRow_(row);
    const note = row.master_note_id && rows_(db, 'Notes').find(function (n) {
      return n.note_id === row.master_note_id && n.content_hash === row.content_hash;
    });
    const id = (note && note.note_json) || contentId_('note_json', row.content_hash);
    if (row.content_hash && chunks_(db)[id]) {
      item.data = checkNote_(JSON.parse(getContent_(db, id)));
      item.canRevise = canRevise_(row, note);
      item.promptVersion = note ? String(note.prompt_version || '') : '';
    }
    item.excerpt = row.cleaned_content || '';
    item.masterUrl = row.master_doc_id && row.master_doc_id !== docId ? docLink_(row.master_doc_id) : '';
    return item;
  } catch (e) { throw new Error(safeMessage_(e)); }
}

function getRecentRuns(withSettings) {
  try {
    const db = database_(config_());
    const entries = rows_(db, 'RunLogs', 12).reverse().map(function (r) {
      return {
        mode: r.run_mode, trigger: r.trigger_type, at: r.started_at, seconds: r.duration_seconds,
        scanned: r.scanned_count, added: r.added_count, done: r.done_count, preview: r.preview_count,
        duplicates: r.duplicate_count, failures: r.error_count, calls: r.llm_calls,
        scanErrors: r.scan_errors, reason: !r.finished_at && Date.now() - Date.parse(r.started_at) > 380000 ?
          '执行中断，可继续下一批' : r.stop_reason, message: r.message || ''
      };
    });
    if (withSettings !== true) return entries;
    const book = categoryCatalog_();
    return { entries, autoCategory: book.enabled, extraCategories: book.extra, categoryLimit: KA_EXTRA_LIMIT };
  } catch (e) { throw new Error(safeMessage_(e)); }
}
