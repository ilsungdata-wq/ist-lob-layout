import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const moduleSource=fs.readFileSync(new URL('../services/st-model-timeline.js',import.meta.url),'utf8');
const {buildModelTimeline}=await import('data:text/javascript;base64,'+Buffer.from(moduleSource).toString('base64'));
const source=fs.readFileSync(new URL('../st-info.js',import.meta.url),'utf8');
const p=(code,start,end,price,old=null,model='S956')=>({parent_code:code,model_name:model,start_date:start,end_date:end,net_price:price,old_price:old});
const d=(code,date,price,qty)=>({parent_code:code,rd_date:date,net_price:price,plan_qty:qty});
const rows=[p('A','2026-01-01','2026-01-04',100),p('A','2026-01-05','2026-01-10',110,100),p('B','2026-01-02','2026-01-06',200),p('B','2026-01-07','2026-01-10',220,200)];
const daily=[d('A','2026-01-01',100,100),d('A','2026-01-03',100,30),d('A','2026-01-05',110,1000),d('A','2026-01-08',110,5),d('B','2026-01-02',200,20),d('B','2026-01-06',200,100),d('B','2026-01-07',220,10)];
test('one Model combines asynchronous code price changes using exact ERP day quantities',()=>{
 const [m]=buildModelTimeline(rows,daily,{to:'2026-01-10'});assert.equal(m.model_name,'S956');assert.equal(m.segments.length,4);assert.equal(m.currentPrice,165);assert.equal(m.gap,10250);assert.equal(m.qty,1265);
 const middle=m.segments.find(s=>s.start_date==='2026-01-05');assert.equal(middle.qty,1100);assert.equal(middle.gap,10000);assert.equal(middle.value,130000);assert.equal(middle.currentPrice,155);
 const a=m.details.find(p=>p.parent_code==='A'&&p.net_price===110);assert.equal(a.plan_qty,1005);assert.equal(a.gap_value,10050);assert.equal(a.plan_days,2);
});
test('date clipping preserves the source previous price and only counts matching days',()=>{
 const [m]=buildModelTimeline(rows,daily,{from:'2026-01-06',to:'2026-01-08'});assert.equal(m.qty,115);assert.equal(m.gap,250);assert.equal(m.details.find(p=>p.parent_code==='A').old_price,100);assert.equal(m.segments[0].start_date,'2026-01-06');assert.equal(m.segments.at(-1).end_date,'2026-01-08');
 assert.equal(buildModelTimeline(rows,daily,{from:'2026-02-01',to:'2026-01-08'}).length,0);
});
test('price 1000 is retained, while mixed prices stay unknown rather than becoming zero GAP',()=>{
 const mixed=[{...p('A','2026-01-01','2026-01-01',1000),mixed:true},{...p('A','2026-01-01','2026-01-01',1100),mixed:true}];const [m]=buildModelTimeline(mixed,[d('A','2026-01-01',1000,10),d('A','2026-01-01',1100,20)],{to:'2026-01-01'});assert.equal(m.currentPrice,null);assert.equal(m.unknownQty,30);assert.ok(m.details.every(p=>p.gap_value===null));assert.equal(m.details[0].net_price,1000);
});
test('Model totals keep increases and decreases separate; one-day latest price stays current',()=>{
 const [m]=buildModelTimeline([p('A','2026-01-01','2026-01-09',120),p('A','2026-01-10','2026-01-10',110,120)],[d('A','2026-01-10',110,1000)],{to:'2026-01-10'});assert.equal(m.currentPrice,110);assert.equal(m.up,0);assert.equal(m.down,-10000);assert.equal(m.gap,-10000);assert.equal(m.segments.at(-1).start_date,'2026-01-10');
});
function renderer(){const inspector={innerHTML:''},host={innerHTML:'',querySelectorAll:()=>[],querySelector:()=>inspector},detail={innerHTML:'',querySelectorAll:()=>[]};const ctx={buildModelTimeline,filtered:[{product_code:'A',model_name:'S956'}],$:id=>id==='stErpModelTimeline'?host:detail,money:new Intl.NumberFormat('vi-VN'),esc:v=>String(v??''),chartFilters:()=>({from:'',to:'2026-01-10'}),todayIso:()=> '2026-01-10',dateLabel:v=>v};vm.createContext(ctx);vm.runInContext(source.slice(source.indexOf('let erpModelTimelineContext='),source.indexOf('\nlet erpHistoryReady='))+source.slice(source.indexOf('function filterErpSelectedModels('),source.indexOf('\nasync function loadErpModelSummary(')),ctx);ctx.rows=rows;ctx.daily=daily;vm.runInContext("renderErpModelTimeline(rows,'all',daily)",ctx);return {ctx,host,detail}}
test('overview lists Model rows only; Parent Codes live in Detail below',()=>{const {host,detail}=renderer();assert.match(host.innerHTML,/<th>Model<\/th>/);assert.doesNotMatch(host.innerHTML,/scope="row">A|>Parent Code</);assert.match(host.innerHTML,/Giá BQ hiện tại/);assert.match(host.innerHTML,/>165 đ</);assert.match(detail.innerHTML,/<th>Parent Code<\/th>/);assert.match(detail.innerHTML,/>A<\/button>/);assert.match(detail.innerHTML,/>B<\/button>/)});
test('period mapping uses the filtered catalog without inventing a price',()=>{const {ctx}=renderer();ctx.rows=[{parent_code:'A',model_name:'Chưa đối chiếu Model',net_price:1000},{parent_code:'C',model_name:'S741',net_price:12000}];const result=vm.runInContext('filterErpSelectedModels(rows)',ctx);assert.equal(result.length,1);assert.equal(result[0].model_name,'S956');assert.equal(result[0].net_price,1000)});
