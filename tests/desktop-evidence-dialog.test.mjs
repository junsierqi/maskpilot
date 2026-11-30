import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source=ts.createSourceFile("app.js",readFileSync("src/desktop-ui/artifact/app.js","utf8"),ts.ScriptTarget.Latest,true);
function controller(name){let text;function visit(node){if(ts.isFunctionDeclaration(node)&&node.name?.text===name)text=node.getText(source);ts.forEachChild(node,visit);}visit(source);assert.ok(text,name);return text;}
const rows=Array.from({length:50},(_,i)=>({id:`record-${i} / 手机`,name:`Report <${i}>`,actor:"User <test>",action:"launch",scope:`profile-${i}`,profileId:`profile-${i}`,statusKey:"ui.status.partial",updatedAt:"2026-11-13T12:34:56.000Z",detailText:`Observed <${i}>`,diagnosticEvidence:["planned","carrier","observed","operational"].map(kind=>({kind,label:`${kind} <fact>`,requirementId:"sample",status:"unverified",expected:{value:"<planned>"},actual:{value:"<observed>"},message:`${kind} message`,source:"owned browser"}))}));

function rendered(locale="en"){
 const scope={window:{}};vm.createContext(scope);for(const name of ["model","locales","views"])vm.runInContext(readFileSync(`src/desktop-ui/artifact/${name}.js`,"utf8"),scope);
 const model=scope.window.MaskPilotDesktopModel,dict=scope.window.MaskPilotDesktopLocales[locale];
 const state={activeView:"logs",selectedId:rows[0].id,selectedIds:[],actionFeedback:{},evidenceSearch:{logs:"",audit:""},diagnosticsFilter:"",diagnosticsCompareRows:[],locale};
 let projection={status:"ready",rows};
 const views=scope.window.MaskPilotDesktopViews.createViews({model,state,t:key=>dict[key]||key,getActiveView:()=>model.views.find(view=>view.id===state.activeView),getViewState:()=>projection,activeSelectedIds:()=>state.selectedIds,filterEvidenceRows:(_id,items)=>items,filterDiagnosticsRows:items=>items,getLocalApiConnection:()=>undefined,resolveViewEndpoint:id=>`/v1/${id}`,statusKey:value=>`ui.status.${value}`});
 return{state,views,dict,setProjection:value=>projection=value};
}

test("three evidence views use complete full-width lists and open no implicit first-row details in both languages",()=>{
 const before=JSON.stringify(rows);
 for(const locale of ["en","zh-CN"])for(const viewId of ["diagnostics","logs","audit"]){
  const f=rendered(locale);f.state.activeView=viewId;const html=f.views.renderMainViews();
  assert.ok(html.includes(`data-evidence-workspace="${viewId}"`));assert.ok(!html.includes("logs-grid"));
  assert.equal((html.match(/data-evidence-open=/gu)||[]).length,50);
  assert.ok(!html.includes("id=\"evidence-dialog\"")&&!html.includes("data-evidence-stack"));assert.equal(f.views.renderEvidenceDialog(),"");
  assert.ok(html.includes(rows[49].updatedAt));assert.ok(!html.includes("<fact>")&&!html.includes("<test>"));
  if(viewId==="diagnostics"){assert.equal((html.match(/data-report-select=/gu)||[]).length,50);assert.ok(html.includes("&lt;49&gt;"));}
 }
 assert.equal(JSON.stringify(rows),before);
});

test("detail dialog keeps exact record identity and complete evidence without substituting missing or unavailable rows",()=>{
 for(const locale of ["en","zh-CN"])for(const viewId of ["diagnostics","logs","audit"]){
  const f=rendered(locale);f.state.activeView=viewId;f.state.evidenceDialog={viewId,rowId:rows[49].id,mode:"detail"};
  let html=f.views.renderEvidenceDialog();assert.ok(html.includes('aria-modal="true"'));assert.ok(html.includes('aria-labelledby="evidence-dialog-title"'));
  assert.ok(html.includes(rows[49].id));assert.ok(html.includes(rows[49].updatedAt));assert.ok(!html.includes("Report &lt;0&gt;"));
  if(viewId==="diagnostics")for(const kind of ["planned","carrier","observed","operational"])assert.ok(html.includes(`${kind} message`),kind);
  f.setProjection({status:"ready",rows:[rows[0]]});html=f.views.renderEvidenceDialog();assert.ok(html.includes(f.dict["ui.evidence.missing"]));assert.ok(html.includes(rows[49].id));assert.ok(!html.includes("Report &lt;0&gt;"));
  for(const status of ["loading","error","offline"]){f.setProjection({status,rows});html=f.views.renderEvidenceDialog();assert.ok(html.includes(f.dict["ui.evidence.unavailable"]));assert.ok(!html.includes("observed message"));}
  f.state.activeView="profiles";assert.equal(f.views.renderEvidenceDialog(),"");
 }
});

test("comparison dialog retains only the captured reports and does not leak into other views",()=>{
 const f=rendered();f.state.activeView="diagnostics";f.state.diagnosticsCompareRows=[rows[1],rows[49]];f.state.evidenceDialog={viewId:"diagnostics",mode:"compare"};
 const html=f.views.renderEvidenceDialog();assert.ok(html.includes("data-diagnostics-compare"));assert.ok(html.includes("Report &lt;1&gt;")&&html.includes("Report &lt;49&gt;"));assert.ok(!html.includes("Report &lt;0&gt;"));
 f.state.activeView="logs";assert.equal(f.views.renderEvidenceDialog(),"");
});

test("actual open/close controllers validate targets and preserve list context with focus restoration or safe fallback",()=>{
 const state={activeView:"logs",selectedId:"before",selectedIds:["kept"],evidenceSearch:{logs:"needle"},diagnosticsFilter:"partial",drawer:{status:"closed"},diagnosticsCompareRows:[]};
 let status="ready",renders=0,focus=0,fallback=0;
 const opener={getAttribute:key=>key==="data-evidence-view"?"logs":rows[49].id,focus:options=>{assert.equal(options.preventScroll,true);focus++;}};
 let controls=[opener];const scope={state,getViewState:()=>({status,rows}),render:()=>renders++,document:{querySelectorAll:()=>controls,querySelector:()=>({focus:()=>fallback++})}};
 vm.createContext(scope);vm.runInContext(controller("openEvidenceDetail")+controller("closeEvidenceDialog"),scope);
 for(const [view,id] of [["profiles",rows[49].id],["audit",rows[49].id],["logs","missing"]])scope.openEvidenceDetail(view,id);
 for(status of ["loading","error","offline"])scope.openEvidenceDetail("logs",rows[49].id);assert.equal(renders,0);
 status="ready";scope.openEvidenceDetail("logs",rows[49].id);scope.openEvidenceDetail("logs",rows[0].id);
 assert.equal(renders,1);assert.equal(state.evidenceDialog.rowId,rows[49].id);
 scope.closeEvidenceDialog();assert.equal(renders,2);assert.equal(focus,1);assert.equal(state.evidenceSearch.logs,"needle");assert.deepEqual(state.selectedIds,["kept"]);assert.equal(state.diagnosticsFilter,"partial");
 scope.openEvidenceDetail("logs",rows[49].id);controls=[];scope.closeEvidenceDialog();assert.equal(fallback,1);assert.equal(state.evidenceDialog,undefined);
});

test("modal synchronization uses the native dialog and is idempotent with a bounded DOM fixture fallback",()=>{
 let shows=0,attrs=0;const dialog={open:false,showModal(){shows++;this.open=true;}};
 const sync=vm.runInNewContext(`(${controller("syncEvidenceDialog")})`,{document:{querySelector:()=>dialog}});
 sync();sync();assert.equal(shows,1);dialog.open=false;dialog.showModal=undefined;dialog.setAttribute=(key,value)=>{assert.equal(key,"open");assert.equal(value,"");attrs++;};sync();assert.equal(attrs,1);
});

test("governance keeps approval-dependent work separate and requires populated shared-layout coverage",()=>{
 const rules=readFileSync("docs/engineering/03-development-rules.md","utf8"),acceptance=readFileSync("docs/engineering/04-testing-and-acceptance.md","utf8");
 assert.ok(rules.includes("continue independent authorized implementation, validation and review"));
 for(const term of ["inventory of every affected view","realistic record volume and long content","returning to the original query, filter, selection, scroll position and focus","Checkbox selection must remain distinct"])assert.ok(acceptance.includes(term),term);
});

test("actual render restores all three evidence lists across dialog opening and closing and clamps shorter lists",()=>{
 for(const viewId of ["diagnostics","logs","audit"]){
  let height=5000,view={scrollTop:1300,scrollLeft:0,scrollHeight:height,clientHeight:600,scrollWidth:800,clientWidth:800};
  const root={};Object.defineProperty(root,"innerHTML",{set(){view={...view,scrollTop:0,scrollHeight:height};}});
  const state={activeView:viewId,selectedId:rows[49].id,selectedIds:[rows[49].id],locale:"en"};
  const scope={state,document:{getElementById:()=>root,querySelector:()=>view,documentElement:{}},cssEscapeValue:value=>value,
   viewRefresh:{clearDeferred(){}},getActiveView:()=>({id:state.activeView}),getViewState:()=>({rows}),activeSelectedIds:()=>state.selectedIds,t:key=>key,
   bindEvents(){},syncStatusPolling(){},syncEvidenceDialog(){}};
  for(const name of ["renderSidebar","renderTopbar","renderMainViews","renderStatusStrip","renderProfileDrawer","renderAssetDrawer","renderEvidenceDialog"])scope[name]=()=>"";
  vm.createContext(scope);vm.runInContext(controller("captureActiveViewScroll")+controller("restoreActiveViewScroll")+controller("render"),scope);
  state.evidenceDialog={viewId,rowId:rows[49].id};scope.render();assert.equal(view.scrollTop,1300);
  state.evidenceDialog=undefined;scope.render();assert.equal(view.scrollTop,1300);assert.deepEqual(state.selectedIds,[rows[49].id]);
  height=900;scope.render();assert.equal(view.scrollTop,300);
  state.activeView="profiles";scope.render();assert.equal(view.scrollTop,0,"another view does not inherit an evidence list offset");
 }
});

test("diagnostic record search combines status and visible facts while Audit search includes displayed scope",()=>{
 const state={diagnosticsFilter:"partial",evidenceSearch:{diagnostics:"49",audit:"profile-49"}};
 const scope={state,t:key=>key};vm.createContext(scope);vm.runInContext(controller("filterEvidenceRows")+controller("filterDiagnosticsRows"),scope);
 assert.deepEqual(Array.from(scope.filterDiagnosticsRows(rows),row=>row.id),[rows[49].id]);
 assert.deepEqual(Array.from(scope.filterEvidenceRows("audit",rows),row=>row.id),[rows[49].id]);
 state.diagnosticsFilter="ready";assert.equal(scope.filterDiagnosticsRows(rows).length,0);
 state.diagnosticsFilter="partial";state.evidenceSearch.diagnostics=".*";assert.equal(scope.filterDiagnosticsRows(rows).length,0);
 state.evidenceSearch.diagnostics="";assert.equal(scope.filterDiagnosticsRows(rows).length,50);
});

test("an in-flight read updates projections without replacing an open native detail document",async()=>{
 const state={activeView:"diagnostics",drawer:{status:"closed"},viewStates:{diagnostics:{status:"ready",rows}}};let release,renders=0;
 const scope={state,model:{views:[{id:"diagnostics"}]},getActiveView:()=>({id:"diagnostics"}),getViewState:id=>state.viewStates[id],viewReadSequences:new Map(),
  readProjectionRows:()=>new Promise(done=>release=done),enrichProjectionRows:async(_view,received)=>received,projectionState:{received:items=>({status:"ready",rows:items})},isUserEditingControl:()=>false,render:()=>renders++};
 vm.createContext(scope);vm.runInContext(controller("readActiveView"),scope);
 const pending=scope.readActiveView({viewId:"diagnostics",force:true,silent:true});
 state.evidenceDialog={viewId:"diagnostics",rowId:rows[49].id};release([rows[0]]);await pending;
 assert.equal(renders,0);assert.equal(state.viewStates.diagnostics.rows.length,1);assert.equal(state.evidenceDialog.rowId,rows[49].id);
});

test("silent polling preserves the restored Details or Compare button focus after closing a dialog",async()=>{
 for(const kind of ["details","compare","input"]){
  const active={closest:selector=>kind==="input"?selector.startsWith("input,"):selector.startsWith("[data-evidence-open]")};
  const state={activeView:"diagnostics",drawer:{status:"closed"},viewStates:{diagnostics:{status:"ready",rows}}};let renders=0;
  const scope={state,document:{activeElement:active,body:{}},getActiveView:()=>({id:"diagnostics"}),getViewState:id=>state.viewStates[id],viewReadSequences:new Map(),
   readProjectionRows:async()=>rows,enrichProjectionRows:async(_view,value)=>value,projectionState:{received:items=>({status:"ready",rows:items})},render:()=>renders++};
  vm.createContext(scope);vm.runInContext(controller("isUserEditingControl")+controller("readActiveView"),scope);
  for(let i=0;i<3;i++)await scope.readActiveView({force:true,silent:true});
  assert.equal(renders,0,kind);assert.equal(scope.document.activeElement,active);
 }
});

test("local diagnostic export describes both query and status and retains only their intersection",()=>{
 const state={diagnosticsFilter:"partial",evidenceSearch:{diagnostics:"49"}};
 const scope={state,t:key=>key,getViewState:()=>({rows}),Blob:undefined};vm.createContext(scope);
 vm.runInContext(controller("filterEvidenceRows")+controller("filterDiagnosticsRows")+controller("exportDiagnosticsRows"),scope);
 scope.exportDiagnosticsRows();assert.equal(state.lastDiagnosticsExport.filter,"partial");assert.equal(state.lastDiagnosticsExport.query,"49");
 assert.deepEqual(Array.from(state.lastDiagnosticsExport.reports,row=>row.id),[rows[49].id]);
 for(const locale of ["en","zh-CN"]){const f=rendered(locale);assert.ok(!f.dict["ui.diagnostics.exported"].startsWith(locale==="en"?"Diagnostics exported":"诊断已在"));}
});
