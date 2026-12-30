/**
 * 1/6  配置与初始化。请在项目设置的「脚本属性」中填值，勿在源码中放密钥。
 * 在编辑器运行 setupLibrary()。重复执行会复用同一份索引和目录。
 */
const KA_CATEGORIES = {
  '01_英语': ['冠词与限定词', '介词与搭配', '词性与句子成分', '从句与连词',
    '时态与虚拟语气', '并列结构与标点', '翻译与写作技巧'],
  '02_考研备考': ['国际商务_396与434'],
  '03_数学': ['高等数学_极限与微积分'],
  '04_计算机': ['数据结构与编程'],
  '05_运动健身': [],
  '99_待分类': []
};
const KA_VERSION = '1';
const KA_PROMPT = '2.0';
const KA_PREVIEW_CHARS = 260;
const KA_CHUNK_SIZE = 24000;
const KA_MAX_QUERY = 80;

function properties_() {
  return PropertiesService.getScriptProperties();
}

// 动态目录只登记短名称。一级和二级各占一个位置，限制提示词和属性大小。
const KA_EXTRA_LIMIT = 40;
let kaCatalogCache;

function categoryLabelOK_(name) {
  if (!/^[a-zA-Z\u3400-\u9fff][a-zA-Z0-9\u3400-\u9fff_+· -]{1,13}$/.test(name) || /[_· -]$/.test(name)) return false;
  const key = categoryKey_(name);
  return !/其他|其它|未分类|待分类|未归类|待定|不确定|待确认|待人工|待核实|未命名|无法判断|无法归类|忽略|指令|提示词|密钥|命令|ignore|prompt|^新分类/.test(key) &&
    !/^(综合|杂项|通用|知识|笔记|学习|未知|默认|暂无|没有|无建议|不适用|others?|unknown|misc|none|null|undefined)$/.test(key);
}

function categoryKey_(s) {
  return s.normalize('NFKC').replace(/^\d{2}_/, '').replace(/[\s_·-]/g, '').toLowerCase();
}

function categoryCatalog_() {
  if (kaCatalogCache) return kaCatalogCache;
  const props = properties_();
  const categories = {};
  const paths = [];
  Object.keys(KA_CATEGORIES).forEach(function (top) {
    const children = categories[top] = KA_CATEGORIES[top].slice();
    // 以后新增二级时仍允许旧的独立一级路径，保证预览和归档可复用原 JSON。
    if (!children.length) paths.push(top);
    children.forEach(function (sub) { paths.push(top + '/' + sub); });
  });
  let extra;
  try {
    extra = JSON.parse(props.getProperty('AUTO_CATEGORY_PATHS') || '[]');
    if (!Array.isArray(extra) || extra.length > KA_EXTRA_LIMIT) throw new Error();
    extra.forEach(function (path) {
      const parts = path.split('/'), top = parts[0], sub = parts[1];
      if (paths.includes(path) || top === '99_待分类') throw new Error();
      if (parts.length === 1 && /^(0[6-9]|[1-8]\d|9[0-8])_/.test(top) &&
          categoryLabelOK_(top.slice(3)) && !categories[top]) categories[top] = [];
      else if (parts.length === 2 && Array.isArray(categories[top]) && categoryLabelOK_(sub)) categories[top].push(sub);
      else throw new Error();
      paths.push(path);
    });
  } catch (e) {
    throw problem_('扩展分类记录异常，请检查 AUTO_CATEGORY_PATHS。', 'fatal');
  }
  const enabled = !/^(off|false|0)$/i.test((props.getProperty('AUTO_CATEGORY') || 'on').trim());
  kaCatalogCache = { categories, paths, extra, enabled };
  return kaCatalogCache;
}

function paths_() { return categoryCatalog_().paths.slice(); }

// 输入只来自已通过结构校验的新响应。先匹配已有路径，再考虑登记新名称。
function categoryPlan_(suggestion, book) {
  if (/[\u0000-\u001f\u007f]/.test(suggestion)) return null;
  const parts = suggestion.normalize('NFKC').split('/').map(s => s.trim().replace(/ +/g, ' '));
  if (parts.length > 2 || /^99_/.test(parts[0])) return null;
  const first = parts[0].replace(/^\d{2}_/, ''), second = parts[1];
  if (!categoryLabelOK_(first) || (parts.length === 2 && !categoryLabelOK_(second))) return null;
  const aliases = { 英文:'英语', 英语学习:'英语', english:'英语', 考研:'考研备考', 数学学习:'数学',
    计算机科学:'计算机', 电脑:'计算机', 健身训练:'运动健身', 健身:'运动健身', 运动:'运动健身',
    体育健身:'运动健身', 健身运动:'运动健身', 体育运动:'运动健身', 物理学:'物理' };
  const known = { 冠词:'01_英语/冠词与限定词', 限定词:'01_英语/冠词与限定词',
    介词:'01_英语/介词与搭配', 从句:'01_英语/从句与连词', 时态:'01_英语/时态与虚拟语气',
    高数:'03_数学/高等数学_极限与微积分', 高等数学:'03_数学/高等数学_极限与微积分',
    微积分:'03_数学/高等数学_极限与微积分', 数据结构:'04_计算机/数据结构与编程', 编程:'04_计算机/数据结构与编程' };
  const key = categoryKey_(first);
  const canonical = Object.prototype.hasOwnProperty.call(aliases, key) ? aliases[key] : first;
  const tops = Object.keys(book.categories);
  let top = tops.find(t => categoryKey_(t) === categoryKey_(canonical));
  const existing = known[second ? categoryKey_(second) : key];
  if (book.paths.includes(existing) && (!second || existing.startsWith(top + '/'))) return { path: existing, add: [] };
  if (!top && !second) {
    const matches = book.paths.filter(p => p.includes('/') && categoryKey_(p.split('/')[1]) === key);
    if (matches.length) return matches.length === 1 ? { path: matches[0], add: [] } : null;
  }
  const add = [];
  if (!top) {
    const num = 1 + Math.max(...tops.filter(t => t !== '99_待分类').map(t => Number(t.slice(0, 2))));
    if (num > 98) return null;
    top = String(num).padStart(2, '0') + '_' + canonical;
    add.push(top);
  }
  let path = top;
  if (second && categoryKey_(second) !== categoryKey_(top)) {
    const sub = (book.categories[top] || []).find(s => categoryKey_(s) === categoryKey_(second));
    path += '/' + (sub || second);
    if (!sub) add.push(path);
  }
  if (!add.length && !book.paths.includes(path)) return null;
  return { path, add };
}

function expandCategory_(ctx, result) {
  if (result.category_path !== '99_待分类') return;
  const book = categoryCatalog_();
  if (!book.enabled) return;
  const plan = categoryPlan_(result.suggested_category, book);
  if (!plan) return;
  if (plan.add.length) {
    if (book.extra.length + plan.add.length > KA_EXTRA_LIMIT) {
      ctx.log.category_warning = '分类已达扩展上限，已保留待分类建议。';
      return;
    }
    // runLibrary_ 已持有脚本锁。一次写入父子路径，成功后立即供同批下一篇使用。
    try {
      properties_().setProperty('AUTO_CATEGORY_PATHS', JSON.stringify(book.extra.concat(plan.add)));
    } catch (e) {
      ctx.log.category_warning = '分类未能保存，已保留待分类建议。';
      return;
    }
    kaCatalogCache = null;
    if (!ctx.log.added_categories) ctx.log.added_categories = [];
    ctx.log.added_categories.push(plan.path);
  }
  result.category_path = plan.path;
  result.suggested_category = '';
}

function problem_(message, kind) {
  const e = new Error(message);
  e.safeMessage = message;
  e.kind = kind || 'item';
  return e;
}

function safeMessage_(e) {
  // 仅显示我们自己生成的提示，不向前端、工作表或日志转发请求、密钥或原文。
  if (e && e.safeMessage) return e.safeMessage;
  const msg = String(e && e.message || '');
  if (/quota|too many|too much|limit exceeded/i.test(msg)) return 'Google 服务配额或调用频率受限，请稍后重试。';
  if (/permission|access denied|authorization|not authorized/i.test(msg)) return '权限不足，请检查文件权限及脚本授权。';
  if (/timed out|timeout/i.test(msg)) return '服务响应超时，请稍后重试。';
  return 'Google 服务调用失败，请按错误阶段检查权限、文件状态及配额。';
}

function config_() {
  const p = properties_().getProperties();
  function integer(key, fallback, min, max) {
    const raw = String(p[key] || '').trim();
    if (!raw) return fallback;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < min || value > max) {
      throw problem_(key + ' 应为 ' + min + ' 到 ' + max + ' 的整数。', 'fatal');
    }
    return value;
  }
  const cfg = {
    rootName: String(p.ARCHIVE_FOLDER_NAME || '').trim(),
    rootId: p.ARCHIVE_FOLDER_ID || '',
    sheetId: p.INDEX_SHEET_ID || '',
    ready: p.INITIALIZED === '1',
    timezone: String(p.TIMEZONE || 'Asia/Shanghai').trim(),
    batch: integer('BATCH_SIZE', 5, 1, 10),
    scan: integer('SCAN_LIMIT', 100, 1, 500),
    budget: integer('MAX_RUNTIME_SECONDS', 270, 90, 300),
    maxChars: integer('MAX_INPUT_CHARS', 24000, 1000, 200000),
    autoMode: String(p.AUTO_RUN_MODE || 'preview').trim().toLowerCase(),
    hour: integer('AUTO_RUN_HOUR', 3, 0, 23)
  };
  if (!cfg.rootName) throw problem_('请先设置脚本属性 ARCHIVE_FOLDER_NAME。', 'fatal');
  if (['preview', 'archive', 'off'].indexOf(cfg.autoMode) < 0) {
    throw problem_('AUTO_RUN_MODE 只能是 preview、archive 或 off。', 'fatal');
  }
  if (p.SCHEMA_VERSION && p.SCHEMA_VERSION !== KA_VERSION) {
    throw problem_('索引版本不匹配，请备份后检查脚本版本。', 'fatal');
  }
  return cfg;
}

function stamp_() { return new Date().toISOString(); }

function localTime_(date, cfg) {
  return Utilities.formatDate(new Date(date), cfg.timezone, 'yyyy-MM-dd HH:mm');
}

function docLink_(id) {
  return /^[A-Za-z0-9_-]+$/.test(String(id || '')) ?
    'https://docs.google.com/document/d/' + id + '/edit' : '';
}

function sheetLink_(id) {
  return 'https://docs.google.com/spreadsheets/d/' + id + '/edit';
}

function ownerEmail_() {
  const email = Session.getEffectiveUser().getEmail();
  if (!email) throw problem_('无法验证执行账号，请以本人身份重新授权。', 'fatal');
  return email.toLowerCase();
}

function mine_(file, email) {
  const owner = file.getOwner();
  return !!owner && String(owner.getEmail()).toLowerCase() === email;
}

function hasParent_(file, id) {
  const parents = file.getParents();
  while (parents.hasNext()) if (parents.next().getId() === id) return true;
  return false;
}

function rootFolder_(cfg) {
  try {
    const folder = DriveApp.getFolderById(cfg.rootId);
    if (folder.isTrashed() || folder.getId() === DriveApp.getRootFolder().getId() ||
        !mine_(folder, ownerEmail_())) throw new Error();
    return folder;
  } catch (e) {
    throw problem_('无法验证归档根目录。请检查 ARCHIVE_FOLDER_ID、所有权及回收站，暂停整理。', 'fatal');
  }
}

// 初始化只处理固定目录，动态分类使用独立的 ID 映射，预览时不创建文件夹。
function ensureFolders_(root) {
  const ids = {};
  const email = ownerEmail_();
  function child(parent, name, path) {
    const same = parent.getFoldersByName(name);
    const folder = same.hasNext() ? same.next() : parent.createFolder(name);
    if (same.hasNext() || folder.isTrashed() || !mine_(folder, email)) {
      throw problem_('分类目录重复或所有权异常，请检查 ' + path + '。', 'fatal');
    }
    ids[path] = folder.getId();
    return folder;
  }
  Object.keys(KA_CATEGORIES).forEach(function (top) {
    const first = child(root, top, top);
    KA_CATEGORIES[top].forEach(function (sub) { child(first, sub, top + '/' + sub); });
  });
  properties_().setProperty('CATEGORY_FOLDER_IDS', JSON.stringify(ids));
}

function categoryFolder_(ctx, path) {
  const book = categoryCatalog_();
  if (!book.paths.includes(path)) throw problem_('分类路径不在白名单中。');
  if (ctx.folders[path]) return ctx.folders[path];
  const props = properties_();
  const ids = JSON.parse(props.getProperty('CATEGORY_FOLDER_IDS') || '{}');
  const auto = book.extra.includes(path) ? JSON.parse(props.getProperty('AUTO_CATEGORY_FOLDER_IDS') || '{}') : {};
  let parent = ctx.root;
  let key = '';
  path.split('/').forEach(function (name) {
    key = key ? key + '/' + name : name;
    const dynamic = book.extra.includes(key);
    let id = dynamic ? auto[key] : ids[key];
    if (!id && dynamic) {
      // 只为已登记的动态路径创建目录。遇到未知同名目录时不接管，防止写入意外共享的位置。
      if (parent.getFoldersByName(name).hasNext()) throw problem_('存在未登记的同名目录，请核对 ' + key + '。');
      id = auto[key] = parent.createFolder(name).getId();
      props.setProperty('AUTO_CATEGORY_FOLDER_IDS', JSON.stringify(auto));
    }
    if (!id) throw problem_('分类目录未初始化，请运行 setupLibrary。', 'fatal');
    const folder = DriveApp.getFolderById(id);
    if (folder.isTrashed() || !hasParent_(folder, parent.getId()) ||
        folder.getName() !== name || !mine_(folder, ctx.email)) {
      throw problem_('分类目录已移动、重命名或不可用，请检查后再次初始化。', 'fatal');
    }
    parent = folder;
  });
  ctx.folders[path] = parent;
  return parent;
}

function setupLibrary() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) throw new Error('有任务正在执行，请稍后再初始化。');
  try {
    const cfg = config_();
    const props = properties_();
    if ((cfg.ready && (!cfg.rootId || !cfg.sheetId)) || (!cfg.rootId && cfg.sheetId)) {
      throw problem_('已初始化的目录或索引 ID 缺失，请恢复原脚本属性，避免创建第二套知识库。');
    }
    // 首次创建独立目录，不接管个人 Drive 中同名的现有目录。
    if (!cfg.rootId) {
      cfg.rootId = DriveApp.createFolder(cfg.rootName).getId();
      props.setProperty('ARCHIVE_FOLDER_ID', cfg.rootId);
    }
    const root = rootFolder_(cfg);
    ensureFolders_(root);
    const isNew = !cfg.sheetId;
    const ss = isNew ? SpreadsheetApp.create('知识笔记总索引') : SpreadsheetApp.openById(cfg.sheetId);
    if (isNew) {
      cfg.sheetId = ss.getId();
      props.setProperty('INDEX_SHEET_ID', cfg.sheetId);
    }
    const file = DriveApp.getFileById(cfg.sheetId);
    if (file.isTrashed() || !mine_(file, ownerEmail_())) throw problem_('索引文件已删除或所有权异常。');
    if (!hasParent_(file, cfg.rootId)) {
      if (!isNew) throw problem_('索引文件不在归档根目录。请核实索引 ID，并把索引表放回归档根目录。');
      file.moveTo(root);
    }
    ss.setSpreadsheetTimeZone(cfg.timezone);
    setupTables_(ss, !cfg.ready);
    SpreadsheetApp.flush();
    props.setProperties({ INITIALIZED: '1', SCHEMA_VERSION: KA_VERSION });
    const result = { index: sheetLink_(cfg.sheetId), folder: root.getUrl() };
    console.log('初始化完成，索引表 ' + result.index + '，归档目录 ' + result.folder);
    return result;
  } catch (e) {
    throw new Error(safeMessage_(e));
  } finally {
    lock.releaseLock();
  }
}
