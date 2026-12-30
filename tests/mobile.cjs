// 可选 UI 验证。需 Playwright 和 Chrome，模拟 RPC 只在此进程内执行。
const fs=require('node:fs'), path=require('node:path'),assert=require('node:assert/strict');
const {mock,sample,dir}=require('./gas-mock.cjs');
const {chromium}=require('playwright');
const preview=path.join(dir,'../preview');
const capture=process.argv.includes('--capture');
const offline=process.argv.includes('--offline');
const app=mock({BATCH_SIZE:'5'});
const read=(name)=>fs.readFileSync(path.join(dir,name),'utf8');
const html=read('Index.html').replace('<?!= clientScript_(); ?>',()=>read('Client.html'));
const rpc = () => {
  function bridge(ok,fail) {
    return new Proxy({}, {get(_,key) {
      if(key==='withSuccessHandler')return cb=>bridge(cb,fail);
      if(key==='withFailureHandler')return cb=>bridge(ok,cb);
      return (...args)=>window.rpc(key,args).then(ok,fail);
    }});
  }
  window.google={script:{run:bridge()}};
};
const override=[
  {title:'英语冠词：特指与泛指的判断方法',category_path:'01_英语/冠词与限定词',
    summary:'说话双方能够识别具体所指时用 the，泛指一类中的某一个时通常用 a 或 an。',tags:['英语语法','冠词','语境']},
  {title:'国际商务专硕备考：396 与 434 科目结构与学习清单',category_path:'02_考研备考/国际商务_396与434',
    summary:'按考试要求拆解知识点，再结合目标院校的科目大纲安排复习。',tags:['考研','国际商务']},
  {title:'等价无穷小替换：加减法主部抵消导致的精度丢失'},
  {title:'二分查找：区间边界的更新规则',category_path:'04_计算机/数据结构与编程',
    summary:'先明确区间是否包含端点，再决定如何更新左右边界。',tags:['算法','二分查找']}
];
function seed() {
  app.init();
  app.respond=(r,n)=>({note:{...sample(),...override[n-1]}});
  app.source('为啥用 the？','文档A');
  app.source('备考怎么安排？','文档B');
  app.source('为啥不能换？','文档C');
  app.source('副本','文档A');
  app.api.runArchiveBatch();
  app.source('二分查找怎么写？','文档D');
  app.api.runPreviewBatch();
  // 固定演示列表次序。
  app.rows().forEach((row,i)=>{row.processed_at=new Date(Date.now()-86400000*(5-i)).toISOString();app.api.save_(app.db(),'Index',row);});
}
(async()=>{
  seed();
  if(capture)fs.mkdirSync(preview,{recursive:true});
  const chrome=process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const browser=await chromium.launch({headless:true,executablePath:fs.existsSync(chrome)?chrome:undefined,
    args:['--disable-background-networking','--disable-breakpad','--disable-sync']});
  try {
    const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,colorScheme:'light',
      isMobile:true,hasTouch:true,locale:'zh-CN',reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error'&&!offline)console.log('browser',m.text().slice(0,200));});
    await page.route('**/*',async route=>{
      const url=route.request().url();
      if (url==='https://knowledge.local.test/')return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
      if (!offline&&url.startsWith('https://cdn.jsdelivr.net/npm/katex@0.19.4/dist/'))return route.continue();
      return route.abort();
    });
    await page.exposeFunction('rpc',(name,args)=>{
      if(!['scanSources','previewSource','revisePreview','runPreviewBatch','runArchiveBatch','retryFailedBatch','approvePreview','getLibraryPage','getRecentRuns','getRunStatus','getNoteDetail','setAutoCategory'].includes(name))throw new Error('unexpected rpc');
      return app.api[name](...args);
    });
    await page.addInitScript(rpc);
    page.setDefaultTimeout(12000);
    await page.goto('https://knowledge.local.test/');
    const s=sel=>page.locator(sel);
    const shot=async (name,fullPage=false)=>{
      if(capture) await page.screenshot({path:path.join(preview,name+'.png'),fullPage});
    };
    const fits=async () => assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'横向溢出');
    await s('.card').first().waitFor();
    assert.equal(await s('.card').count(),3);
    await fits();
    await shot('mobile');
    await s('#theme').click();
    await s('#toast').waitFor({state:'hidden'});
    await shot('dark');
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
    await s('#theme').click();
    await s('#theme').click();
    await s('#toast').waitFor({state:'hidden'});
    await page.setViewportSize({width:320,height:640});await fits();
    await page.setViewportSize({width:1280,height:840});await fits();await shot('desktop');
    await page.setViewportSize({width:390,height:844});
    await s('.tab').filter({hasText:'英语'}).click();
    await s('#subcategory').selectOption('冠词与限定词');
    await s('.card').first().waitFor();
    assert.equal(await s('.card').count(),1);
    await s('.tab').filter({hasText:'全部'}).click();
    await s('#search').fill('等价无穷小替换');
    await page.waitForFunction(()=>document.getElementById('title').textContent.includes('搜索')&&document.querySelectorAll('.card').length===1);
    await s('.card').first().click();
    await s('.detail').waitFor();
    await s('#toast').waitFor({state:'hidden'});
    if(offline) {
      await s('.math-raw').first().waitFor();
      assert.match(await s('.math-raw').first().textContent(),/lim/);
    } else {
      await s('.katex').first().waitFor({timeout:25000});
      await page.evaluate(()=>document.fonts.ready);
      assert.ok(await s('.katex').count()>=3);
    }
    assert.equal(await s('.detail-actions a').count(),2);
    await fits();await shot(offline?'reader-fallback':'reader',true);
    await s('#back').click();
    await s('[data-status=preview]').click();
    await s('.card').first().click();
    await s('.detail .run').click();
    await s('#proceed').click();
    await page.waitForFunction(()=>document.getElementById('n-done').textContent==='4');
    assert.equal(app.calls.length,4);
    await s('#history').click();
    const auto=page.getByRole('switch',{name:'自动扩展分类'});
    await auto.waitFor();
    assert.equal(await auto.getAttribute('aria-checked'),'true');
    await auto.click();await s('.category-switch[aria-checked=false]').waitFor();
    assert.equal(app.api.getLibraryPage({}).autoCategory,false);
    await auto.click();await s('.category-switch[aria-checked=true]').waitFor();
    await fits();await s('#back').click();
    app.source('新的文档','一个新主题');
    await s('#preview').click();await s('#cancel').click();
    assert.equal(app.calls.length,4);
    await s('#preview').click();await s('#proceed').click();
    await page.waitForFunction(()=>document.getElementById('n-preview').textContent==='1');
    await s('#archive').click();await s('#proceed').click();
    await page.waitForFunction(()=>document.getElementById('n-done').textContent==='5');
    assert.equal(app.calls.length,5);
    app.source('指定预览的文件','E');app.source('还没想好是否提炼','F');
    await s('#history').click();
    await s('.history-actions button').first().click();await s('#proceed').click();
    await page.waitForFunction(()=>document.getElementById('n-pending').textContent==='2');
    assert.equal(app.calls.length,5);
    await s('.card').filter({hasText:'指定预览的文件'}).click();
    await s('.detail .run').click();await s('#proceed').click();
    await page.waitForFunction(()=>document.getElementById('n-preview').textContent==='1'&&document.getElementById('n-pending').textContent==='1');
    assert.equal(app.calls.length,6);
    assert.equal(JSON.parse(app.calls.at(-1).body.messages[1].content).body,'E');
    const source=app.rows().find(r=>r.status==='preview');
    const old=app.rows('Notes').find(n=>n.note_id===source.master_note_id);
    old.prompt_version='1.0';
    app.api.save_(app.db(),'Notes',old);
    app.respond=()=>({note:{...sample(),title:'极限计算：先检查误差阶'}});
    await s('.card').first().click();
    const revise=page.getByRole('button',{name:'用新版提示词重新预览'});
    await revise.click();await s('#cancel').click();
    assert.equal(app.calls.length,6);
    await revise.click();
    assert.equal(await s('#proceed').textContent(),'重新预览这篇');
    await s('#proceed').click();
    await s('.card').filter({hasText:'极限计算：先检查误差阶'}).click();
    await s('.detail').waitFor();
    assert.equal(await revise.count(),0);
    assert.equal(app.calls.length,7);assert.equal(app.outputs.length,5);
    await s('#back').click();
    app.source('新科目一','G');app.source('新科目二','H');
    const ideas=['物理/力学','化学','历史'];
    app.respond=()=>({note:{...sample(),category_path:'99_待分类',suggested_category:ideas.shift()}});
    await s('#preview').click();await s('#proceed').click();
    await s('#categoryJump').waitFor();
    await s('#categoryJump').selectOption('06_物理');
    await s('#subcategory').selectOption('力学');
    await page.waitForFunction(()=>document.getElementById('total').textContent==='1');
    assert.ok((await s('.card').first().textContent()).includes('物理'));
    assert.equal(app.calls.length,10);assert.equal(app.outputs.length,5);
    await s('#history').click();await auto.waitFor();
    assert.ok((await s('.category-settings').textContent()).includes('已新增 4 项'));
    await fits();
    assert.deepEqual(errors,[]);
    assert.deepEqual(app.mutations,[]);
    console.log('Mobile / dark mode / search / reader / archive / no duplicate API charges / logs passed.',offline?'Offline source math':'KaTeX rendered.');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
