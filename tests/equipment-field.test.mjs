import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const code=fs.readFileSync(new URL('../equipment-field.js',import.meta.url),'utf8');
const context=vm.createContext({});vm.runInContext(code,context);
const eq=context.ISTEquipmentField;
const current={name:'S741',version:'Ver 1',line:11,_remote:{revision:5},processes:[
 {id:'a',stt:1,name:'IQC',jigs:[]},
 {id:'b',stt:11,name:'TAPE C-CLIP',jigs:[{id:'j1',name:'ATTACH JIG',eqType:'ATTACH',spec:'Áp lực: 5,5 ± 0,5 kgf/cm²',setupNote:'Đặt đúng chiều',version:'V1'},{id:'j2',name:'PRESS JIG',eqType:'PRESS',spec:''}]},
 {id:'c',stt:15,name:'LASER',jigs:[{name:'LASER JIG',spec:'Theo W.I'}]},
 {id:'d',stt:20,name:'WLT',isActive:false,jig:'LEGACY TESTER',setup:2}
]};
test('field view retains every LOB process, order and original number including empty and legacy rows',()=>{
 const before=JSON.stringify(current),rows=eq.stationsFor(current);
 assert.deepEqual(Array.from(rows,row=>row.no),[1,11,15,20]);
 assert.equal(rows[3].state.key,'missing');assert.equal(rows[0].state.key,'empty');
 assert.equal(JSON.stringify(current),before,'view does not change model data');
 assert.deepEqual(JSON.parse(JSON.stringify(eq.summary(current))),{total:4,jigs:4,specified:1,missing:3});
});
test('field filters search names, setup notes and specs without renumbering or declaring setup approval',()=>{
 assert.deepEqual(Array.from(eq.stationsFor(current,'áp lực'),row=>row.no),[11]);
 assert.deepEqual(Array.from(eq.stationsFor(current,'đúng chiều'),row=>row.no),[11]);
 assert.deepEqual(Array.from(eq.stationsFor(current,'','missing'),row=>row.no),[1,11,20]);
 assert.equal(eq.stationsFor(current,'','specified')[0].state.label,'Đã nhập tên & thông số');
 assert.equal(eq.status({jigs:[{name:'',spec:'5 kgf'}]}).key,'missing');
});
test('cards preserve separate Attach/Press jigs, multiline specs and permission-gated edit controls',()=>{
 const row=eq.stationsFor(current)[1];
 const viewer=eq.stationMarkup(row),edit=eq.stationMarkup(row,{editable:true});
 assert.equal((viewer.match(/class="eq-item"/g)||[]).length,2);
 assert.match(viewer,/ATTACH JIG/);assert.match(viewer,/PRESS JIG/);assert.match(viewer,/Đặt đúng chiều/);
 assert.doesNotMatch(viewer,/data-eq-edit|data-eq-add/);
 assert.match(edit,/data-eq-edit="0"/);assert.match(edit,/data-eq-add/);
});
test('print includes every process, missing information and manual check boxes instead of shrinking a whole model to one page',()=>{
 const html=eq.printDocument(current,eq.stationsFor(current),new Map(),new Date('2026-12-10T04:00:00Z'));
 assert.equal((html.match(/class="print-item"/g)||[]).length,5);
 for(const station of current.processes)assert.ok(html.includes(station.name));
 assert.match(html,/Chưa khai báo — cần đối chiếu W.I/);
 assert.equal((html.match(/class="check-box"/g)||[]).length,5);
 assert.match(html,/10\/12\/2026/);assert.match(html,/11:00:00/);
 assert.match(html,/table-header-group/);assert.match(html,/size:A4 landscape/);
 assert.doesNotMatch(html,/transform:scale|overflow:hidden|height:197mm/);
 const filtered=eq.printDocument(current,eq.stationsFor(current,'LASER'));
 assert.match(filtered,/1\/4 công đoạn/);assert.doesNotMatch(filtered,/TAPE C-CLIP/);
});
test('untrusted names, specs and image paths cannot inject markup in cards or print',()=>{
 const malicious={name:'<script>alert(1)</script>',version:'" onload="evil',processes:[{id:'x" onclick="evil',name:'<img src=x onerror=evil>',jigs:[{name:'<svg onload=evil>',spec:'<script>bad</script>',photoData:'javascript:evil'}]}]};
 const card=eq.stationMarkup(eq.stationsFor(malicious)[0],{editable:true});
 const print=eq.printDocument(malicious,eq.stationsFor(malicious));
 assert.doesNotMatch(card,/<svg|<script|src="javascript:/);assert.doesNotMatch(print,/<script|<svg|src="javascript:/);
 assert.match(card,/&lt;script&gt;/);assert.match(print,/&lt;script&gt;/);
 assert.equal(eq.photoSource('data:image/svg+xml;base64,abcd'),'');
 assert.equal(eq.photoSource('https://example.com/image.jpg'),'https://example.com/image.jpg');
});

test('compact table has one row per LOB process and retains both Jig names without changing data',()=>{
 const before=JSON.stringify(current),rows=eq.stationsFor(current),html=eq.compactTableMarkup(rows);
 assert.equal((html.match(/data-eq-station=/g)||[]).length,4);
 assert.match(html,/ATTACH JIG/);assert.match(html,/PRESS JIG/);assert.match(html,/LEGACY TESTER/);
 assert.match(html,/tabindex="0"/);assert.match(html,/title="Áp lực:/);
 assert.equal(JSON.stringify(current),before);
 assert.doesNotMatch(eq.compactTableMarkup([{station:{id:'<x>',name:'<svg onload=evil>',jigs:[]},no:1,state:{key:'empty',label:'<script>'}}]),/<svg onload=|<script>/);
});
test('overview sizing fits all 32 rows in the available desktop space with legible lower limits',()=>{
 for(const height of [640,720,820]){
  const size=eq.overviewSizing(height,32);
  assert.ok(size.rowHeight*32+34<=height);
  assert.ok(size.fontSize>=11&&size.fontSize<=14);
 }
 assert.equal(eq.overviewSizing(300,200).rowHeight,17);
});

test('overview fit respects the clipped workspace bottom and excludes the auto-height table wrapper',()=>{
 const source=code.slice(code.indexOf(' function fitOverview(){'),code.indexOf(' function openStationDetails('));
 const properties={};
 const root={id:'root',clientHeight:1000,style:{overflowY:'hidden'},getBoundingClientRect:()=>({bottom:1000}),parentElement:null};
 const workspace={id:'jigView',clientHeight:780,style:{overflowY:'auto'},getBoundingClientRect:()=>({bottom:850}),parentElement:root};
 const wrapper={id:'equipmentFieldCards',clientHeight:800,style:{overflowY:'auto'},getBoundingClientRect:()=>({bottom:1000}),parentElement:workspace};
 const table={getBoundingClientRect:()=>({top:200}),parentElement:wrapper,tBodies:[{rows:Array(32)}],style:{setProperty:(key,value)=>properties[key]=value}};
 const sandbox=vm.createContext({$:()=>({querySelector:()=>table}),view:'field',innerHeight:1000,getComputedStyle:node=>node.style,overviewSizing:eq.overviewSizing});
 vm.runInContext(source+';fitOverview();',sandbox);
 assert.equal(properties['--eq-row-height'],'18px');
 assert.equal(properties['--eq-table-font'],'13px');
 assert.equal(wrapper.style.maxHeight,'636px');
});
