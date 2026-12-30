// 在项目目录运行 node tools/build-copy.cjs 以从 gas/ 和 README.md 重新生成离线复制页。
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const names = ['Config.gs','Storage.gs','Documents.gs','AI.gs','Main.gs','Web.gs','Index.html','Client.html','appsscript.json'];
const files = names.map(name => ({name, source:read('gas/'+name)}));
const json = JSON.stringify(files).replace(/</g, '\\u003c').replace(/&/g,'\\u0026');
const escape = s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const inline = s => escape(s).replace(/`([^`]+)`/g,'<code>$1</code>')
  .replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>')
  .replace(/\[([^\]]+)\]\(((?:gas|android)\/[\w./-]*)\)/g,'<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
  .replace(/\[([^\]]+)\]\((https:\/\/[^)]+)\)/g,'<a href="$2" rel="noopener noreferrer" target="_blank">$1 ↗</a>');
function guide() {
  const html=[];
  let block='';
  function change(next) {
    if(next===block)return;
    if(block) html.push(block==='table'?'</table></div>':'</'+block+'>');
    if(next) html.push(next==='table'?'<div class="flow"><table>':'<'+next+'>');
    block=next;
  }
  // 只嵌入部署正文，离线复制页无需加载 GitHub 页首的截图和导航。
  const guideText = read('README.md').split('<!-- guide:start -->').pop();
  for (const line of guideText.split('\n')) {
    if (line.startsWith('|')) {
      if (line.startsWith('| ---')) continue;
      const tag=block==='table'?'td':'th';
      change('table');
      html.push('<tr>'+line.slice(1,-1).split('|').map(v=>'<'+tag+'>'+inline(v.trim())+'</'+tag+'>').join('')+'</tr>');
    } else if (/^(- |\d+\. )/.test(line)) {
      change(line[0]==='-'?'ul':'ol');
      html.push('<li>'+inline(line.replace(/^(- |\d+\. )/,''))+'</li>');
    } else {
      change('');
      if (!line || line.startsWith('# ')) continue;
      const tag=line.startsWith('### ')?'h3':line.startsWith('## ')?'h2':'p';
      html.push('<'+tag+'>'+inline(line.replace(/^#+ /,''))+'</'+tag+'>');
    }
  }
  change('');
  return html.join('\n');
}
const doc = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>知识笔记库 · 复制源码与部署</title>
<style>
*{box-sizing:border-box}html{color-scheme:light}body{font:15px/1.7 "PingFang SC","Microsoft YaHei",system-ui,sans-serif;color:#203b34;background:#f3f6f3;margin:0}
main{margin:auto;width:min(1120px,100% - 32px);padding:32px 0 70px}header,footer,.head,.actions{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
h1,h2,h3,p{margin:0}h1{font-size:25px}h2{font-size:21px}header{margin-bottom:20px}
a{color:#196552;text-decoration:none}a:hover{text-decoration:underline}small,.soft{font-size:13px;color:#60756e}
.grid{display:grid;grid-template-columns:220px minmax(0,1fr);gap:16px}
nav,article,#guide{border:1px solid #d9e4dc;background:white;border-radius:19px;padding:20px}
nav{display:flex;flex-direction:column;padding:12px;gap:5px}button{font:inherit;cursor:pointer;border:1px solid #dfe8e3;background:white;border-radius:10px;padding:9px 15px;color:#205c50}
nav button{text-align:left;border:0;display:flex;gap:9px;align-items:center;padding:11px 10px;font-size:14px}
nav button b{font-size:11px;font-weight:400;opacity:.76}nav button.done:after{content:"✓";margin-left:auto}
button:hover{background:#f2f7f5}button.pick,.main{background:#16594c;color:white;font-weight:600}.main:hover{background:#12483d}
#source{display:block;resize:vertical;min-height:250px;height:clamp(300px,48vh,610px);margin:14px 0 12px;width:100%;padding:16px;border:none;border-radius:12px;background:#172b27;color:#d9f0e4;tab-size:2;white-space:pre;overflow:auto;font:13px/1.65 Consolas,monospace}
#hint{margin-top:9px;color:#4c6159;font-size:14px}#hint strong{color:#105a49}button:disabled{opacity:.5}
#guide{margin-top:30px;line-height:1.9;padding:clamp(20px,4vw,46px);overflow-wrap:anywhere}
#guide h2{padding-top:25px;margin:12px 0;border-top:1px solid #e4eae6}#guide h3{margin:20px 0 10px}
#guide ol,#guide ul{padding-left:1.5em}#guide li{margin-bottom:7px}
code{background:#eaf3ec;color:#174f42;font:14px/1.65 Consolas,monospace;padding:2px 5px;border-radius:4px}
.flow{overflow:auto;margin:14px 0}table{border-collapse:collapse;width:100%;min-width:580px;font-size:14px;text-align:left}
th,td{padding:8px 12px;border:1px solid #dde6e0}th{background:#f0f5f2}
#state{color:#196552}footer{margin-top:20px}
@media(max-width:720px){.grid{grid-template-columns:minmax(0,1fr)}nav{flex-direction:row;overflow-x:auto}nav button{flex:none}.head{gap:5px}main{padding-top:17px}article{padding:14px}}
</style></head><body>
<main id="top">
<header><div><h1>知识笔记库</h1><div class="soft">Google Apps Script　·　6 个脚本　2 个 HTML　1 个清单</div></div>
<div class="actions"><a href="#guide">分步部署指南 ↓</a><a href="https://script.google.com/" target="_blank" rel="noopener noreferrer">打开 Apps Script ↗</a></div></header>
<div class="grid">
<nav id="nav" aria-label="选择文件"></nav>
<article>
<div class="head"><div><small id="step"></small><h2 id="name"></h2></div>
<div class="actions"><button id="select">全选</button><button id="copy" class="main">复制完整源码</button></div></div>
<p id="hint"></p>
<textarea id="source" readonly spellcheck="false" wrap="off" aria-label="当前文件完整源码"></textarea>
<div class="head"><small id="state" role="status"></small><button id="next">下一个文件 →</button></div>
</article>
</div>
<footer><span class="soft">离线复制页，不会读取你的文档或要求输入密钥。勾号仅代表已复制。</span><a href="#guide">配置属性与发布 ↓</a></footer>
<section id="guide"><div class="head"><h1>部署指南</h1><a href="#top">返回源码 ↑</a></div>${guide()}<a href="#top">返回源码 ↑</a></section>
</main>
<script type="application/json" id="files">${json}</script>
<script>
const $=id=>document.getElementById(id),files=JSON.parse($('files').textContent);
let current=0;
files.forEach((f,i)=>{
  const button=document.createElement('button');
  const b=document.createElement('b');b.textContent=String(i+1).padStart(2,'0');
  button.append(b,f.name);button.onclick=()=>choose(i);
  $('nav').append(button);
});
function choose(i){
  current=i;
  const f=files[i],name=f.name.replace(/\\.(gs|html)$/,'');
  $('step').textContent='文件 '+(i+1)+' / '+files.length;
  $('name').textContent=f.name;
  $('source').value=f.source;
  $('source').scrollTop=$('source').scrollLeft=0;
  $('hint').textContent=i===8?'项目设置中勾选显示 appsscript.json，替换现有清单的全部内容。':
    (i===0?'默认 Code.gs 可重命名为 Config。':'')+'文件 → ＋ → '+(i<6?'脚本':'HTML')+'，名称填 '+name+'，粘贴前全选清空示例。';
  $('state').textContent=f.source.trimEnd().split('\\n').length+' 行 · 请将密钥填入项目设置的脚本属性。';
  $('next').textContent=i===8?'查看部署步骤 ↓':'下一个文件 →';
  Array.from($('nav').children).forEach((b,k)=>b.classList.toggle('pick',i===k));
  if(innerWidth<=720)$('nav').children[i].scrollIntoView({inline:'nearest',block:'nearest'});
}
function select(){ $('source').focus();$('source').select(); }
$('select').onclick=select;
$('next').onclick=()=>current===8?location.hash='guide':choose(current+1);
$('copy').onclick=async()=>{
  const i=current;
  select();
  let copied=false;
  try{await navigator.clipboard.writeText(files[i].source);copied=true;}
  catch(_){try{copied=document.execCommand('copy');}catch(_){}}
  if(copied)$('nav').children[i].classList.add('done');
  if(current===i)$('state').textContent=copied?('已复制 '+files[i].name+'，可切换到编辑器粘贴。'):'已全选。请按 Ctrl+C 或 Command+C 复制。';
};
choose(0);
</script></body></html>`;
fs.writeFileSync(path.join(root,'Copy.html'),doc,'utf8');
