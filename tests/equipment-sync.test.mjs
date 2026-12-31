import test from 'node:test';
import assert from 'node:assert/strict';
import {equipmentBaseline,equipmentChanges,watchEquipment} from '../services/equipment-sync.js';

function fixture(){
 const doc={name:'Line test',note:'unpublished',processes:[
  {id:'a',name:'CLEANING',time:12,jigs:[]},
  {id:'b',name:'CLEANING',time:15,jigs:[{id:'j1',name:'First',spec:'Private'}]}],
  _remote:{versionId:'v1',revision:5,updatedAt:'yesterday',canEdit:true}};
 doc._remote.equipmentBaseline=equipmentBaseline(doc);
 return doc;
}
test('sends only explicitly selected names and changed equipment, matched by id even after sorting',()=>{
 const doc=fixture();doc.processes.reverse();
 doc.processes[1].time=32;doc.processes[1].name='unrelated';doc.processes[0].name='CLEANING 12';
 assert.deepEqual(equipmentChanges(doc),[]);
 assert.deepEqual(equipmentChanges(doc,'b'),[{id:'b',name:'CLEANING 12'}]);
 doc.processes[1].jigNotApplicable=true;doc.processes[0].jigs[0].name='Changed';
 assert.deepEqual(equipmentChanges(doc,'b'),[{id:'b',name:'CLEANING 12',jigs:doc.processes[0].jigs},{id:'a',jigNotApplicable:true}]);
 doc._remote.equipmentBaseline=equipmentBaseline(doc);
 assert.deepEqual(equipmentChanges(doc,'b'),[]);
 doc.processes[0].jigs=[];assert.deepEqual(equipmentChanges(doc),[{id:'b',jigs:[]}]);
 doc.processes.push({id:'new',name:'unsaved',jigs:[]});
 assert.throws(()=>equipmentChanges(doc),/lưu LOB/);
});
test('open viewer notices a partial release without downloading unchanged revisions',async()=>{
 const doc=fixture(),fresh=fixture();fresh._remote.updatedAt='today';fresh.processes[0].name='Now live';
 let downloads=0,applied=0;
 const check=watchEquipment({current:()=>doc,ready:()=>true,
  readStamp:async()=>({id:'v1',updated_at:'today',revision:5}),
  readVersion:async()=>{downloads++;return fresh},apply:(doc,copy)=>{Object.assign(doc,copy);applied++}});
 await check();await check();
 assert.equal(applied,1);assert.equal(downloads,1);assert.equal(doc.processes[0].name,'Now live');
});
test('a refresh cannot overwrite typing, a newer save or a Model switch, even during a slow request',async()=>{
 for(const mode of ['edit','switch','save','offline','previous']){
  let doc=fixture(),ready=true,hits=0,applies=0;
  const check=watchEquipment({current:()=>doc,ready:()=>ready,
   readStamp:async()=>{hits++;return {id:'v1',updated_at:'today',revision:6}},
   readVersion:async()=>{
    const copy=fixture();
    if(mode==='edit')ready=false;
    if(mode==='switch')doc=fixture();
    if(mode==='save')doc._remote={...doc._remote,revision:7};
    if(mode==='offline')throw Error('offline');
    if(mode==='previous')copy._remote.revision=3;
    return copy;
   },apply:()=>{applies++}});
  const first=check();await check();
  if(mode==='offline')await assert.rejects(first,/offline/);else await first;
  assert.equal(applies,0);assert.equal(hits,1);
 }
});
test('the equipment save route never calls Pushlist or sends unrelated fields and rejects a stale revision',async()=>{
 const calls=[];let bridge,fail=false;
 globalThis.ISTAppHost={register:b=>{bridge=b},wireAuthentication(){}};
 globalThis.localStorage={getItem(){return null}};
 // Load without automatic login, then configure the mocked transport.
 await import('../supabase-integration.js');
 globalThis.IST_LOB_CONFIG={supabase:{url:'https://test.supabase.co',anonKey:'anonymous-test-config-for-local-fetch'}};
 globalThis.fetch=async(url,options)=>{
  calls.push({url,body:JSON.parse(options.body)});
  if(fail)return new Response(JSON.stringify({code:'40001',message:'revision_conflict'}),{status:409});
  return new Response(JSON.stringify({revision:6,published_revision:5,status:'PUBLISHED',updated_at:'today',equipment_sync:'live'}));
 };
 const doc=fixture();doc.processes[1].name='New';doc.processes[1].jigs.push({id:'j2',name:'second'});
 await bridge.saveCurrent(doc,'LOB',{renameId:'b'});
 assert.equal(calls.length,1);assert.match(calls[0].url,/rpc\/save_equipment_revision$/);
 assert.deepEqual(calls[0].body,{p_expected_revision:5,p_version_id:'v1',p_changes:[{id:'b',name:'New',jigs:doc.processes[1].jigs}]});
 assert.equal(doc._remote.equipmentSync,'live');assert.equal(doc._remote.publishedRevision,5);assert.equal(doc._remote.revision,6);
 await bridge.saveCurrent(doc,'JIG',{});assert.equal(calls.length,1);
 fail=true;doc.processes[0].jigNotApplicable=true;
 await assert.rejects(bridge.saveCurrent(doc,'JIG',{}),{name:'RevisionConflictError'});
 assert.equal(doc._remote.revision,6);assert.equal(equipmentChanges(doc).length,1);
});
