import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const app=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8');
const studio=fs.readFileSync(new URL('../studio.js',import.meta.url),'utf8');
const functions=app.slice(app.indexOf('function currentEditModule('),app.indexOf('function runManagementAction('));
function setup({view='overview',permissions=['layout.edit'],module=null,dirty=false,failSave=false,editable=true}={}){
 const calls=[],button={disabled:false,isConnected:true,setAttribute(){},removeAttribute(){}};
 const context={activeView:view,editingModule:module,manageMode:false,hasUnsavedChanges:dirty,editableVersion:()=>editable,can:permission=>permissions.includes(permission),canEdit:()=>!!context.editingModule,$:()=>button,enterEditMode:module=>calls.push(module),setViewerMode:()=>{calls.push('viewer');context.editingModule=null},saveCurrent:async()=>{calls.push('save');if(failSave)throw Error('Network error');context.hasUnsavedChanges=false}};
 vm.createContext(context);vm.runInContext(functions,context);return {context,button,calls};
}

test('ON selects the current tab and respects Layout, LOB, Jig and measurement capabilities',async()=>{
 for(const [view,permissions,expected] of [['overview',['layout.edit'],'layout'],['processes',['lob.edit','tt.measure'],'lob'],['processes',['tt.measure'],'measure'],['jigs',['jig.edit'],'equipment'],['jigs',['equipment.edit'],'equipment']]){
  const h=setup({view,permissions});await h.context.toggleEditMode();assert.deepEqual(h.calls,[expected]);
 }
 for(const options of [{permissions:[]},{editable:false},{view:'lob-summary'},{view:'st-info'},{view:'processes',permissions:['layout.edit']}]){
  const h=setup(options);await h.context.toggleEditMode();assert.deepEqual(h.calls,[]);
 }
});

test('OFF waits for pending changes to save and preserves edit mode on failure',async()=>{
 const saved=setup({module:'layout',dirty:true});await saved.context.toggleEditMode();assert.deepEqual(saved.calls,['save','viewer']);
 const failed=setup({module:'layout',dirty:true,failSave:true});await failed.context.toggleEditMode();assert.deepEqual(failed.calls,['save']);assert.equal(failed.context.editingModule,'layout');assert.equal(failed.button.disabled,false);
 const clean=setup({module:'layout'});await clean.context.toggleEditMode();assert.deepEqual(clean.calls,['viewer']);
 const denied=setup({module:'layout',dirty:true});denied.context.saveCurrent=async()=>denied.calls.push('unsaved');await denied.context.toggleEditMode();assert.deepEqual(denied.calls,['unsaved']);assert.equal(denied.context.editingModule,'layout');
});

test('repeated clicks while OFF is saving cannot issue a second save',async()=>{
 const h=setup({module:'layout',dirty:true});let finish;
 h.context.saveCurrent=()=>new Promise(resolve=>finish=()=>{h.context.hasUnsavedChanges=false;resolve()});
 const pending=h.context.toggleEditMode();assert.equal(h.button.disabled,true);
 await h.context.toggleEditMode();assert.deepEqual(h.calls,[]);
 finish();await pending;assert.deepEqual(h.calls,['viewer']);assert.equal(h.button.disabled,false);
});

test('leaving the edited tab resets edit flags; entering its own tab preserves them',()=>{
 const preamble=studio.slice(studio.indexOf('function switchView(view){'),studio.indexOf('activeView=view;',studio.indexOf('function switchView(view){')));
 const context={editingModule:'equipment',layoutEditing:false,lobEditMode:false,document:{body:{classList:{remove(){}}}}};
 vm.createContext(context);vm.runInContext(preamble+'}',context);
 context.switchView('jigs');assert.equal(context.editingModule,'equipment');
 context.switchView('overview');assert.equal(context.editingModule,null);assert.equal(context.layoutEditing,false);assert.equal(context.lobEditMode,false);
});

test('header exposes one keyboard-accessible switch and retains the management menu',()=>{
 const nodes=new Map(),toggle={};const node=id=>{if(!nodes.has(id))nodes.set(id,{hidden:false,innerHTML:'',querySelector:()=>toggle,querySelectorAll:()=>[]});return nodes.get(id)};
 const h=setup({permissions:[]});Object.assign(h.context,{$:node,refreshCapabilityContext(){},capability:{level:()=>null},document:{body:{classList:{toggle(){},remove(){}}}},canEdit:()=>false,canEditLayout:()=>false,canEditLob:()=>false,canEditEquipment:()=>false,session:{},tr:s=>s,canCreateVersion:()=>false,canManage:()=>false,model:()=>({}),openLogin(){}});
 vm.runInContext(app.slice(app.indexOf('function applyRole()'),app.indexOf("document.addEventListener('pointerdown'")),h.context);
 h.context.applyRole();let html=node('modeActions').innerHTML;
 assert.match(html,/role="switch" aria-checked="false"/);assert.match(html,/aria-label="edit" disabled/);
 assert.doesNotMatch(html,/viewer-action|data-edit-module/);
 h.context.can=permission=>['layout.edit','model.manage'].includes(permission);h.context.applyRole();html=node('modeActions').innerHTML;
 assert.doesNotMatch(html,/aria-label="edit" disabled/);assert.match(html,/data-management-action="model-version"/);
 h.context.editingModule='layout';h.context.canEdit=()=>true;h.context.applyRole();assert.match(node('modeActions').innerHTML,/aria-checked="true"/);
 h.context.canEdit=()=>false;h.context.applyRole();assert.match(node('modeActions').innerHTML,/aria-checked="false"/);assert.equal(h.context.editingModule,null);
});


test('Layout OFF uses the Office exit cleanup when it is available',async()=>{
 const h=setup({module:'layout'});h.context.finalLeaveOffice=()=>h.calls.push('office-exit');
 await h.context.toggleEditMode();assert.deepEqual(h.calls,['office-exit']);
});
