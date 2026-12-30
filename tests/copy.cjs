// 检查离线向导的文件顺序、名称、文字与复制回调。只模拟剪贴板。
const fs = require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
(async()=>{
  const root=path.resolve(__dirname,'..');
  const chrome=process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const browser=await chromium.launch({headless:true,executablePath:fs.existsSync(chrome)?chrome:undefined,
    args:['--disable-background-networking','--disable-breakpad','--disable-sync']});
  try{
    const page=await browser.newPage({viewport:{width:1240,height:850},offline:true});
    await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async s=>{window.copied=s;}}}));
    await page.goto(pathToFileURL(path.join(root,'Copy.html')).href);
    await page.waitForSelector('#nav button');
    assert.equal(await page.locator('#nav button').count(),9);
    const names=[];
    for(let i=0;i<9;i++){
      const name=await page.locator('#name').textContent();
      names.push(name);
      const src=fs.readFileSync(path.join(root,'gas',name),'utf8').replace(/\r\n/g,'\n');
      assert.equal(await page.locator('#source').inputValue(),src);
      await page.locator('#copy').click();
      assert.equal(await page.evaluate(()=>window.copied),src);
      await page.locator('#next').click();
    }
    assert.deepEqual(names.sort(),fs.readdirSync(path.join(root,'gas')).sort());
    assert.ok(page.url().endsWith('#guide'));
    assert.equal(await page.locator('#guide h2').count(),9);
    assert.equal(await page.locator('#nav button.done').count(),9);
    assert.equal(await page.locator('#guide table').count(),4);
    await page.setViewportSize({width:375,height:812});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    console.log('All 9 file selections, simulated copy results, and deployment guide passed.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
