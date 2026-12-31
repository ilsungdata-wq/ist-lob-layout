import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read=file=>fs.readFileSync(new URL('../'+file,import.meta.url),'utf8');
const code=read('equipment-field.js'),app=read('app.js');
function setup(access=['equipment.view','jig.edit']){
 const first={id:'first',stt:1,name:'CLEANING',jigs:[]};
 const second={id:'second',stt:12,name:'CLEANING',jigs:[
  {id:'fixed',name:'Original',eqType:'V3',type:'press',spec:'5 kg',version:'V2',setup:4,setupNote:'Note',photoAsset:{path:'asset.jpg'}},
  {id:'tool',name:'Other',eqType:'TEST',type:'tool',spec:'OK'}
 ]};
 const current={name:'Test',version:'Ver 1',processes:[first,{id:'x',stt:2,name:'OQC',jigs:[]},second],_remote:{versionId:'v1',revision:7}};
 const calls=[],snapshots=[];
 const h={crypto,clearTimeout,saveTimer:null,hasUnsavedChanges:false,current,activeView:'jigs',editing:false,
  model:()=>h.current,can:c=>access.includes(c),editableVersion:()=>h.current._remote.status!=='ARCHIVED',
  enterEditMode:m=>{h.editing=m==='equipment'},canEditEquipment:()=>h.editing&&h.mayEdit(),
  snapshot:()=>snapshots.push(structuredClone(current)),persistLocal(){},toast(){},$:()=>({}),
  persistenceBridge:{configured:true,async saveCurrent(doc,module){calls.push({doc:structuredClone(doc),module});doc._remote.revision++}}
 };
 vm.createContext(h);
 vm.runInContext(code,h);
 const slice=(start,end)=>code.slice(code.indexOf(start),code.indexOf(end,code.indexOf(start)));
 const prefix=code.slice(code.indexOf(' const text='),code.indexOf(' function status('));
 vm.runInContext('const root=globalThis;'+prefix+slice(' const jigKind=',' const jigNames=')+
  slice(' const mayEdit=',' function visibleRows(')+'globalThis.mayEdit=mayEdit;'+
  slice(' function stationDraft(',' function openStationDetails(')+
  app.slice(app.indexOf('async function saveCurrent('),app.indexOf('function scheduleSave(')),h);
 const eq=h.ISTEquipmentField,rows=eq.stationsFor(current,'CLEANING');
 const draft=i=>h.stationDraft(current,rows[i]);
 return {h,current,rows,first,second,calls,snapshots,draft,eq};
}

test('the first popup renders a name per jig, an input for an empty station and no editing controls for viewers',()=>{
 const {eq,rows,second}=setup();
 second.jigs[0].name='A"><img src=x onerror="bad">';
 const empty=eq.stationMarkup(rows[0],{editable:true});
 const edit=eq.stationMarkup(rows[1],{editable:true});
 assert.equal((empty.match(/data-eq-name/g)||[]).length,1);
 assert.equal((edit.match(/data-eq-name/g)||[]).length,2);
 assert.match(edit,/data-eq-add/);assert.match(edit,/data-eq-edit="1"/);
 assert.match(edit,/5 kg/);assert.doesNotMatch(edit,/<img src=x/);
 assert.match(eq.compactTableMarkup(rows,true),/Sửa Jig công đoạn 12 CLEANING/);
 assert.doesNotMatch(eq.stationMarkup(rows[1]),/data-eq-name|data-eq-add|data-eq-edit/);
});
test('rename and append on a filtered duplicate name keep existing IDs, setups, photos and the original station order',async()=>{
 const {h,current,first,second,calls,snapshots,draft,eq}=setup();
 const before=structuredClone(second.jigs);
 await h.saveNames(draft(1),[{name:'  New  '},{name:'Other'},{name:'Extra',eqType:'ATTACH'},{name:'Press',eqType:'V3'}]);
 assert.deepEqual(first.jigs,[]);
 assert.deepEqual(current.processes.map(row=>row.stt),[1,2,12]);
 assert.deepEqual(structuredClone(second.jigs[0]),{...before[0],name:'New'});
 assert.deepEqual(structuredClone(second.jigs[1]),before[1]);
 assert.equal(second.jigs[2].type,'attach');assert.equal(second.jigs[3].type,'press');
 assert.equal(new Set(second.jigs.map(j=>j.id)).size,4);
 assert.equal(snapshots.length,1);assert.deepEqual(snapshots[0].processes[2].jigs,before);
 assert.equal(calls.length,1);assert.equal(calls[0].module,'JIG');
 assert.equal(calls[0].doc._remote.revision,7);assert.equal(current._remote.revision,8);
 assert.equal(eq.readiness(current).jigs,4);
 assert.deepEqual(Array.from(eq.stationsFor(current,'Extra'),row=>row.no),[12]);
 assert.match(eq.printDocument(current,eq.stationsFor(current)),/Extra/);
});
test('failed saves leave the active model untouched, and retry only appends once',async()=>{
 const {h,first,calls,snapshots,draft}=setup(['equipment.edit']);
 first.jigNotApplicable=true;
 const pending=draft(0),items=[{name:'Fixture',eqType:'ATTACH'}],save=h.persistenceBridge.saveCurrent;
 h.persistenceBridge.saveCurrent=async()=>{throw Error('revision_conflict')};
 await assert.rejects(h.saveNames(pending,items),/revision_conflict/);
 assert.deepEqual(first.jigs,[]);assert.equal(first.jigNotApplicable,true);assert.equal(snapshots.length,0);
 h.persistenceBridge.saveCurrent=save;await h.saveNames(pending,items);
 assert.equal(calls[0].module,'EQUIPMENT');assert.equal(first.jigs.length,1);
 assert.equal(first.jigNotApplicable,undefined);
 await assert.rejects(h.saveNames(pending,items),/đã thay đổi/);
 assert.equal(calls.length,1);
});
test('an expired dialog, blank name, changed station order or missing edit right cannot save',async()=>{
 for(const change of ['user','archived','version','station','order','blank','view']){
  const {h,current,second,calls,draft}=setup(),pending=draft(1);
  if(change==='user')h.can=()=>false;
  if(change==='archived')current._remote.status='ARCHIVED';
  if(change==='version')current._remote.versionId='v2';
  if(change==='station')current.processes[2]={...second};
  if(change==='order')second.jigs.reverse();
  if(change==='view')h.activeView='overview';
  await assert.rejects(h.saveNames(pending,[{name:change==='blank'?'  ':'Test'},{name:'Tool'}]));
  assert.equal(calls.length,0);
 }
});
test('the same popup offers LOB and Jig fields independently and escapes the station name',()=>{
 const {eq,rows,first}=setup();
 first.name='Clean "A" <B>';
 const station=eq.stationMarkup(rows[0],{rename:true});
 assert.match(station,/for="eqStationName">Tên công đoạn LOB/);
 assert.match(station,/value="Clean &quot;A&quot; &lt;B&gt;"/);
 assert.doesNotMatch(station,/data-eq-name|data-eq-add|data-eq-edit/);
 assert.doesNotMatch(eq.stationMarkup(rows[0],{editable:true}),/id="eqStationName"/);
 assert.match(eq.compactTableMarkup(rows,false,true),/Sửa công đoạn 12 CLEANING/);
 const combined=eq.stationMarkup(rows[0],{editable:true,rename:true});
 assert.match(combined,/id="eqStationName"/);assert.match(combined,/data-eq-name/);
 assert.equal((combined.match(/<form /g)||[]).length,1);
});
test('LOB-only users can rename a single repeated station without changing its jigs or requiring a jig',async()=>{
 const {h,current,first,second,calls,draft,eq}=setup(['equipment.view','lob.edit']);
 const original=structuredClone(second);
 first.jigNotApplicable=true;
 await h.saveNames(draft(0),null,'  CLEANING đầu chuyền  ');
 assert.equal(h.editing,false);assert.equal(first.name,'CLEANING đầu chuyền');
 assert.equal(first.jigNotApplicable,true);assert.deepEqual(first.jigs,[]);
 assert.deepEqual(second,original);assert.equal(calls[0].module,'LOB');
 assert.equal(calls[0].doc.processes[0].name,first.name);
 assert.equal(calls[0].doc.manualProcessOrder,true);assert.equal(current.manualProcessOrder,true);
 await h.saveNames(draft(1),null,'IQC');
 assert.deepEqual(second,{...original,name:'IQC'});assert.equal(calls.length,2);
 assert.deepEqual(current.processes.map(s=>s.stt),[1,2,12]);
 assert.deepEqual(Array.from(eq.stationsFor(current,'IQC'),r=>r.no),[12]);
 assert.match(eq.printDocument(current,eq.stationsFor(current)),/12 · IQC/);
});
test('saving station and jigs together is atomic on conflict and takes a single revision on retry',async()=>{
 const {h,current,first,second,calls,draft,snapshots}=setup(['lob.edit','jig.edit','equipment.view']);
 const pending=draft(1),original=structuredClone(current),save=h.persistenceBridge.saveCurrent;
 const values=[{name:'Fixture'},{name:'Other'},{name:'Guide',eqType:'V3'}];
 h.persistenceBridge.saveCurrent=async()=>{throw Error('revision_conflict')};
 await assert.rejects(h.saveNames(pending,values,'CLEANING B'),/revision_conflict/);
 assert.deepEqual(current,original);assert.equal(snapshots.length,0);
 h.persistenceBridge.saveCurrent=save;
 await h.saveNames(pending,values,'CLEANING B');
 assert.deepEqual(first,original.processes[0]);assert.equal(second.name,'CLEANING B');
 assert.deepEqual(structuredClone(second.jigs[0]),{...original.processes[2].jigs[0],name:'Fixture'});
 assert.equal(second.jigs[2].name,'Guide');assert.equal(calls.length,1);
 assert.equal(calls[0].module,'LOB');assert.equal(calls[0].doc.processes[2].name,second.name);
 assert.equal(current._remote.revision,8);assert.equal(snapshots.length,1);
});
test('a blank or stale station name and insufficient rights prevent every part of an edit',async()=>{
 for(const change of ['blank','stale','archived','jig-only','lob-only','time-only','revoked']){
  const access=['equipment.view','jig.edit','lob.edit'];
  const {h,current,first,calls,draft}=setup(access),pending=draft(0);
  if(change==='stale')first.name='Changed elsewhere';
  if(change==='archived')current._remote.status='ARCHIVED';
  if(change==='jig-only')access.pop();
  if(change==='lob-only')access.splice(1,1);
  if(change==='time-only')access.splice(1,2,'tt.measure');
  if(change==='revoked')h.can=()=>false;
  const values=['lob-only','jig-only','blank'].includes(change)?[{name:'New',eqType:'V3'}]:null;
  await assert.rejects(h.saveNames(pending,values,change==='blank'?'   ':'Renamed'));
  assert.equal(calls.length,0);assert.deepEqual(first.jigs,[]);assert.notEqual(first.name,'Renamed');
 }
});
