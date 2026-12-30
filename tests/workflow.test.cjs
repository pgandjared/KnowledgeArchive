// 运行 node --test tests/workflow.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { mock, sample, dir } = require('./gas-mock.cjs');
const plain = x=>JSON.parse(JSON.stringify(x));
function prepared(o) { const app=mock(o);app.init();return app; }
function statuses(app) { return Array.from(app.rows(),r=>r.status); }
test('只登记来源不需要 API Key、不读正文，选中预览只发送目标文档',()=>{
  const a=prepared({LLM_API_KEY:''});
  const x=a.source('一','A');a.source('二','B');
  const run=a.api.scanSources();
  assert.equal(run.added_count,2);
  assert.deepEqual(a.reads,[]);
  assert.deepEqual(statuses(a),['pending','pending']);
  assert.equal(a.rows('Content').length,0);
  assert.equal(a.calls.length,0);
  a.props.LLM_API_KEY='placeholder';
  assert.equal(a.api.previewSource('unknown').processed_count,0);
  assert.equal(a.api.previewSource(x.id).preview_count,1);
  assert.equal(a.api.previewSource(x.id).processed_count,0);
  assert.deepEqual(statuses(a),['preview','pending']);
  assert.equal(a.calls.length,1);
  assert.deepEqual(a.reads,[x.id]);
  assert.equal(a.outputs.length,0);
});
test('只需 6 个 gs、2 个 HTML 和仅限自己的项目清单',()=>{
  const names=fs.readdirSync(dir);
  assert.equal(names.length,9);
  assert.equal(names.filter(n=>n.endsWith('.gs')).length,6);
  assert.equal(names.filter(n=>n.endsWith('.html')).length,2);
  const manifest=JSON.parse(fs.readFileSync(path.join(dir,'appsscript.json'),'utf8'));
  assert.deepEqual(manifest.webapp,{access:'MYSELF',executeAs:'USER_DEPLOYING'});
  assert.equal(manifest.runtimeVersion,'V8');
  new Function(fs.readFileSync(path.join(dir,'Client.html'),'utf8').replace(/<\/?script>/g,''));
});
test('初始化可重入，创建完整目录和 4 张表，归档根目录丢失时拒绝重建',()=>{
  const a=prepared();
  const count=Object.keys(a.folders).length;
  a.init();
  assert.equal(count,18);
  assert.equal(Object.keys(a.folders).length,count);
  assert.equal(Object.keys(a.books).length,1);
  assert.equal(a.api.paths_().length,12);
  assert.deepEqual(a.books[a.props.INDEX_SHEET_ID].getSheets().map(s=>s.name),['Index','Notes','Content','RunLogs']);
  a.folders[a.props.ARCHIVE_FOLDER_ID].trashed=true;
  assert.equal(a.api.runPreviewBatch().stop_reason,'任务已停止');
  assert.throws(a.init,/根目录/);
  assert.equal(Object.keys(a.folders).length,count);
});
test('运动健身可直接作为一级分类，预览、检索和目录映射一致',()=>{
  const a=prepared({LLM_FORMAT:'json'});
  const category='05_运动健身';
  const folder=a.folders[JSON.parse(a.props.CATEGORY_FOLDER_IDS)[category]];
  assert.equal(folder.name,category);
  assert.equal(folder.parent.id,a.props.ARCHIVE_FOLDER_ID);
  assert.ok(a.api.noteSchema_().properties.category_path.enum.includes(category));
  const src=a.source('训练安排','如何记录训练强度');
  const note={...sample(),title:'训练日志：记录强度与恢复',category_path:category,
    tags:['训练','恢复'],summary:'记录训练强度和恢复情况。',
    key_points:[{heading:'日志',content:'按日期记录。'}],examples:[],formulas:[],tables:[],pitfalls:[],mnemonics:[]};
  a.respond=()=>({note});
  assert.equal(a.api.runPreviewBatch().preview_count,1);
  assert.ok(a.calls[0].body.messages[0].content.includes(category));
  const page=a.api.getLibraryPage({status:'preview',top:category,q:'恢复'});
  assert.deepEqual(plain(page.categories[category]),[]);
  assert.equal(page.total,1);
  assert.equal(page.items[0].docId,src.id);
  assert.equal(page.items[0].sub,'');
  assert.equal(page.items[0].suggestion,'');
  assert.equal(a.api.getNoteDetail(src.id).data.category_path,category);
  assert.equal(a.api.getLibraryPage({status:'preview',top:'99_待分类'}).total,0);
  assert.equal(a.outputs.length,0);
  assert.equal(a.triggers.length,0);
});
test('全盘扫描仅纳入本人未删除 Docs，按 ID 排除整个归档树和已登记输出',()=>{
  const a=prepared();
  const root=a.folders[a.props.ARCHIVE_FOLDER_ID];
  const nested=a.root.createFolder('普通文件夹').createFolder('第二层');
  const first=a.source('根目录','第一篇');
  const second=a.source('嵌套','第二篇',{parent:nested});
  a.source('回收站','不许发送',{trashed:true});
  a.source('他人的','不许发送',{owner:'other@example.test'});
  a.source('归档根目录','不许发送',{parent:root});
  a.source('归档任意子目录','不许发送',{parent:root.createFolder('私有').createFolder('多层')});
  const log=a.api.runArchiveBatch();
  assert.equal(log.done_count,2);
  assert.match(a.query,/'me' in owners/);
  assert.match(a.query,/trashed = false/);
  assert.match(a.query,/application\/vnd.google-apps.document/);
  assert.equal(a.calls.some(c=>c.payload.includes('不许发送')),false);
  assert.equal(a.outputs[0].parent.name,'高等数学_极限与微积分');
  assert.ok(a.outputs[0].contents.join().includes(first.id));
  assert.ok(a.outputs[0].contents.some(t=>Array.isArray(t)));
  assert.ok(a.outputs[0].contents.join().includes('$$\\sin'));
  a.outputs[0].parent=a.root;
  assert.equal(a.api.runArchiveBatch().processed_count,0);
  assert.equal(a.calls.length,2);
  assert.equal(second.parent,nested);assert.equal(first.parent,a.root);
  assert.deepEqual(a.mutations,[]);
});
test('标签页缺失、空、抛错和部分失败均回退 getBody 且不重复首段，支持子标签',()=>{
  const {api}=mock();
  const body=s=>({getText:()=>s});
  const tab=(name,children=[])=>({getTitle:()=>name,asDocumentTab:()=>({getBody:()=>body(name+'正文')}),getChildTabs:()=>children});
  for(const getTabs of [undefined,()=>[],()=>{throw new Error();},()=>[tab('第一'),{}]]){
    const result=api.extractDocument_({getTabs,getBody:()=>body('默认内容')});
    assert.equal(result.text,'默认内容');
    assert.match(result.warning,/getBody/);
  }
  const full=api.extractDocument_({getTabs:()=>[tab('甲',[tab('乙')]),tab('丙')]});
  assert.equal(full.text,'# 甲\n甲正文\n\n## 乙\n乙正文\n\n# 丙\n丙正文');
  assert.equal(full.warning,'');
});
test('结构化提取段落、列表层级和表格，非文本对象给出提示',()=>{
  const {api}=mock();
  const nodes=[{getType:()=> 'PARAGRAPH',asParagraph:()=>({getText:()=> '概念',getHeading:()=> 'HEADING2',
    getNumChildren:()=>1,getChild:()=>({getType:()=> 'INLINE_IMAGE'})})},
    {getType:()=> 'LIST_ITEM',asListItem:()=>({getText:()=> '描述',getNestingLevel:()=>1,getListId:()=> 'a',getGlyphType:()=> 'NUMBER'})},
    {getType:()=> 'TABLE',asTable:()=>({getNumRows:()=>2,getRow:r=>({getNumCells:()=>2,getCell:c=>({getText:()=>String(r)+c})})})}];
  const notes=[];
  const result=api.extractBody_({getNumChildren:()=>3,getChild:i=>nodes[i]},notes);
  assert.equal(result,'## 概念\n  1. 描述\n| 00 | 01 |\n| --- | --- |\n| 10 | 11 |');
  assert.equal(notes.length,1);
});
test('清洗 Gemini 标记、转义字符、公式、普通括号，并保护代码与列表缩进',()=>{
  const {api}=mock();
  const input='<!-- end list -->[span_0](start_span)\\*重点\\* \\_a\\_ \\[备注\\][span_0](end_span)\r\n\r\n\r\n  - 列表\n\\(x^2\\) \\[\\\\frac{1}{2}\\]\n`\\_raw\\_`';
  const expected='*重点* _a_ [备注]\n\n  - 列表\n$x^2$ $$\\frac{1}{2}$$\n`\\_raw\\_`';
  const result=api.cleanBody_(input);
  assert.equal(result,expected);
  assert.equal(api.cleanBody_(result),result);
  assert.equal(api.cleanBody_('\\\\[y_2\\\\]'), '$$y_2$$');
  assert.equal(api.cleanBody_('```\n\\*aaa\\*\n```'),'```\n\\*aaa\\*\n```');
});
test('预览并去重，单篇确认复用缓存，正式落盘后所有副本回填同一链接',()=>{
  const a=prepared();
  const x=a.source('为啥不能替换','\\*重点\\*');
  a.source('副本 A','*重点*');
  a.source('副本 B','*重点*\n<!-- end list -->');
  const preview=a.api.runBatch();
  assert.equal(preview.preview_count,1);assert.equal(preview.duplicate_count,2);
  assert.deepEqual(statuses(a),['preview','duplicate','duplicate']);
  assert.equal(a.outputs.length,0);assert.equal(a.calls.length,1);
  assert.equal(a.rows('Notes').length,1);
  assert.equal(a.rows('Content').filter(r=>r.content_type==='cleaned').length,1);
  assert.equal(new Set(a.rows().map(r=>r.master_note_id)).size,1);
  assert.ok(a.rows().every(r=>!r.archived_url));
  const {noteId}=a.api.getNoteDetail(x.id);
  assert.equal(a.api.approvePreview(noteId).done_count,1);
  assert.equal(a.api.approvePreview(noteId).processed_count,0);
  assert.equal(a.outputs.length,1);assert.equal(a.calls.length,1);
  assert.deepEqual(statuses(a),['done','duplicate','duplicate']);
  assert.ok(a.rows().every(r=>r.archived_url===a.api.docLink_(a.outputs[0].id)));
  x.text='归档后不覆盖';
  assert.equal(a.api.runArchiveBatch().processed_count,0);
  assert.equal(a.calls.length,1);
  assert.equal(a.api.getLibraryPage({}).items.length,1);
});
test('完整 SHA-256 先于截断，跨 Unicode 边界分块无损，预览列 ≤260，公式注入防护',()=>{
  const a=prepared({ MAX_INPUT_CHARS:'1000' });
  const long='='+'长'.repeat(23998)+'🧡'+'文'.repeat(26000);
  const sha=s=>crypto.createHash('sha256').update(s,'utf8').digest('hex');
  a.source('=IMPORTXML("x")',long+'A');
  a.source('同前缀不同末尾',long+'B');
  a.source('副本',long+'B');
  a.api.runPreviewBatch();
  const rows=a.rows();
  assert.deepEqual(statuses(a),['preview','preview','duplicate']);
  assert.equal(rows[0].content_hash,sha(long+'A'));
  assert.notEqual(rows[0].content_hash,rows[1].content_hash);
  assert.equal(a.api.getContent_(a.db(),'cleaned:'+sha(long+'A')),long+'A');
  assert.equal(rows[0].original_title,'=IMPORTXML("x")');
  assert.ok(rows.every(r=>r.cleaned_content.length<=260 && r.is_truncated));
  assert.ok(a.calls.every(c=>JSON.parse(c.body.messages[1].content).body.length<=1000));
  assert.equal(a.calls.length,2);
  assert.ok(a.rows('Content').every(r=>r.chunk_content.length<=24000));
  assert.ok(a.rows('Content').every(r=>!(/[\ud800-\udbff]$/.test(r.chunk_content))));
});
test('兼容 API 请求格式，OpenAI / Gemini / JSON 模式，不传请求超时参数或密钥到页面',()=>{
  for (const [provider,format] of [['openai','schema'],['gemini','schema'],['openai','json'],['gemini','prompt']]) {
    const a=prepared({ LLM_PROVIDER:provider, LLM_FORMAT:format });
    a.source('原标题','这里是正文');
    assert.equal(a.api.runPreviewBatch().preview_count,1);
    const c=a.calls[0];
    assert.ok(!('timeout' in c)&&!('timeoutSeconds' in c));
    assert.equal(c.followRedirects,false);
    if(provider==='gemini'){
      assert.match(c.url,/models\/demo:generateContent$/);
      assert.equal(c.headers['x-goog-api-key'],a.props.LLM_API_KEY);
      assert.equal(!!c.body.generationConfig.responseJsonSchema,format==='schema');
    }else{
      assert.match(c.url,/\/v1\/chat\/completions$/);
      assert.equal(c.body.response_format.type,format==='schema'?'json_schema':'json_object');
      assert.equal(c.headers.Authorization,'Bearer '+a.props.LLM_API_KEY);
    }
    assert.ok(!JSON.stringify([a.logs,a.api.getLibraryPage({}),a.rows(),a.rows('RunLogs')]).includes(a.props.LLM_API_KEY));
  }
});
test('异常隔离，模型限流后同一内容不被副本再次请求，重试保持预览意图',()=>{
  const a=prepared();
  a.source('失败的主文档','一');
  a.source('副本','一');
  a.source('别的文档','二');
  a.source('空白','<!-- end list -->');
  a.respond=(_,n)=>n===1?{code:429}:{};
  const run=a.api.runPreviewBatch();
  assert.equal(run.error_count,2);assert.equal(run.processed_count,4);assert.equal(run.llm_calls,2);
  assert.deepEqual(statuses(a),['error','duplicate','preview','error']);
  assert.equal(a.rows()[0].error_stage,'llm');
  assert.ok(a.rows()[0].next_retry_at);
  assert.equal(a.api.retryFailedBatch().preview_count,1);
  assert.equal(a.calls.length,3);assert.equal(a.outputs.length,0);
  assert.ok(a.rows()[1].new_title);
});
test('API 凭据拒绝时停止本批，错误和日志没有密钥或供应商响应正文',()=>{
  const a=prepared();
  a.source('一','A');a.source('二','B');
  a.respond=()=>({code:401,raw:a.props.LLM_API_KEY});
  assert.equal(a.api.runArchiveBatch().stop_reason,'任务已停止');
  assert.equal(a.calls.length,1);assert.deepEqual(statuses(a),['error','pending']);
  assert.ok(!JSON.stringify([a.logs,a.rows(),a.rows('RunLogs')]).includes(a.props.LLM_API_KEY));
  assert.equal(a.locked,false);
});
test('不接受未知分类、漏字段、空摘要、额外字段、非矩形表格、未配对公式、截断或恶意 HTML',()=>{
  const {api}=mock();
  for(const change of [
    n=>n.category_path='01_英语/高等数学',n=>delete n.summary,n=>n.summary=' ',n=>n.extra=true,
    n=>n.tables[0].rows[0]=['短行'],n=>n.summary='公式 $x^2',n=>n.pitfalls=['<script>evil</script>'],
    n=>n.category_path='99_待分类',n=>n.title='为啥不能换？'
  ]){
    const note=sample();change(note);
    assert.throws(()=>api.checkNote_(note));
  }
  const note=sample();
  note.category_path='99_待分类';note.suggested_category='物理/力学';
  assert.equal(api.checkNote_(note).category_path,'99_待分类');
  assert.throws(()=>api.decodeResult_({provider:'openai'},{choices:[{finish_reason:'length',message:{content:'{}'}}]}));
});
test('扫描游标和批次数量相互独立，令牌过期后重新扫描不漏项、不重复',()=>{
  const a=prepared({SCAN_LIMIT:'2',BATCH_SIZE:'1'});
  for(let i=0;i<5;i++)a.source('文档'+i,'文档正文'+i);
  assert.equal(a.api.runPreviewBatch().processed_count,1);
  assert.ok(a.props.SCAN_CONTINUATION_TOKEN);
  assert.deepEqual(statuses(a),['preview','pending']);
  a.props.SCAN_CONTINUATION_TOKEN='invalid-token';
  for(let n=0;n<5;n++)a.api.runPreviewBatch();
  assert.equal(a.rows().length,5);assert.equal(a.calls.length,5);
  assert.ok(statuses(a).every(s=>s==='preview'));
  a.locked=true;
  assert.equal(a.api.runArchiveBatch().busy,true);
  assert.equal(a.outputs.length,0);
});
test('模拟创建后写入中断，恢复使用同一归档 ID，无需二次模型请求',()=>{
  const a=prepared();
  a.source('测试一','内容1');
  a.failWriting=true;
  assert.equal(a.api.runArchiveBatch().error_count,1);
  assert.equal(a.rows('Notes')[0].archive_stage,'created');
  assert.equal(a.outputs.length,1);
  a.failWriting=false;
  assert.equal(a.api.retryFailedBatch().done_count,1);
  assert.equal(a.calls.length,1);assert.equal(a.outputs.length,1);
  assert.equal(a.rows()[0].archived_doc_id,a.outputs[0].id);
  assert.equal(a.rows('Notes')[0].archive_stage,'completed');
  assert.deepEqual(a.mutations,[]);
});
test('错误的临时标识或来源 ID 不能触发写入，已创建草稿不会变成新来源',()=>{
  const a=prepared();
  const src=a.source('受保护的原文','一');
  a.failWriting=true;
  a.api.runArchiveBatch();
  a.failWriting=false;
  const n=a.rows('Notes')[0];
  n.archived_doc_id=src.id;
  a.api.save_(a.db(),'Notes',n);
  assert.equal(a.api.retryFailedBatch().error_count,1);
  assert.deepEqual(a.mutations,[]);
  assert.equal(src.name,'受保护的原文');
  assert.equal(a.outputs.length,1);
  assert.equal(a.api.runPreviewBatch().added_count,0);
});
test('笔记已完成但来源索引未写入，下一批自动修复状态和副本链接',()=>{
  const a=prepared();
  a.source('一','内容');a.source('副本','内容');
  a.api.runArchiveBatch();
  const [first,copy]=a.rows();
  first.status='pending';first.archived_url=copy.archived_url='';
  a.api.save_(a.db(),'Index',first);a.api.save_(a.db(),'Index',copy);
  a.api.runArchiveBatch();
  assert.deepEqual(statuses(a),['done','duplicate']);
  assert.ok(a.rows().every(r=>r.archived_url));
  assert.equal(a.outputs.length,1);
});
test('预览时正文被修改，旧内容交由副本继承，新内容须重新确认',()=>{
  const a=prepared();
  const src=a.source('原文','v1');a.source('副本','v1');
  a.api.runPreviewBatch();
  const oldId=a.rows()[0].master_note_id;
  src.text='v2';
  const log=a.api.approvePreview(oldId);
  assert.equal(log.preview_count,1);
  assert.equal(a.calls.length,2);assert.equal(a.outputs.length,0);
  assert.deepEqual(statuses(a),['preview','pending']);
  assert.notEqual(a.rows()[0].master_note_id,oldId);
  a.api.runPreviewBatch();
  assert.deepEqual(statuses(a),['preview','preview']);
  assert.equal(a.rows()[1].master_note_id,oldId);
  assert.equal(a.calls.length,2);
});
test('每日任务可重复安装、关闭，只整理新文档，跳过已预览项',()=>{
  const a=prepared({AUTO_RUN_MODE:'archive',AUTO_RUN_HOUR:'5'});
  a.api.installDailyTrigger();a.api.installDailyTrigger();
  assert.equal(a.triggers.length,1);assert.equal(a.triggers[0].hour,5);
  a.source('已有预览','第一篇');a.api.runPreviewBatch();
  a.source('未预览','第二篇');a.api.dailyJob();
  assert.deepEqual(statuses(a),['preview','done']);
  assert.equal(a.outputs.length,1);
  a.props.AUTO_RUN_MODE='off';a.api.installDailyTrigger();
  assert.equal(a.triggers.length,0);
});
test('正文关键词、标签、原标题、一级与二级筛选、翻页、跨块查找均有效',()=>{
  const a=prepared({BATCH_SIZE:'10'});
  for(let n=0;n<22;n++)a.source('提问-'+n,'正文-'+n);
  for(let i=0;i<3;i++)a.api.runArchiveBatch();
  assert.equal(a.api.getLibraryPage({q:'误差阶'}).total,22);
  assert.equal(a.api.getLibraryPage({q:'提问-21'}).total,1);
  assert.equal(a.api.getLibraryPage({q:'泰勒 展开'}).total,22);
  assert.equal(a.api.getLibraryPage({top:'01_英语'}).total,0);
  assert.equal(a.api.getLibraryPage({top:'03_数学',sub:'高等数学_极限与微积分'}).total,22);
  assert.equal(a.api.getLibraryPage({}).items.length,20);
  assert.equal(a.api.getLibraryPage({offset:20}).items.length,2);
  const db=a.db();
  a.api.putContent_(db,'example','search','a'.repeat(23999)+'边界查找');
  assert.ok(a.api.findBodyHashes_(db,'边界查找').example);
  assert.equal(a.api.getRecentRuns().length,3);
});
test('软截止保留任务意图和已保存的模型结果，恢复时零新增请求',()=>{
  const a=prepared();
  a.source('时间控制','一个正文');
  const requireTime=a.api.requireTime_;
  a.api.requireTime_=(ctx,sec)=>{
    if(sec===25)ctx.deadline=Date.now()+3000;
    return requireTime(ctx,sec);
  };
  assert.match(a.api.runArchiveBatch().stop_reason,/时间预算/);
  assert.equal(a.rows()[0].status,'pending');
  assert.equal(a.rows('Notes')[0].archive_stage,'generated');
  assert.equal(a.calls.length,1);assert.equal(a.outputs.length,0);
  a.api.requireTime_=requireTime;
  assert.equal(a.api.runArchiveBatch().done_count,1);
  assert.equal(a.calls.length,1);assert.equal(a.outputs.length,1);
});

function olderPreview() {
  const a=prepared({AUTO_RUN_MODE:'off',LLM_FORMAT:'json'});
  const src=a.source('原题','正文甲'), copy=a.source('副本','正文甲');
  a.source('不处理','正文乙');
  a.api.scanSources();
  a.respond=()=>({note:{...sample(),pitfalls:['仅在旧版出现']}});
  a.api.previewSource(src.id);
  a.api.previewSource(copy.id);
  const note=a.rows('Notes')[0];
  note.prompt_version='1.0';
  a.api.save_(a.db(),'Notes',note);
  a.respond=()=>({note:{...sample(),title:'等价替换：先核对误差阶',pitfalls:['新版校对结果']}});
  return {a,src,copy,note,id:note.note_id};
}

test('新版提示词校对错误、压缩标题，长度规则不影响旧版笔记',()=>{
  const {api}=mock();
  const prompt=api.instructions_(api.noteSchema_(),'json');
  for(const phrase of ['反例','待核实','语境','全世界唯一','交叉检查','28 个字符']) assert.ok(prompt.includes(phrase));
  const n=sample();
  n.title='主题：'+'长'.repeat(26);
  assert.equal(api.checkNote_(n).title,n.title);
  const decode=()=>api.decodeResult_({provider:'openai'},{choices:[{message:{content:JSON.stringify(n)},finish_reason:'stop'}]});
  assert.throws(decode,/精简/);
  n.title='知识点：要点：补充';
  assert.throws(decode,/精简/);
  n.title='英语冠词：特指、泛指与零冠词';
  assert.equal(decode().title,n.title);
});

test('只更新指定旧预览一次，搜索和归档均采用新版',()=>{
  const {a,src,copy,note,id}=olderPreview();
  assert.equal(a.api.getNoteDetail(src.id).canRevise,true);
  assert.equal(a.api.getNoteDetail(copy.id).canRevise,false);
  assert.equal(a.api.revisePreview('unknown').llm_calls,0);
  a.reads.length=0;
  const report=a.api.revisePreview(id);
  assert.equal(report.preview_count,1,report.message);
  assert.equal(report.scanned_count,0);
  assert.equal(report.processed_count,1);
  assert.equal(report.done_count,0);
  assert.equal(report.llm_calls,1);
  assert.deepEqual(a.reads,[src.id]);
  assert.equal(JSON.parse(a.calls.at(-1).body.messages[1].content).body,'正文甲');
  assert.deepEqual(statuses(a),['preview','duplicate','pending']);
  assert.equal(a.rows('Notes').length,1);
  assert.equal(a.rows('Notes')[0].note_id,id);
  assert.equal(a.rows('Notes')[0].content_hash,note.content_hash);
  for(const file of [src,copy]) {
    const d=a.api.getNoteDetail(file.id);
    assert.equal(d.title,'等价替换：先核对误差阶');
    assert.equal(d.data.title,d.title);
    assert.equal(d.canRevise,false);
    assert.equal(d.promptVersion,'2.0');
    assert.equal(d.archivedUrl,'');
  }
  assert.match(a.api.getContent_(a.db(),note.note_json),/仅在旧版出现/);
  assert.equal(a.api.getLibraryPage({q:'仅在旧版出现',status:'preview'}).total,0);
  assert.equal(a.api.getLibraryPage({q:'新版校对结果',status:'preview'}).total,1);
  assert.equal(a.api.revisePreview(id).processed_count,0);
  assert.equal(a.calls.length,2);
  assert.deepEqual([a.outputs.length,a.mutations.length,a.triggers.length],[0,0,0]);
  assert.equal(a.api.approvePreview(id).done_count,1);
  assert.ok(a.outputs[0].contents.join().includes('新版校对结果'));
  assert.equal(a.api.revisePreview(id).processed_count,0);
  assert.equal(a.calls.length,2);
});

test('重做前后检查来源，权限异常、模型错误或内容改变时旧预览可读',()=>{
  for(const scenario of ['changed','moving','badJSON','busy','draft','tooLong','changedDuring','unauthorized']) {
    const {a,src,note,id}=olderPreview();
    if(scenario==='changed')src.text='更改后的原文';
    if(scenario==='moving')src.parent=a.folders[a.props.ARCHIVE_FOLDER_ID];
    if(scenario==='badJSON')a.respond=()=>({raw:'{no}'});
    if(scenario==='busy')a.locked=true;
    if(scenario==='draft'){note.archive_marker='interrupted';a.api.save_(a.db(),'Notes',note);}
    if(scenario==='tooLong')a.respond=()=>({note:{...sample(),title:'主题：'+'长'.repeat(40)}});
    if(scenario==='changedDuring')a.respond=()=>{src.modified=new Date(Date.now()+10000);return {};};
    if(scenario==='unauthorized')a.respond=()=>({code:401});
    const before=plain([a.rows(),a.rows('Notes')]);
    const r=a.api.revisePreview(id);
    assert.equal(r.llm_calls||0,['badJSON','tooLong','changedDuring','unauthorized'].includes(scenario)?1:0,scenario);
    assert.equal(r.preview_count||0,0);
    assert.deepEqual(plain([a.rows(),a.rows('Notes')]),before,scenario);
    assert.equal(a.api.getNoteDetail(src.id).data.pitfalls[0],'仅在旧版出现');
    assert.deepEqual([a.outputs.length,a.mutations.length,a.triggers.length],[0,0,0]);
  }
});

test('切换版本时写索引失败可还原，已验证的新内容重试不再次计费',()=>{
  const {a,src,id}=olderPreview();
  const save=a.api.save_;
  let fail=true;
  a.api.save_=(db,name,r)=>{
    if(name==='Index'&&fail){fail=false;throw new Error('interrupted');}
    return save(db,name,r);
  };
  assert.equal(a.api.revisePreview(id).error_count,1);
  assert.equal(a.api.getNoteDetail(src.id).data.pitfalls[0],'仅在旧版出现');
  assert.equal(a.api.getLibraryPage({status:'preview',q:'新版校对结果'}).total,0);
  const resumed=a.api.revisePreview(id);
  assert.equal(resumed.llm_calls,0);assert.equal(resumed.preview_count,1);
  assert.equal(a.api.getNoteDetail(src.id).data.pitfalls[0],'新版校对结果');
  assert.equal(a.calls.length,2);assert.equal(a.outputs.length,0);
});

function suggestCategory(suggestion) {
  return {note:{...sample(),category_path:'99_待分类',suggested_category:suggestion}};
}

test('新分类在同批次生效，副本、检索和详情共用最终分类，正式归档才建目录',()=>{
  const a=prepared({LLM_FORMAT:'json'});
  const top='06_物理', sub='力学', path=top+'/'+sub;
  const count=Object.keys(a.folders).length;
  assert.equal(a.api.getLibraryPage({}).autoCategory,true);
  a.source('第一篇','甲');a.source('副本','甲');a.source('第二篇','乙');
  a.respond=(_,i)=>i===1?suggestCategory('物理/力学'):{note:{...sample(),category_path:path}};
  const run=a.api.runPreviewBatch();
  assert.deepEqual([run.preview_count,run.duplicate_count,run.llm_calls],[2,1,2]);
  assert.ok(a.calls[1].body.messages[0].content.includes(path));
  assert.deepEqual(statuses(a),['preview','duplicate','preview']);
  assert.equal(a.rows('Notes').length,2);
  for(const r of a.rows()){
    const detail=a.api.getNoteDetail(r.doc_id);
    assert.deepEqual([r.category,r.subcategory,r.suggested_category],[top,sub,'']);
    assert.equal(detail.data.category_path,path);
    assert.equal(detail.data.suggested_category,'');
  }
  assert.equal(a.api.getLibraryPage({status:'preview',top,sub,q:path}).total,2);
  assert.deepEqual([Object.keys(a.folders).length,a.outputs.length,a.triggers.length],[count,0,0]);
  const [first,second]=a.rows('Notes');
  assert.equal(a.api.approvePreview(first.note_id).done_count,1);
  const folder=a.outputs[0].parent;
  assert.deepEqual([folder.name,folder.parent.name,folder.parent.parent.id],[sub,top,a.props.ARCHIVE_FOLDER_ID]);
  a.init();
  assert.equal(a.api.approvePreview(second.note_id).done_count,1);
  assert.equal(a.outputs[1].parent.id,folder.id);
  assert.equal(Object.keys(a.folders).length,count+2);
  assert.equal(a.calls.length,2);
});

test('一级分类首次扩展子类后，旧一级笔记仍可读；关闭开关保留已登记的分类',()=>{
  const a=prepared();
  const suggestions=['物理','03_数学/线性代数','05_运动健身/力量训练'];
  const old=a.source('旧训练笔记','旧内容');
  suggestions.forEach(s=>a.source(s,s));
  a.respond=(_,i)=>i===1?{note:{...sample(),category_path:'05_运动健身'}}:suggestCategory(suggestions[i-2]);
  assert.equal(a.api.runPreviewBatch().preview_count,4);
  a.api.setAutoCategory(false);
  const page=a.api.getLibraryPage({status:'preview'});
  assert.equal(page.autoCategory,false);
  assert.ok(page.categories['03_数学'].includes('线性代数'));
  assert.ok(page.categories['05_运动健身'].includes('力量训练'));
  assert.ok(page.categories['06_物理']);
  assert.equal(a.api.getNoteDetail(old.id).data.category_path,'05_运动健身');
  assert.deepEqual(Array.from(a.rows(),r=>a.api.getNoteDetail(r.doc_id).data.category_path),
    ['05_运动健身','06_物理','03_数学/线性代数','05_运动健身/力量训练']);
});

test('开关只影响新响应，重新开启后不改写已有待分类缓存',()=>{
  const a=prepared();
  a.api.setAutoCategory(false);
  const old=a.source('旧预览','甲');
  a.respond=()=>suggestCategory('物理');
  assert.equal(a.api.runPreviewBatch().preview_count,1);
  assert.equal(a.api.getNoteDetail(old.id).category,'99_待分类');
  a.api.setAutoCategory(true);
  assert.equal(a.api.getLibraryPage({}).autoCategory,true);
  const fresh=a.source('新预览','乙');
  assert.equal(a.api.runPreviewBatch().preview_count,1);
  assert.equal(a.api.getNoteDetail(fresh.id).category,'06_物理');
  assert.equal(a.api.approvePreview(a.api.getNoteDetail(old.id).noteId).done_count,1);
  assert.equal(a.outputs[0].parent.name,'99_待分类');
  assert.equal(a.calls.length,2);
});

test('含糊、越界和多层建议留待分类，既不污染分类表也不导致预览失败',()=>{
  const a=prepared();
  const initial=plain(a.api.getLibraryPage({}).categories);
  const unsafe=['其他','../逃逸','物理/力学/第三层','待人工判断'];
  unsafe.forEach((s,i)=>a.source('建议'+i,s));
  a.respond=(_,i)=>suggestCategory(unsafe[i-1]);
  assert.equal(a.api.runPreviewBatch().preview_count,unsafe.length);
  assert.deepEqual(plain(a.api.getLibraryPage({}).categories),initial);
  assert.ok(a.rows().every(r=>r.category==='99_待分类'&&!r.subcategory));
  assert.deepEqual(Array.from(a.rows(),r=>r.suggested_category),unsafe);
  assert.equal(a.calls.length,unsafe.length);
});

test('常见别名、全角分隔符与大小写差异复用同一条路径，不额外编号',()=>{
  const a=prepared({BATCH_SIZE:'10'});
  const suggestions=['物理学/力学','物理／力学','数学/微积分','英语/冠词','健身','计算机科学/SQL','04_计算机/sql','生物'];
  suggestions.forEach((s,i)=>a.source('主题'+i,'文章'+i));
  a.respond=(_,i)=>suggestCategory(suggestions[i-1]);
  const r=a.api.runPreviewBatch();
  assert.equal(r.llm_calls,8);
  assert.deepEqual(plain(r.added_categories),['06_物理/力学','04_计算机/SQL','07_生物']);
  assert.deepEqual(Array.from(a.rows(),row=>a.api.getNoteDetail(row.doc_id).data.category_path),
    ['06_物理/力学','06_物理/力学','03_数学/高等数学_极限与微积分','01_英语/冠词与限定词',
      '05_运动健身','04_计算机/SQL','04_计算机/SQL','07_生物']);
  assert.deepEqual(a.mutations,[]);
});

test('扩展配额不够时整组父子路径回退，无半条记录；关闭开关与批次互斥',()=>{
  const paths=Array.from({length:39},(_,i)=>'03_数学/分支'+i);
  const a=prepared({AUTO_CATEGORY_PATHS:JSON.stringify(paths)});
  a.locked=true;
  assert.throws(()=>a.api.setAutoCategory(false),/正在整理/);
  a.locked=false;
  assert.throws(()=>a.api.setAutoCategory('false'));
  a.source('原始','甲');a.source('最后一个位置','乙');a.source('已满','丙');
  a.respond=(_,i)=>suggestCategory(['物理/力学','化学','生物'][i-1]);
  const r=a.api.runPreviewBatch();
  assert.equal(r.preview_count,3);
  assert.ok(r.category_warning);
  assert.deepEqual(Array.from(a.rows(),x=>x.category),['99_待分类','06_化学','99_待分类']);
  assert.deepEqual(JSON.parse(a.props.AUTO_CATEGORY_PATHS),paths.concat('06_化学'));
});

test('写分类属性失败时保留待分类建议，原文与搜索内容仍可访问',()=>{
  const a=prepared();
  const props=a.api.properties_(), put=props.setProperty;
  props.setProperty=function(k,v){if(k==='AUTO_CATEGORY_PATHS')throw new Error('quota');return put.call(this,k,v);};
  const src=a.source('文档','甲');
  a.respond=()=>suggestCategory('物理');
  const r=a.api.runPreviewBatch();
  assert.equal(r.preview_count,1);
  assert.ok(r.category_warning);
  const d=a.api.getNoteDetail(src.id);
  assert.deepEqual([d.category,d.suggestion],['99_待分类','物理']);
  assert.equal(a.api.getLibraryPage({status:'preview',q:'物理'}).total,1);
  assert.equal(a.calls.length,1);
});

test('拒绝接管未登记同名目录，拒绝向已移动的动态目录写入',()=>{
  for(const conflict of ['same','moved']){
    const a=prepared();
    a.source('第一篇','甲');a.source('第二篇','乙');
    a.respond=()=>suggestCategory('物理');
    a.api.runPreviewBatch();
    const [first,second]=a.rows('Notes');
    if(conflict==='same') a.folders[a.props.ARCHIVE_FOLDER_ID].createFolder('06_物理');
    else {
      assert.equal(a.api.approvePreview(first.note_id).done_count,1);
      a.outputs[0].parent.parent=a.root;
    }
    const count=a.outputs.length;
    assert.equal(a.api.approvePreview(second.note_id).error_count,1);
    assert.equal(a.outputs.length,count);
    assert.equal(a.calls.length,2);
    assert.deepEqual(a.mutations,[]);
  }
});
