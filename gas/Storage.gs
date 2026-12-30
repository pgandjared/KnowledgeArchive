/**
 * 2/6  工作表存取。Index 每个来源一行，Notes 每个内容哈希一行。
 * Content 不可变，同一份正文 / 结果只分块写入一次。列表不读取大文本列。
 */
const KA_COLUMNS = {
  Index: ('doc_id content_hash status original_title new_title category subcategory tags summary ' +
    'cleaned_content original_url archived_url processed_at error_msg master_note_id master_doc_id ' +
    'archived_doc_id suggested_category original_length llm_input_length is_truncated retry_count ' +
    'source_updated_at created_at updated_at error_stage next_retry_at intent read_warning').split(' '),
  Notes: ('note_id content_hash master_doc_id title category subcategory tags summary note_json search_text ' +
    'suggested_category archive_stage archive_marker archived_doc_id archived_url model_name prompt_version ' +
    'created_at updated_at input_length is_truncated read_warning').split(' '),
  Content: 'content_id content_hash content_type chunk_index chunk_total chunk_content created_at'.split(' '),
  RunLogs: ('run_id run_mode trigger_type started_at finished_at duration_seconds scanned_count processed_count ' +
    'preview_count done_count duplicate_count error_count llm_calls stop_reason message added_count scan_errors').split(' ')
};

function setupTables_(ss, first) {
  if (first && !ss.getSheetByName('Index')) {
    const blank = ss.getSheets()[0];
    if (blank.getLastRow() === 0) blank.setName('Index');
  }
  Object.keys(KA_COLUMNS).forEach(function (name) {
    let sh = ss.getSheetByName(name);
    if (!first && (!sh || !sh.getLastRow())) throw problem_('缺少 ' + name + ' 数据，请先从备份恢复。', 'fatal');
    if (!sh) sh = ss.insertSheet(name);
    const keys = KA_COLUMNS[name];
    if (sh.getMaxColumns() < keys.length) sh.insertColumnsAfter(sh.getMaxColumns(), keys.length - sh.getMaxColumns());
    if (!sh.getLastRow()) sh.getRange(1, 1, 1, keys.length).setValues([keys]);
    checkHeader_(sh, name);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, keys.length).setBackground('#14584e').setFontColor('#ffffff').setFontWeight('bold');
    sh.setRowHeight(1, 34);
    sh.setColumnWidths(1, keys.length, 145);
    if (name === 'Index') {
      sh.setColumnWidths(1, 2, 110);
      sh.setColumnWidths(4, 2, 250);
      sh.setColumnWidth(9, 320);
      sh.setColumnWidth(10, 220);
      sh.setColumnWidth(14, 230);
    }
    if (name === 'Content') sh.setColumnWidth(6, 360);
  });
}

function checkHeader_(sheet, name) {
  const keys = KA_COLUMNS[name];
  if (!sheet || sheet.getLastColumn() < keys.length ||
      sheet.getRange(1, 1, 1, keys.length).getValues()[0].join('|') !== keys.join('|')) {
    throw problem_('工作表 ' + name + ' 表头不匹配，请恢复原始列名和顺序。', 'fatal');
  }
}

function database_(cfg) {
  if (!cfg.ready || !cfg.sheetId || !cfg.rootId) throw problem_('未完成初始化，请先在编辑器运行 setupLibrary。', 'fatal');
  try {
    return { ss: SpreadsheetApp.openById(cfg.sheetId), sheets: {}, chunks: null };
  } catch (e) {
    throw problem_('索引无法打开，请检查 INDEX_SHEET_ID 和文件权限。', 'fatal');
  }
}

function table_(db, name) {
  if (!db.sheets[name]) {
    const sheet = db.ss.getSheetByName(name);
    checkHeader_(sheet, name);
    db.sheets[name] = sheet;
  }
  return db.sheets[name];
}

// 用文本格式写入，并可逆地保护可能被 Sheets 解析成公式或转义前缀的内容。
function cellOut_(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') return value;
  return /^[=+\-@'\u200b\s]/.test(value) ? '\u200b' + value : value;
}

function cellIn_(value) {
  if (value instanceof Date) return value.toISOString();
  return typeof value === 'string' && value.charAt(0) === '\u200b' ? value.slice(1) : value;
}

function rows_(db, name, lastN) {
  const sh = table_(db, name);
  const last = sh.getLastRow();
  const first = lastN ? Math.max(2, last - lastN + 1) : 2;
  if (last < first) return [];
  const keys = KA_COLUMNS[name];
  return sh.getRange(first, 1, last - first + 1, keys.length).getValues().map(function (values, i) {
    const obj = { _row: first + i };
    keys.forEach(function (k, col) { obj[k] = cellIn_(values[col]); });
    if (obj.is_truncated !== undefined) obj.is_truncated = String(obj.is_truncated).toLowerCase() === 'true';
    return obj;
  }).filter(function (r) { return !!r[keys[0]]; });
}

// 一次写连续行。已存在的记录会先核实主键，防止运行期间手工排序导致错写。
function writeRows_(db, name, records, updating) {
  if (!records.length) return;
  const sh = table_(db, name);
  const keys = KA_COLUMNS[name];
  const start = updating ? records[0]._row : sh.getLastRow() + 1;
  const end = start + records.length - 1;
  if (updating) {
    const ids = sh.getRange(start, 1, records.length, 1).getValues();
    records.forEach(function (r, i) {
      if (r._row !== start + i || cellIn_(ids[i][0]) !== r[keys[0]]) {
        throw problem_('索引行已变动，本批已停止。请在任务结束后再排序。', 'fatal');
      }
    });
  }
  if (sh.getMaxRows() < end) sh.insertRowsAfter(sh.getMaxRows(), end - sh.getMaxRows() + 100);
  const data = records.map(function (obj, i) {
    obj._row = start + i;
    return keys.map(function (key) { return cellOut_(obj[key]); });
  });
  const range = sh.getRange(start, 1, data.length, keys.length);
  if (!updating) {
    range.setNumberFormat('@').setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
    sh.setRowHeightsForced(start, data.length, 28);
  }
  range.setValues(data);
}

function save_(db, name, r) {
  if (name === 'Notes' || name === 'Index') r.updated_at = stamp_();
  writeRows_(db, name, [r], !!r._row);
}

function updateMany_(db, name, rows) {
  const sorted = rows.slice().sort(function (a, b) { return a._row - b._row; });
  let start = 0;
  while (start < sorted.length) {
    let end = start + 1;
    while (end < sorted.length && sorted[end]._row === sorted[end - 1]._row + 1) end++;
    writeRows_(db, name, sorted.slice(start, end), true);
    start = end;
  }
}

function keyed_(rows, key) {
  const result = Object.create(null);
  rows.forEach(function (r) {
    if (!r[key] || result[r[key]]) throw problem_('索引出现缺失或重复的 ' + key + '，请核实索引。', 'fatal');
    result[r[key]] = r;
  });
  return result;
}

function digest_(text) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}

function splitContent_(text, overlap) {
  const chunks = [];
  for (let i = 0; i < text.length;) {
    let end = Math.min(text.length, i + KA_CHUNK_SIZE);
    if (end < text.length && /[\ud800-\udbff]/.test(text.charAt(end - 1))) end--;
    chunks.push(text.slice(i, end));
    if (end === text.length) break;
    i = end - (overlap || 0);
    if (/[\udc00-\udfff]/.test(text.charAt(i))) i--;
  }
  return chunks;
}

// 只取 Content 的前 5 列元数据。大正文仅按 ID 取回。
function chunks_(db) {
  if (db.chunks) return db.chunks;
  const sh = table_(db, 'Content');
  const count = sh.getLastRow() - 1;
  const result = Object.create(null);
  if (count > 0) {
    sh.getRange(2, 1, count, 5).getValues().forEach(function (v, i) {
      const key = cellIn_(v[0]);
      if (!key) return;
      if (!result[key]) result[key] = [];
      result[key].push({ row: i + 2, part: Number(v[3]), total: Number(v[4]) });
    });
  }
  db.chunks = result;
  return result;
}

function contentId_(type, hash, edition) {
  return type + ':' + hash + (edition ? ':v' + edition : '');
}

function putContent_(db, hash, type, text, edition) {
  const id = contentId_(type, hash, edition);
  const index = chunks_(db);
  if (index[id]) {
    orderedParts_(index[id]);
    return id;
  }
  if (!text) throw problem_('无法保存空的正文或提炼结果。');
  // 搜索块有重叠，跨分块边界的短关键词也能被 TextFinder 命中。
  const chunks = splitContent_(text, type === 'search' ? KA_MAX_QUERY + 2 : 0);
  const now = stamp_();
  const data = chunks.map(function (chunk, i) {
    return { content_id: id, content_hash: hash, content_type: type,
      chunk_index: i + 1, chunk_total: chunks.length, chunk_content: chunk, created_at: now };
  });
  writeRows_(db, 'Content', data, false);
  index[id] = data.map(function (r) { return { row: r._row, part: r.chunk_index, total: r.chunk_total }; });
  return id;
}

function orderedParts_(parts) {
  if (!parts || !parts.length) throw problem_('缺少正文分块，请检查 Content 工作表。');
  const sorted = parts.slice().sort(function (a, b) { return a.part - b.part; });
  if (sorted.some(function (p, i) { return p.part !== i + 1 || p.total !== sorted.length; })) {
    throw problem_('正文分块缺失或重复，请核对 Content 工作表。');
  }
  return sorted;
}

function getContent_(db, id) {
  const parts = orderedParts_(chunks_(db)[id]);
  const sh = table_(db, 'Content');
  const combined = [];
  let i = 0;
  while (i < parts.length) {
    let j = i + 1;
    while (j < parts.length && parts[j].row === parts[j - 1].row + 1) j++;
    sh.getRange(parts[i].row, 6, j - i, 1).getValues().forEach(function (r) { combined.push(cellIn_(r[0])); });
    i = j;
  }
  return combined.join('');
}

function normalSearch_(text) {
  return String(text || '').normalize('NFKC').toLowerCase().replace(/\s+/g, '');
}

function findBodyHashes_(db, q) {
  const found = Object.create(null);
  const sh = table_(db, 'Content');
  const count = sh.getLastRow() - 1;
  if (!q || count <= 0) return found;
  const hits = sh.getRange(2, 6, count, 1).createTextFinder(q)
    .matchCase(true).matchEntireCell(false).useRegularExpression(false).findAll();
  if (!hits.length) return found;
  const keys = sh.getRange(2, 1, count, 1).getValues();
  // Content 保留历史分块。全文搜索只采用 Notes 当前指向的那一版。
  const active = keyed_(rows_(db, 'Notes'), 'content_hash');
  hits.forEach(function (cell) {
    const id = String(keys[cell.getRow() - 2][0]);
    if (id.indexOf('search:') !== 0) return;
    const hash = id.split(':')[1];
    const note = active[hash];
    if (id === ((note && note.search_text) || contentId_('search', hash))) found[hash] = true;
  });
  return found;
}
