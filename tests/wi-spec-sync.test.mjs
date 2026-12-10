import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../wi-spec-sync.js',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
function parser(stations=[]){
 const ctx={document:{readyState:'loading',addEventListener(){}},getJigs:s=>s.jigs||[],XLSX:{utils:{sheet_to_json:s=>s.rows}}};
 ctx.globalThis=ctx;ctx.model=()=>({name:'S956',processes:stations});
 vm.runInNewContext(source,ctx);
 return ctx.ISTWiSpecSync;
}
test('Korean input pneumatic pressure converts to Vietnamese format',()=>{
 const p=parser().pressure;
 assert.equal(p('■ 입력 공압 : 5.5±0.5 Kgf/㎠\n■ 순수 압착시간 : 2초'),'Áp lực: 5,5 ± 0,5 kgf/㎠');
 assert.equal(p('PRESSURE: 6.0 ± 0.3 MPa'),'Áp lực: 6,0 ± 0,3 MPa');
 assert.equal(p('JIG 오버랩양 : 1.0 ± 0.2mm'),'');
});
test('detects variable header positions and process-to-remark columns',()=>{
 const rows=[['','',''],['비고','적용 지그','OTHER'],['입력 공압 : 5.5±0.5 Kgf/㎠','SIDE METAL SHEET ATTACH (15,16,17,18)','']];
 const found=parser().extract({SheetNames:['any-name'],Sheets:{'any-name':{rows}}});
 assert.equal(found.length,1);
 assert.equal(found[0].stationName,'SIDE METAL SHEET ATTACH (15,16,17,18)');
 assert.equal(found[0].spec,'Áp lực: 5,5 ± 0,5 kgf/㎠');
});
test('maps S956 pressure only when a unique station and Jig is available',()=>{
 const stations=[
  {id:'a',name:'METAL SHEET (15,16,17,18)',jigs:[{id:'j1',name:'SIDE METAL SHEET ATTACH'}]},
  {id:'b',name:'S METAL SHEET ATTACH BTM 2 (4,5,6,7,10)',jigs:[{id:'j2',name:'Jig 1'},{id:'j3',name:'Jig 2'}]}
 ];
 const api=parser(stations),rows=[
  {sheet:'W.I',row:9,stationName:'SIDE METAL SHEET ATTACH (15,16,17,18)',spec:'Áp lực: 5,5 ± 0,5 kgf/㎠'},
  {sheet:'W.I',row:10,stationName:'S METAL SHEET ATTACH BTM 2 (4,5,6,7,10)',spec:'Áp lực: 5,5 ± 0,5 kgf/㎠'}
 ];
 const p=api.proposals(rows,stations);
 assert.equal(p[0].status,'ready');
 assert.equal(p[0].jig.id,'j1');
 assert.equal(p[1].status,'select-jig');
 assert.equal(p[1].jig,null);
});
test('preview is exposed only in the equipment tab',()=>{
 assert.match(html,/id="wiSpecImportBtn"/);
 assert.match(html,/id="wiSpecPreviewDialog"/);
 assert.match(html,/wi-spec-sync\.js\?v=/);
 assert.match(source,/snapshot\(\)/);
 assert.match(source,/scheduleSave\(\)/);
});

test('Viewer can import Process Map for preview and download original, but cannot save',()=>{
 const app=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8');
 assert.match(html,/id="processMapOriginalDownloadBtn"/);
 assert.match(html,/id="jigXlsxImportBtn"/);
 assert.match(source,/processUpload\.onclick=\(\)=>processFile\.click\(\)/);
 assert.match(source,/processUpload\.hidden=false/);
 assert.match(source,/if\(!mayApply\(\)\)\{alert/);
 assert.match(source,/button\.disabled=!\(mayApply\(\)/);
 assert.match(app,/\['jigXlsxImportBtn','wiSpecImportBtn','processMapOriginalDownloadBtn'\]/);
 assert.doesNotMatch(source,/enterEditMode\('equipment'\)/);
});

test('press-force Korean label supports symmetric, fixed and one-sided values without changing meaning',()=>{
 const p=parser().pressure;
 assert.equal(p('■ 압착력 : 5.5±0.5 Kgf/㎠\n■ 오버랩양 : 1 ± 0.2mm'),'Áp lực: 5,5 ± 0,5 kgf/㎠');
 assert.equal(p('■ 압착력 : 3 Kgf/㎠'),'Áp lực: 3 kgf/㎠');
 assert.equal(p('■ 압착력 : 3.0+0.5 Kgf/㎠'),'Áp lực: 3,0 + 0,5 kgf/㎠');
 assert.equal(p('■ 순수 압착시간 : 5초\n■ 오버랩양 : 1 ± 0.2mm'),'');
});
test('prefer applied Jig column over Korean process text and exclude hidden sheets',()=>{
 const sheet={rows:[['공정명','적용 지그','비고'],['측면 METAL SHEET 부착','SIDE S METAL SHEET ATTACH 4P (16,17,18,19)','■ 압착력 : 5.5±0.5 Kgf/㎠']]};
 const found=parser().extract({SheetNames:['active','hidden'],Sheets:{active:sheet,hidden:sheet},Workbook:{Sheets:[{name:'active',Hidden:0},{name:'hidden',Hidden:1}]}});
 assert.equal(found.length,1);assert.equal(found[0].stationName,'SIDE S METAL SHEET ATTACH 4P (16,17,18,19)');
 assert.ok(parser().scoreMatch('SIDE S METAL SHEET ATTACH 4P (16,17,18,19)','METAL SHEET (16,17,18,19)')>=85);
 assert.equal(parser().scoreMatch('SIDE S METAL SHEET ATTACH 4P (16,17,18,19)','METAL SHEET (1,2,3)'),0);
});

test('unique matched station without Jig proposes source Jig name, duplicate targets still require review',()=>{
 const api=parser(),stations=[{id:'a',name:'METAL SHEET (16,17,18,19)',jigs:[]}],row={sheet:'active',row:7,stationName:'SIDE S METAL SHEET ATTACH 4P (16,17,18,19)',spec:'Áp lực: 5,5 ± 0,5 kgf/㎠'};
 const one=api.proposals([row],stations);assert.equal(one[0].status,'ready');assert.equal(one[0].newJig,row.stationName);assert.equal(stations[0].jigs.length,0);
 const duplicate=api.proposals([row,{...row,row:8}],stations);assert.equal(duplicate[0].status,'duplicate');assert.equal(duplicate[1].status,'duplicate');
});

test('original workbook is private and scoped to the exact Model/Version',()=>{
 const api=parser();assert.equal(api.processMapPrefix({_remote:{modelId:'model-a',versionId:'version-1'}}),'model-a/process-map/version-1/');
 assert.notEqual(api.processMapPrefix({_remote:{modelId:'model-a',versionId:'version-1'}}),api.processMapPrefix({_remote:{modelId:'model-a',versionId:'version-2'}}));
 assert.throws(()=>api.processMapPrefix({}));
 assert.match(html,/id="processMapOriginalDownloadBtn"/);
 assert.match(source,/persistenceBridge\.uploadAsset/);
 assert.match(source,/persistenceBridge\.getAssetUrl/);
});

test('ready Jig cannot mutate or save from Viewer even for an authorized admin',async()=>{
 const station={id:'s1',name:'PRESS',jigs:[]},current={name:'S958',version:'Ver 1',processes:[station]};
 const pending={key:'S958::Ver 1',items:[{status:'ready',station,newJig:'PRESS JIG',spec:'Áp lực: 5,5 ± 0,5 kgf/㎠'}]};
 let editing=false,saved=0,snapshots=0,closed=0;
 const ctx={testPending:pending,document:{readyState:'loading',addEventListener(){},getElementById(){return{close(){closed++}}}},model:()=>current,getJigs:s=>s.jigs,canEditEquipment:()=>editing,editableVersion:()=>true,can:c=>c==='equipment.edit',enterEditMode:()=>{editing=true},confirm:()=>true,alert(){},snapshot(){snapshots++},renderAll(){},scheduleSave(){saved++}};
 ctx.globalThis=ctx;
 vm.runInNewContext(source.replace('let pending=null;','let pending=globalThis.testPending;').replace('globalThis.ISTWiSpecSync={','globalThis.ISTWiSpecSync={apply,'),ctx);
 await ctx.ISTWiSpecSync.apply();
 assert.equal(editing,false);assert.equal(station.jigs.length,0);assert.equal(saved,0);assert.equal(snapshots,0);assert.equal(closed,0);
 editing=true;await ctx.ISTWiSpecSync.apply();
 assert.equal(station.jigs.length,1);assert.equal(station.jigs[0].name,'PRESS JIG');assert.equal(saved,1);assert.equal(snapshots,1);assert.equal(closed,1);
});

test('S741 Block 3 Process Map handles merged Vietnamese station and multiple Jig rows',()=>{
 const workbook={SheetNames:['BOM','S741','S741 Block 3'],Sheets:{
  BOM:{rows:[['Model','Parent Code'],['S741','GH96-23194A']]},
  S741:{rows:[['공정명','적용 지그','비고'],['OTHER MODEL','OTHER PRESS JIG','압착력 : 5.5±0.5 Kgf/㎠']]},
  'S741 Block 3':{rows:[
   ['No.','공정명',null,null,null,null,null,'적용 지그',null,'비고','Tên công đoạn'],
   ['1','TAPE SPONGE FINGER SENSOR 부착',null,null,null,null,null,'TAPE SPONGE FINGER SENSOR ATTACH JIG',null,'■ 압착력 : 5.5±0.5 Kgf/㎠','20. Gắn TAPE SPONGE FINGER SENSOR + Water label'],
   ['', 'WATER SOAK 부착',null,null,null,null,null,'수작업',null,'-',''],
   ['', 'TAPE SPONGE FINGER SENSOR 압착',null,null,null,null,null,'TAPE SPONGE FINGER SENSOR PRESS JIG',null,'■ 압착력 : 5.5±0.5 Kgf/㎠',''],
   ['2','RUBBER SPK BTM 부착',null,null,null,null,null,'RUBBER SPK BTM ATTACH JIG',null,'■ 압착력 : 5.5±0.5 Kgf/㎠','21. Gắn/ép RUBBER SPK']
  ]}
 }};
 const found=parser().extract(workbook,'S741 Block 3');
 assert.equal(found.length,3);
 assert.equal(found[0].sheet,'S741 Block 3');
 assert.equal(found[0].stationName,'Gắn TAPE SPONGE FINGER SENSOR + Water label');
 assert.equal(found[1].stationName,found[0].stationName);
 assert.equal(found[1].jigName,'TAPE SPONGE FINGER SENSOR PRESS JIG');
 assert.equal(found[2].stationName,'Gắn/ép RUBBER SPK');
});
test('one LOB process may contain different Attach/Press Jigs without duplicate error',()=>{
 const station={id:'s',name:'TAPE SPONGE FINGER SENSOR',jigs:[
   {id:'a',name:'TAPE SPONGE FINGER SENSOR ATTACH JIG'},
   {id:'p',name:'TAPE SPONGE FINGER SENSOR PRESS JIG'}
 ]};
 const rows=[
  {stationName:'TAPE SPONGE FINGER SENSOR',jigName:'TAPE SPONGE FINGER SENSOR ATTACH JIG',spec:'Áp lực: 5,5 ± 0,5 kgf/㎠'},
  {stationName:'TAPE SPONGE FINGER SENSOR',jigName:'TAPE SPONGE FINGER SENSOR PRESS JIG',spec:'Áp lực: 5,5 ± 0,5 kgf/㎠'}
 ];
 const matched=parser([station]).proposals(rows,[station]);
 assert.equal(matched.length,2);
 assert.equal(matched[0].status,'ready');assert.equal(matched[1].status,'ready');
 assert.equal(matched[0].jig.id,'a');assert.equal(matched[1].jig.id,'p');
});
test('uncertain station names require manual selection rather than speculative overwrite',()=>{
 const stations=[{id:'a',name:'TAPE RUBBER PRESS',jigs:[{name:'PRESS JIG'}]},{id:'b',name:'TAPE RUBBER ATTACH',jigs:[{name:'ATTACH JIG'}]}];
 const row={stationName:'TAPE RUBBER',jigName:'RUBBER JIG',spec:'Áp lực: 5,5 ± 0,5 kgf/㎠'};
 const result=parser(stations).proposals([row],stations)[0];
 assert.equal(result.station,null);
 assert.ok(['ambiguous','unmatched'].includes(result.status));
});

test('Jig import lets user name a new Jig after its selected LOB station',()=>{
 assert.match(source,/value="new-lob"/);
 assert.match(source,/Tên theo công đoạn LOB/);
 assert.match(source,/p\.newJig=el\.value==='new-lob'\?p\.station\.name/);
 assert.match(source,/p\.station\.id\+'::'\+p\.newJig\.trim\(\)\.toUpperCase\(\)/);
 assert.match(source,/if\(!mayApply\(\)\)\{alert/);
});

test('LOB-first review renders station grouping, multiple Jig assignments and editable machine parameters',()=>{
 assert.match(source,/class="wi-lob-station"/);
 assert.match(source,/data-lob-add/);
 assert.match(source,/data-spec-edit/);
 assert.match(source,/data-unassign/);
 assert.match(source,/items\.map\(\(p,i\)=>\(\{p,i\}\)\)\.filter\(x=>x\.p\.station===station\)/);
 assert.match(source,/p\.spec=el\.value/);
 assert.match(html,/Thông số máy \/ setup/);
});

test('Process Map lists all applied Jig names even when pressure is absent',()=>{
 const rows=[['공정명','적용 지그','비고'],
   ['BURR CHECK','BURR CHECK JIG',''],
   ['METAL CLEAN','METAL CLEAN JIG','자동 세척 장비'],
   ['DINO INSPECTION','DINO INSPECTION JIG (공용)',''],
   ['VINYL SETTING','PROTECT VINYL B SETTING JIG','']];
 const found=parser().extract({SheetNames:['S741'],Sheets:{S741:{rows}}});
 assert.equal(found.length,4);
 assert.deepEqual(Array.from(found,x=>x.jigName),[
  'BURR CHECK JIG','METAL CLEAN JIG','DINO INSPECTION JIG (공용)','PROTECT VINYL B SETTING JIG']);
 assert.ok(found.every(x=>x.spec===''));
});
test('LOB-first mapping gives all source Jigs editable names and preserves editable machine parameters',()=>{
 assert.match(source,/data-source-jig-name/);
 assert.match(source,/p\.jigName=el\.value/);
 assert.match(source,/p\.newJig=el\.value/);
 assert.match(source,/data-lob-add/);
 assert.match(source,/data-spec-edit/);
 assert.match(source,/if\(p\.jig\)\{if\(p\.spec\?\.trim\(\)\)/);
});
