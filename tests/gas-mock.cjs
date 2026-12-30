// 本地测试替身。只读 GAS 源码，不访问网络、真实用户或 Google 服务。
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const dir = path.resolve(__dirname, '../gas');
const code = fs.readdirSync(dir).filter(f=>f.endsWith('.gs')).map(f=>fs.readFileSync(path.join(dir,f),'utf8')).join('\n');
const mime = 'application/vnd.google-apps.document';
const owner = 'owner@example.test';
function iter(a, pos=0) {
  const list = [...a];
  return {
    hasNext:()=>pos<list.length, next:()=>list[pos++],
    getContinuationToken:()=>JSON.stringify({pos,keys:list.map(f=>f.id)})
  };
}
function sample() {
  return {
    title:'等价无穷小替换：主部抵消时应保留高阶项',category_path:'03_数学/高等数学_极限与微积分',
    suggested_category:'',tags:['极限','泰勒展开','高等数学'], summary:'加减运算中若低阶项相互抵消，直接替换可能改变极限的值。',
    key_points:[{heading:'如何判断替换是否安全',content:'比较误差阶，确保误差比最终保留的主项更小。'}],
    examples:[{title:'正弦函数的极限',example:'$$\\lim_{x\\to0}\\frac{\\sin x-x}{x^3}$$',explanation:'若只保留 $x$，分子会被错误地化为零。'}],
    formulas:[{name:'三阶展开',latex:'\\sin x=x-\\frac{x^3}{6}+o(x^3)',explanation:'当一次项抵消时请保留三次项。'}],
    tables:[{title:'两种场景',headers:['场景','操作'],rows:[['乘除','核对条件'],['主项抵消','展开到更高阶']]}],
    pitfalls:['不能将等价关系当作恒等关系。'],mnemonics:['先看抵消，再看阶数。']
  };
}
function mock(overrides={}) {
  const props = {
    ARCHIVE_FOLDER_NAME:'测试笔记库',LLM_PROVIDER:'openai',LLM_API_KEY:'private-test-only',
    LLM_BASE_URL:'https://api.example.test/v1',LLM_MODEL:'demo',...overrides
  };
  const app={ files:{},folders:{},books:{},docs:{},calls:[],triggers:[],logs:[],props,mutations:[],outputs:[],reads:[] };
  let seq=0;
  const uuid=()=>crypto.randomUUID();
  const propService={
    getProperties:()=>({...props}),getProperty:key=>props[key]??null,
    setProperties(o){Object.assign(props,o);return this;},
    setProperty(k,v){props[k]=v;return this;}, deleteProperty(k){delete props[k];return this;}
  };
  function item(name,parent,kind,opts={}) {
    const f = {
      id:opts.id||'id'+(++seq),name,parent,kind,owner:opts.owner||owner,trashed:!!opts.trashed,
      modified:new Date(),description:'',original:!!opts.original,
      getId(){return this.id;},getName(){return this.name;},
      getMimeType(){return this.kind;},getLastUpdated(){return this.modified;},
      getDescription(){return this.description;},getUrl(){return 'https://example.test/'+this.id;},
      getOwner(){return {getEmail:()=>this.owner};},isTrashed(){return this.trashed;},
      getParents(){return iter(this.parent?[this.parent]:[]);},
      createFolder(n){return item(n,this,'folder');},
      getFoldersByName(n){return iter(Object.values(app.folders).filter(f=>f.parent===this&&f.name===n));},
      moveTo(p){guard(this);this.parent=p;return this;},
      setName(n){guard(this);this.name=n;return this;},
      setDescription(s){guard(this);this.description=s;return this;}
    };
    (kind==='folder'?app.folders:app.files)[f.id]=f;
    return f;
  }
  function guard(f){
    if(f.original) { app.mutations.push(f.id);throw new Error('ORIGINAL WAS MODIFIED'); }
  }
  const root=item('Drive',null,'folder');
  app.root=root;
  app.source=(title,text,options={})=>{
    const file=item(title,options.parent||root,mime,{...options,original:true});
    file.text=text;
    const body={getText:()=>file.text,clear:()=>guard(file),appendParagraph:()=>guard(file)};
    const tab={asDocumentTab:()=>({getBody:()=>body}),getChildTabs:()=>[],getTitle:()=>file.name};
    app.docs[file.id]={getId:()=>file.id,getBody:()=>body,getTabs:()=>[tab],saveAndClose:()=>guard(file)};
    return file;
  };
  function newOutput(name) {
    const f=item(name,root,mime);
    f.contents=[];
    app.outputs.push(f);
    const p={setLinkUrl(){return this;},setHeading(){return this;},setSpacingAfter(){return this;},
      editAsText(){return this;},setBold(){return this;},setGlyphType(){return this;},getRow(){return this;}};
    const body={
      clear(){if (app.failWriting) throw new Error('interrupted'); f.contents.length=0;return this;},
      appendParagraph(t){f.contents.push(t);return p;},appendListItem(t){f.contents.push(t);return p;},
      appendTable(t){f.contents.push(t);return p;}
    };
    const doc={getId:()=>f.id,getBody:()=>body,saveAndClose(){}};
    app.docs[f.id]=doc;
    return doc;
  }
  function sheet(name) {
    const sh={name,data:[],cols:26,max:1000};
    const get=(r,c)=>sh.data[r-1]?.[c-1]??'';
    Object.assign(sh,{
      setName(n){sh.name=n;return sh;},getLastRow:()=>sh.data.length,
      getLastColumn:()=>sh.data[0]?.length||0,getMaxColumns:()=>sh.cols,getMaxRows:()=>sh.max,
      insertColumnsAfter(c,n){sh.cols+=n;},insertRowsAfter(r,n){sh.max+=n;},
      setFrozenRows(){},setRowHeight(){},setColumnWidths(){},setColumnWidth(){},setRowHeightsForced(){},
      getRange(r,c,h=1,w=1){
        if(r<1||c<1||h<1||w<1||r+h-1>sh.max||c+w-1>sh.cols) throw new Error('range bounds');
        return {
          getValues:()=>Array.from({length:h},(_,i)=>Array.from({length:w},(_,j)=>get(r+i,c+j))),
          setValues(values) {
            if (values.length!==h||values.some(row=>row.length!==w)) throw new Error('range size');
            values.forEach((row,i)=>{
              sh.data[r-1+i] ||= [];
              row.forEach((v,j)=>{
                if(typeof v==='string'&&(v.startsWith('=')||v.length>50000)) throw new Error('unsafe cell');
                sh.data[r-1+i][c-1+j]=v;
              });
            });
            return this;
          },
          setBackground(){return this;},setFontColor(){return this;},setFontWeight(){return this;},
          setNumberFormat(){return this;},setWrapStrategy(){return this;},
          createTextFinder(q){
            return {matchCase(){return this;},matchEntireCell(){return this;},useRegularExpression(){return this;},
              findAll(){const a=[];for(let i=r;i<r+h;i++) if(String(get(i,c)).includes(q))a.push({getRow:()=>i});return a;}};
          }
        };
      }
    });
    return sh;
  }
  function newBook(title) {
    const f=item(title,root,'sheet');
    const tabs=[sheet('Sheet1')];
    return app.books[f.id]={getId:()=>f.id,getSheets:()=>tabs,getSheetByName:n=>tabs.find(t=>t.name===n),
      insertSheet(n){const tab=sheet(n);tabs.push(tab);return tab;},setSpreadsheetTimeZone(){}};
  }
  const drive={
    getRootFolder:()=>root,createFolder:n=>root.createFolder(n),getFolderById:id=>app.folders[id],
    getFileById:id=>app.files[id],getFilesByName:n=>iter(Object.values(app.files).filter(f=>f.name===n)),
    searchFiles(q) {
      app.query=q;
      return iter(Object.values(app.files).filter(f=>f.kind===mime&&f.owner===owner&&!f.trashed));
    },
    continueFileIterator(t){const a=JSON.parse(t);return iter(a.keys.map(id=>app.files[id]),a.pos);}
  };
  const triggerService={
    getProjectTriggers:()=>app.triggers.slice(),
    deleteTrigger(t){app.triggers=app.triggers.filter(v=>v!==t);},
    newTrigger(handler){const t={getHandlerFunction:()=>handler,timeBased(){return this;},atHour(hour){this.hour=hour;return this;},
      everyDays(n){this.days=n;return this;},inTimezone(s){this.zone=s;return this;},create(){app.triggers.push(this);}};return t;}
  };
  const lock={tryLock(){if(app.locked)return false;app.locked=true;return true;},releaseLock(){app.locked=false;}};
  const context = {
    console:{log:v=>app.logs.push(String(v))},
    PropertiesService:{getScriptProperties:()=>propService},LockService:{getScriptLock:()=>lock},
    Session:{getEffectiveUser:()=>({getEmail:()=>owner})},
    DriveApp:drive,ScriptApp:triggerService,
    DocumentApp:{openById(id){app.reads.push(id);return app.docs[id];},create:newOutput,ParagraphHeading:{TITLE:'T',HEADING2:'H2'},GlyphType:{BULLET:'B'}},
    SpreadsheetApp:{create:newBook,openById:id=>app.books[id],flush(){},WrapStrategy:{CLIP:'CLIP'}},
    Utilities:{
      getUuid:uuid,Charset:{UTF_8:'UTF-8'},DigestAlgorithm:{SHA_256:'SHA_256'},
      computeDigest:(_,text)=>Array.from(new Int8Array(crypto.createHash('sha256').update(text).digest())),
      formatDate:d=>d.toISOString().slice(0,16)
    },
    UrlFetchApp:{
      fetch(url,options){
        const request={url,...options,body:JSON.parse(options.payload)};
        app.calls.push(request);
        const reply=app.respond?app.respond(request,app.calls.length):{};
        const text=reply.raw??JSON.stringify(reply.note||sample());
        const json=reply.json||(props.LLM_PROVIDER==='gemini'?
          {candidates:[{finishReason:'STOP',content:{parts:[{text}]}}]}:
          {choices:[{finish_reason:'stop',message:{content:text}}]});
        return {getResponseCode:()=>reply.code||200,getContentText:()=>JSON.stringify(json)};
      }
    }
  };
  vm.createContext(context);
  vm.runInContext(code,context,{filename:'KnowledgeArchive.gs'});
  app.api=context;
  app.init=()=>context.setupLibrary();
  app.db=()=>context.database_(context.config_());
  app.rows=(name='Index')=>context.rows_(app.db(),name);
  app.tab=n=>app.books[props.INDEX_SHEET_ID].getSheetByName(n);
  return app;
}
module.exports={mock,sample,dir};
