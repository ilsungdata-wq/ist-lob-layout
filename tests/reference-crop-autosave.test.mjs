import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../services/reference-editor.js',import.meta.url),'utf8');
function setup({failSave=false,allowEdit=true}={}){
 const calls=[],nodes=new Map(),original={name:'S741',version:'Ver 1',viewerLayoutSource:'edited',processes:[{name:'IQC',time:12}],referenceSourceAsset:{path:'source.pdf'},_remote:{modelId:'m1',versionId:'v1',revision:4,status:'DRAFT'}};
 let current=original,encode;
 const image=(width=1200,height=800)=>({width,height,getContext:()=>({drawImage(){}}),toBlob:resolve=>{calls.push('encode');if(encode)encode(resolve);else resolve(new Blob(['cropped pixels'],{type:'image/png'}))}});
 const node=id=>{if(!nodes.has(id))nodes.set(id,{disabled:false,innerHTML:'',textContent:'',getContext:()=>({drawImage(){}}),classList:{toggle(){}},querySelectorAll:()=>[],setAttribute(){},close(){calls.push('close')}});return nodes.get(id)};
 const bridge={configured:true,async uploadAsset(model,file,options){calls.push('upload');return {path:options.path,record:{id:'a1'}}},async saveCurrent(draft,module){calls.push('save');if(failSave)throw Error('Save failed');assert.equal(module,'LAYOUT');assert.equal(draft._remote.versionId,'v1');draft._remote.revision++},async publish(){calls.push('publish')}};
 const context={document:{getElementById:node,createElement:()=>image(),addEventListener(){}},Blob,File,crypto,structuredClone,FileReader:class{readAsDataURL(){this.result='data:image/png;base64,cropped';this.onload()}},model:()=>current,editableVersion:()=>true,can:()=>allowEdit,persistenceBridge:bridge,state:{models:{}},currentKey:'m1',STORAGE:{state:'test'},localStorage:{setItem(){}},clearTimeout(){},saveTimer:0,hasUnsavedChanges:true,persistLocal(){calls.push('persist')},async renderExcelReference(){calls.push('render')},toast:message=>calls.push(message)};
 vm.createContext(context);
 vm.runInContext(source.replace('root.ISTReferenceEditor={open,canUpdate};','root.ISTReferenceEditor={open,canUpdate,applyCrop,save,setActive:value=>active=value};'),context);
 const editor={document:original,working:image(),operations:[],crop:{x:20,y:30,width:500,height:200},cropMode:true,busy:false,file:null};
 context.ISTReferenceEditor.setActive(editor);
 return {api:context.ISTReferenceEditor,calls,node,editor,original,bridge,setCurrent:value=>current=value,setEncoder:value=>encode=value};
}

test('applying a crop automatically persists its pixels and metadata to the same version without Pushlist',async()=>{
 const h=setup();await h.api.applyCrop();
 assert.deepEqual(h.calls.slice(0,3),['encode','upload','save']);
 assert.equal(h.original.referenceEdit.width,500);assert.equal(h.original.referenceEdit.height,200);
 assert.equal(h.original.referenceEdit.operations[0].type,'crop');
 assert.equal(h.original.viewerLayoutSource,'edited');assert.equal(h.original._remote.revision,5);
 assert.deepEqual(h.original.processes,[{name:'IQC',time:12}]);
 assert.ok(h.calls.includes('close'));assert.ok(h.calls.some(x=>/Đã tự động lưu/.test(x)));
 assert.ok(!h.calls.includes('publish'));
});

test('a failed automatic save retains the cropped image for retry and never announces success',async()=>{
 const h=setup({failSave:true});await h.api.applyCrop();
 assert.equal(h.editor.working.width,500);assert.equal(h.editor.operations.length,1);
 assert.equal(h.node('referenceEditStatus').textContent,'Save failed');assert.equal(h.editor.busy,false);
 assert.equal(h.original.referenceEdit,undefined);assert.equal(h.original.viewerLayoutSource,'edited');
 assert.ok(!h.calls.includes('close'));assert.ok(!h.calls.includes('persist'));
 h.bridge.saveCurrent=async draft=>{h.calls.push('retry');draft._remote.revision++};
 await h.api.save();assert.equal(h.original.referenceEdit.width,500);assert.ok(h.calls.includes('retry'));
 assert.ok(!h.calls.includes('publish'));
});

test('invalid selections and missing edit permission never upload or save a crop',async()=>{
 const small=setup();small.editor.crop.width=7;await small.api.applyCrop();assert.deepEqual(small.calls,[]);
 const denied=setup({allowEdit:false});await denied.api.applyCrop();assert.deepEqual(denied.calls,[]);
 assert.match(denied.node('referenceEditStatus').textContent,/quyền truy cập/);
});

test('a second click during saving is ignored and switching versions prevents saving to another version',async()=>{
 const h=setup();let resume;h.setEncoder(resolve=>resume=resolve);
 const pending=h.api.applyCrop();assert.equal(h.editor.busy,true);await h.api.applyCrop();
 assert.equal(h.calls.filter(x=>x==='encode').length,1);
 h.setCurrent({name:'S958',_remote:{versionId:'v2'}});resume(new Blob(['pixels']));await pending;
 assert.ok(!h.calls.includes('save'));assert.ok(!h.calls.includes('close'));
 assert.match(h.node('referenceEditStatus').textContent,/Phiên bản đã đổi/);
});
