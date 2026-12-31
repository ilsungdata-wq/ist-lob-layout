import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const app=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8');
const code=app.slice(app.indexOf('const permissionCapabilities='),app.indexOf('async function openRemoteHistory('));
function form(){
 const calls=[],nodes={},inputs=['equipment.view','jig.edit','layout.edit'].map(value=>({value,checked:false}));
 const $=id=>nodes[id]??={value:'',checked:false,dataset:{}};
 $('editorsForm').getAttribute=()=>null;$('editorsForm').setAttribute=$('editorsForm').removeAttribute=()=>{};
 $('editorsForm').querySelectorAll=()=>inputs;
 const data={profiles:[{id:'u1',email:'example@example.org',global_role:'USER',is_active:true}],grants:[]};
 const bridge={configured:true,permissionData:async()=>structuredClone(data),
  async setProfileActive(id,value){calls.push({id,value});data.profiles[0].is_active=value},
  async setCapability(change){
   calls.push(change);
   const {userId,modelId,versionId,capability,active}=change;
   const old=data.grants.find(g=>g.user_id===userId&&g.model_id===modelId&&g.version_id===versionId&&g.capability===capability);
   if(old)old.is_active=active;
   else data.grants.push({user_id:userId,model_id:modelId,version_id:versionId,capability,is_active:active});
  }};
 const ctx={window:{confirm:()=>true},document:{documentElement:{lang:'vi'},querySelectorAll:q=>q.endsWith(':checked')?inputs.filter(input=>input.checked):inputs},
  $,toast(){},can:c=>c==='permission.manage',persistenceBridge:bridge,data:structuredClone(data)};
 vm.createContext(ctx);
 vm.runInContext(code+';permissionCache=data;',ctx);
 $('permissionEmail').value=' Example@EXAMPLE.org ';$('permissionModel').value='m1';
 ctx.resolvePermissionEmail();
 return {ctx,$,inputs,calls,data,bridge,submit:()=>ctx.savePermissions({preventDefault(){}})};
}
test('Save permissions reads the checked values before refreshing, verifies changes, and permits revocation',async()=>{
 const {ctx,$,inputs,calls,submit,data}=form();
 inputs[0].checked=inputs[1].checked=true;
 ctx.resolvePermissionEmail();
 await submit();
 assert.deepEqual(calls.map(c=>[c.userId,c.modelId,c.versionId,c.capability,c.active]),[['u1','m1',null,'equipment.view',true],['u1','m1',null,'jig.edit',true]]);
 assert.match($('permissionStatus').textContent,/xác minh 2/);
 inputs[1].checked=false;$('permissionAccountActive').checked=false;
 await submit();
 assert.deepEqual(data.grants.map(g=>g.is_active),[true,false]);
 assert.equal(data.profiles[0].is_active,false);assert.match($('permissionStatus').textContent,/xác minh 1/);
 await submit();assert.equal(calls.length,4);
});
test('unknown or changed email cannot submit grants belonging to a previously selected user',async()=>{
 const {$,inputs,calls,submit}=form();
 inputs[0].checked=true;$('permissionEmail').value='missing@example.org';
 await submit();assert.equal(calls.length,0);assert.equal($('addEditorBtn').disabled,true);
 assert.equal($('permissionUser').value,'');assert.equal(inputs[0].checked,false);
});
test('a partial backend write cannot be reported as verified and retry reads current grants',async()=>{
 const {inputs,$,bridge,submit,calls}=form(),set=bridge.setCapability;
 bridge.setCapability=async change=>{if(change.capability==='jig.edit')throw Error('offline');await set(change)};
 inputs[0].checked=inputs[1].checked=true;await submit();
 assert.match($('permissionStatus').textContent,/Chưa lưu đủ quyền/);
 assert.equal(inputs[0].checked,true);assert.equal(inputs[1].checked,false);
 bridge.setCapability=set;inputs[1].checked=true;await submit();
 assert.equal(calls.length,2);assert.match($('permissionStatus').textContent,/xác minh 2/);
});

test('canceling an account-wide lock keeps all draft checkboxes and writes nothing',async()=>{
 const {ctx,$,calls,inputs,submit,data}=form();
 inputs[0].checked=true;$('permissionAccountActive').checked=false;
 ctx.showAccountState();assert.match($('permissionAccountHint').textContent,/khóa đăng nhập/);
 ctx.window.confirm=message=>{assert.match(message,/example@example.org/);return false};
 await submit();assert.equal(calls.length,0);assert.equal(data.profiles[0].is_active,true);
 assert.equal($('permissionAccountActive').checked,true);assert.equal(inputs[0].checked,true);
});
test('a disabled account stays locked if saving its new access fails',async()=>{
 const {ctx,$,inputs,data,bridge,submit}=form();
 ctx.data.profiles[0].is_active=data.profiles[0].is_active=false;
 ctx.refreshPermissionChecks();assert.match($('permissionAccountHint').textContent,/Đang khóa/);
 $('permissionAccountActive').checked=true;ctx.refreshPermissionChecks(false);assert.equal($('permissionAccountActive').checked,true);
 inputs[1].checked=true;bridge.setCapability=async()=>{throw Error('offline')};
 await submit();assert.equal(data.profiles[0].is_active,false);
});
