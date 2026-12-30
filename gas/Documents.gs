/**
 * 3/6  Drive 边界、原文只读提取、导出格式清洗、归档文档写入。
 * 读取路径永远不返回可供写入的源 Document / File 对象。
 */
function underArchive_(ctx, item) {
  const parents = item.getParents();
  while (parents.hasNext()) {
    const parent = parents.next();
    const id = parent.getId();
    if (id === ctx.cfg.rootId) return true;
    if (ctx.parentCache[id] === undefined) ctx.parentCache[id] = underArchive_(ctx, parent);
    if (ctx.parentCache[id]) return true;
  }
  return false;
}

function sourceAllowed_(ctx, file) {
  if (file.isTrashed() || file.getMimeType() !== 'application/vnd.google-apps.document') return false;
  if (ctx.outputs[file.getId()] || ctx.markers[file.getName()]) return false;
  if (!mine_(file, ctx.email) || underArchive_(ctx, file)) return false;
  return true;
}

// 即使扫描时合法，在真正读取前仍需重新验证归属与目录。
function readSource_(ctx, row) {
  const file = DriveApp.getFileById(row.doc_id);
  if (!sourceAllowed_(ctx, file)) throw problem_('来源已删除、移入归档目录或不再归本人所有，未送往模型。');
  const modified = file.getLastUpdated().toISOString();
  const doc = DocumentApp.openById(row.doc_id);
  const parsed = extractDocument_(doc);
  const text = cleanBody_(parsed.text);
  if (!text) throw problem_('未读到有效正文。请检查空文档、图片或无法识别的公式。');
  return { text: text, warning: parsed.warning, title: file.getName(), modified: modified };
}

function extractDocument_(doc) {
  const warnings = [];
  const blocks = [];
  function visit(tab, depth) {
    if (!tab || typeof tab.asDocumentTab !== 'function') throw new Error('Tab API');
    const page = tab.asDocumentTab();
    if (!page || typeof page.getBody !== 'function') throw new Error('Tab body');
    blocks.push({ depth: depth, title: typeof tab.getTitle === 'function' ? tab.getTitle() : '',
      text: extractBody_(page.getBody(), warnings) });
    if (typeof tab.getChildTabs === 'function') (tab.getChildTabs() || []).forEach(function (child) { visit(child, depth + 1); });
  }
  try {
    if (typeof doc.getTabs !== 'function') throw new Error('Old API');
    const tabs = doc.getTabs();
    if (!tabs || !tabs.length) throw new Error('Empty tabs');
    tabs.forEach(function (tab) { visit(tab, 0); });
  } catch (e) {
    // 兼容没有 getTabs()、返回空数组或访问标签页时抛错的环境。不把半份结果拼两次。
    blocks.length = 0;
    warnings.length = 0;
    warnings.push('已回退 getBody()，仅能确认默认标签页的正文。');
    blocks.push({ text: extractBody_(doc.getBody(), warnings), title: '', depth: 0 });
  }
  const text = blocks.filter(function (b) { return b.text.trim(); }).map(function (b) {
    const label = blocks.length > 1 && b.title ? '#'.repeat(Math.min(6, b.depth + 1)) + ' ' + b.title + '\n' : '';
    return label + b.text;
  }).join('\n\n');
  return { text: text, warning: Array.from(new Set(warnings)).join(' ') };
}

function extractBody_(body, warnings) {
  if (!body) throw problem_('无法获取文档正文。');
  if (typeof body.getNumChildren !== 'function') return String(body.getText() || '');
  const lines = [];
  const counters = Object.create(null);
  const n = body.getNumChildren();
  for (let i = 0; i < n; i++) {
    const node = body.getChild(i);
    const type = String(node.getType());
    if (type === 'TABLE') {
      const table = node.asTable();
      for (let r = 0; r < table.getNumRows(); r++) {
        const row = table.getRow(r);
        const cells = [];
        for (let c = 0; c < row.getNumCells(); c++) {
          cells.push(row.getCell(c).getText().replace(/\|/g, '\\|').replace(/\r?\n/g, ' / '));
        }
        lines.push('| ' + cells.join(' | ') + ' |');
        if (!r) lines.push('| ' + cells.map(function () { return '---'; }).join(' | ') + ' |');
      }
    } else if (type === 'PARAGRAPH' || type === 'LIST_ITEM') {
      const p = type === 'LIST_ITEM' ? node.asListItem() : node.asParagraph();
      const text = p.getText();
      let prefix = '';
      if (type === 'LIST_ITEM') {
        const level = Math.min(12, Math.max(0, p.getNestingLevel()));
        const key = p.getListId() + ':' + level;
        const numbered = /NUMBER|LATIN|ROMAN/.test(String(p.getGlyphType()));
        counters[key] = (counters[key] || 0) + 1;
        prefix = '  '.repeat(level) + (numbered ? counters[key] + '. ' : '- ');
      } else {
        const heading = String(p.getHeading());
        const match = heading.match(/^HEADING([1-6])$/);
        if (match) prefix = '#'.repeat(Number(match[1])) + ' ';
        if (heading === 'TITLE') prefix = '# ';
      }
      if (typeof p.getNumChildren === 'function') {
        const count = p.getNumChildren();
        for (let j = 0; j < count; j++) {
          const kind = String(p.getChild(j).getType());
          if (/^(INLINE_IMAGE|EQUATION|INLINE_DRAWING|UNSUPPORTED)$/.test(kind)) {
            warnings.push('含图片或原生对象，公式和图示请对照原文。');
            break;
          }
        }
      }
      lines.push(text.trim() ? prefix + text : '');
    } else if (typeof node.getText === 'function' && type !== 'TABLE_OF_CONTENTS') {
      lines.push(node.getText());
    }
  }
  return lines.join('\n');
}

// 仅在数学区内去掉命令的多余一层转义。保留矩阵换行、\_、\{ 等合法语法。
function fixTex_(s) {
  return s.trim().replace(/\\\\(?=[a-zA-Z]{2,}\b)/g, '\\');
}

function cleanSegment_(s) {
  const plain = s
    .replace(/<!--\s*end\s+list\s*-->/gi, '')
    .replace(/\\?\[\s*span_\d+\s*\\?\]\s*\\?\((?:start|end)_span\\?\)/gi, '')
    .replace(/[\u200b\ufeff]/g, '')
    .replace(/\u00a0/g, ' ');
  // 先识别已存在的公式，再区分导出的数学括号和普通的 \[文字\]。
  const math = /(\$\$[\s\S]*?\$\$|\$[^$\n]+\$|\\{1,2}\[[\s\S]*?\\{1,2}\]|\\{1,2}\([\s\S]*?\\{1,2}\))/g;
  return plain.split(math).map(function (part, i) {
    if (i % 2 === 0) return part.replace(/\\([*_\[\]])/g, '$1');
    const display = part.indexOf('$$') === 0 || /^\\{1,2}\[/.test(part);
    const tex = part.charAt(0) === '$' ? part.slice(display ? 2 : 1, display ? -2 : -1)
      : part.replace(/^\\{1,2}[\[(]/, '').replace(/\\{1,2}[\])]$/, '');
    if (/^\\{1,2}\[/.test(part) && !/[\\=+\-*/^_<>∑∫√0-9]|^[a-zA-Z]$/.test(tex.trim())) {
      return '[' + tex + ']';
    }
    const delim = display ? '$$' : '$';
    return delim + fixTex_(tex) + delim;
  }).join('').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n');
}

function cleanBody_(raw) {
  return String(raw || '').replace(/\r\n?/g, '\n')
    .split(/(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`)/g)
    .map(function (part, i) { return i % 2 ? part : cleanSegment_(part); })
    .join('').trim();
}

function cutText_(text, start, end) {
  if (/[\udc00-\udfff]/.test(text.charAt(start))) start++;
  if (/[\ud800-\udbff]/.test(text.charAt(end - 1))) end--;
  return text.slice(start, end);
}

// 必须在哈希和完整正文入库之后调用此函数。头、中、尾尽量按段落边界取样。
function selectInput_(text, limit) {
  if (text.length <= limit) return text;
  const gap = '\n\n〔原文过长，此处省略部分内容〕\n\n';
  const budget = limit - gap.length * 2;
  const head = Math.floor(budget * 0.45);
  const mid = Math.floor(budget * 0.28);
  const tail = budget - head - mid;
  function part(start, length) {
    let end = start + length;
    const margin = Math.min(500, Math.floor(length / 5));
    const next = text.indexOf('\n', start);
    const prev = text.lastIndexOf('\n', end - 1);
    if (start && next >= start && next - start < margin) start = next + 1;
    if (end < text.length && prev > end - margin) end = prev;
    return cutText_(text, start, end).trim();
  }
  return [part(0, head), part(Math.floor((text.length - mid) / 2), mid),
    part(text.length - tail, tail)].join(gap);
}

function checkpointNote_(ctx, note, stage) {
  note.archive_stage = stage;
  save_(ctx.db, 'Notes', note);
  SpreadsheetApp.flush();
}

// 以下是唯一会编辑 Google Docs 的路径。绝不把来源 ID 交给写入器。
function archiveDocument_(ctx, row, note, data) {
  const folder = categoryFolder_(ctx, data.category_path);
  if (!note.archive_marker) {
    note.archive_marker = 'KA-DRAFT-' + Utilities.getUuid();
    ctx.markers[note.archive_marker] = true;
    checkpointNote_(ctx, note, 'creating');
  }
  const proof = 'KnowledgeArchive/' + note.archive_marker;
  let file;
  if (note.archived_doc_id) {
    file = DriveApp.getFileById(note.archived_doc_id);
  } else {
    const candidates = DriveApp.getFilesByName(note.archive_marker);
    if (candidates.hasNext()) {
      file = candidates.next();
      if (candidates.hasNext()) throw problem_('临时文档重名，已暂停，未改动任何候选文件。');
    } else {
      const doc = DocumentApp.create(note.archive_marker);
      const id = doc.getId();
      doc.saveAndClose();
      file = DriveApp.getFileById(id);
      // 仅给 DocumentApp.create 刚返回的全新文件打标。
      file.setDescription(proof);
    }
  }
  const id = file.getId();
  if (!/^KA-DRAFT-[a-f0-9-]{36}$/i.test(note.archive_marker) ||
      file.getDescription() !== proof || ctx.byDoc[id] || id === row.doc_id ||
      !mine_(file, ctx.email) || file.isTrashed() ||
      file.getMimeType() !== 'application/vnd.google-apps.document' ||
      (file.getName() !== note.archive_marker && !(note.archive_stage === 'written' && file.getName() === data.title))) {
    throw problem_('归档文件身份未通过校验。请检查 Notes 的临时标识、文件名及描述，未写入候选文件。');
  }
  if (!note.archived_doc_id) {
    note.archived_doc_id = id;
    ctx.outputs[id] = true;
    checkpointNote_(ctx, note, 'created');
  }
  if (!hasParent_(file, folder.getId())) {
    if (note.archive_stage !== 'created' || !hasParent_(file, DriveApp.getRootFolder().getId())) {
      throw problem_('归档草稿已移到其他目录，未继续写入。');
    }
    file.moveTo(folder);
  }
  if (note.archive_stage !== 'written') {
    const dest = DocumentApp.openById(id);
    writeArchiveBody_(dest.getBody(), row, note, data, ctx.cfg);
    dest.saveAndClose();
    checkpointNote_(ctx, note, 'written');
  }
  file.setName(data.title);
  note.archived_url = docLink_(id);
  checkpointNote_(ctx, note, 'completed');
}

function writeArchiveBody_(body, row, note, data, cfg) {
  body.clear(); // 仅对带本系统标识的未完成归档草稿执行，支持中断后完整重写。
  function heading(text) {
    body.appendParagraph(text).setHeading(DocumentApp.ParagraphHeading.HEADING2);
  }
  function paragraph(text) { return body.appendParagraph(text).setSpacingAfter(6); }
  function label(text) { paragraph(text).editAsText().setBold(true); }
  function bullet(text) { body.appendListItem(text).setGlyphType(DocumentApp.GlyphType.BULLET); }
  body.appendParagraph(data.title).setHeading(DocumentApp.ParagraphHeading.TITLE);
  paragraph('原始标题　' + row.original_title);
  paragraph('原文链接　' + docLink_(row.doc_id)).editAsText().setLinkUrl(docLink_(row.doc_id));
  paragraph('所属分类　' + data.category_path);
  if (data.suggested_category) paragraph('分类建议　' + data.suggested_category);
  paragraph('标签　' + data.tags.join(' · '));
  paragraph('整理时间　' + localTime_(stamp_(), cfg));
  if (note.is_truncated) paragraph('注意　原文过长，本笔记依据节选整理。');
  if (note.read_warning) paragraph('提取提示　' + note.read_warning);
  heading('一、一句话核心结论');
  paragraph(data.summary);
  heading('二、核心要点与规则');
  data.key_points.forEach(function (p, i) { label((i + 1) + '. ' + p.heading); paragraph(p.content); });
  if (data.examples.length || data.formulas.length || data.tables.length) {
    heading('三、典型例句、公式与对比');
    data.examples.forEach(function (p) { label(p.title); paragraph(p.example); paragraph(p.explanation); });
    data.formulas.forEach(function (f) { label(f.name); paragraph('$$' + f.latex + '$$'); paragraph(f.explanation); });
    data.tables.forEach(function (t) {
      label(t.title);
      const table = body.appendTable([t.headers].concat(t.rows));
      table.getRow(0).editAsText().setBold(true);
    });
  }
  if (data.pitfalls.length || data.mnemonics.length) {
    heading('四、易错点与记忆口诀');
    if (data.pitfalls.length) { label('易错点'); data.pitfalls.forEach(bullet); }
    if (data.mnemonics.length) { label('记忆口诀'); data.mnemonics.forEach(bullet); }
  }
}
