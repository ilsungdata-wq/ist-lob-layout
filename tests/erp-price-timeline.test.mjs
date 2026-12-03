import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const moduleSource=fs.readFileSync(new URL('../services/st-model-timeline.js',import.meta.url),'utf8');
const {buildModelTimeline,applyMassRules,chooseRepresentativeCode,buildModelMassStages}=await import('data:text/javascript;base64,'+Buffer.from(moduleSource).toString('base64'));
const source=fs.readFileSync(new URL('../st-info.js',import.meta.url),'utf8');
const p=(code,start,end,price,old=null,model='S956')=>({parent_code:code,model_name:model,start_date:start,end_date:end,net_price:price,old_price:old});
const d=(code,date,price,qty)=>({parent_code:code,rd_date:date,net_price:price,plan_qty:qty});
const rows=[p('A','2026-01-01','2026-01-04',2100),p('A','2026-01-05','2026-01-10',2110,2100),p('B','2026-01-02','2026-01-06',2200),p('B','2026-01-07','2026-01-10',2220,2200)];
const daily=[d('A','2026-01-01',2100,100),d('A','2026-01-03',2100,30),d('A','2026-01-05',2110,1000),d('A','2026-01-08',2110,5),d('B','2026-01-02',2200,20),d('B','2026-01-06',2200,100),d('B','2026-01-07',2220,10)];
test('one Model combines asynchronous code price changes using exact ERP day quantities',()=>{
 const [m]=buildModelTimeline(rows,daily,{to:'2026-01-10'});assert.equal(m.model_name,'S956');assert.equal(m.segments.length,2);assert.equal(m.currentPrice,2110);assert.equal(m.gap,10250);assert.equal(m.qty,1265);
 const middle=m.segments.find(s=>s.start_date==='2026-01-05');assert.equal(middle.qty,1115);assert.equal(middle.gap,10250);assert.equal(middle.value,2362750);assert.equal(middle.currentPrice,2110);
 const a=m.details.find(p=>p.parent_code==='A'&&p.net_price===2110);assert.equal(a.plan_qty,1005);assert.equal(a.gap_value,10050);assert.equal(a.plan_days,2);
});
test('date clipping preserves the source previous price and only counts matching days',()=>{
 const [m]=buildModelTimeline(rows,daily,{from:'2026-01-06',to:'2026-01-08'});assert.equal(m.qty,115);assert.equal(m.gap,250);assert.equal(m.details.find(p=>p.parent_code==='A').old_price,2100);assert.equal(m.segments[0].start_date,'2026-01-06');assert.equal(m.segments.at(-1).end_date,'2026-01-08');
 assert.equal(buildModelTimeline(rows,daily,{from:'2026-02-01',to:'2026-01-08'}).length,0);
});
test('price 1000 is retained, while mixed prices stay unknown rather than becoming zero GAP',()=>{
 const mixed=[{...p('A','2026-01-01','2026-01-01',1000),mixed:true},{...p('A','2026-01-01','2026-01-01',1100),mixed:true}];const [m]=buildModelTimeline(mixed,[d('A','2026-01-01',1000,10),d('A','2026-01-01',1100,20)],{to:'2026-01-01'});assert.equal(m.currentPrice,null);assert.equal(m.unknownQty,20);assert.ok(m.details.every(p=>p.gap_value===null));assert.equal(m.details[0].net_price,1000);
});
test('Model totals keep increases and decreases separate; one-day latest price stays current',()=>{
 const [m]=buildModelTimeline([p('A','2026-01-01','2026-01-09',2120),p('A','2026-01-10','2026-01-10',2110,2120)],[d('A','2026-01-10',2110,1000)],{to:'2026-01-10'});assert.equal(m.currentPrice,2110);assert.equal(m.up,0);assert.equal(m.down,-10000);assert.equal(m.gap,-10000);assert.equal(m.segments.at(-1).start_date,'2026-01-10');
});
function renderer(){const inspector={innerHTML:''},host={innerHTML:'',querySelectorAll:()=>[],querySelector:()=>inspector},detail={innerHTML:'',querySelectorAll:()=>[]};const ctx={buildModelMassStages,buildModelTimeline,filtered:[{product_code:'A',model_name:'S956'}],$:id=>id==='stErpModelTimeline'?host:detail,money:new Intl.NumberFormat('vi-VN'),esc:v=>String(v??''),chartFilters:()=>({from:'',to:'2026-01-10'}),todayIso:()=> '2026-01-10',dateLabel:v=>v};vm.createContext(ctx);vm.runInContext(source.slice(source.indexOf('let erpModelTimelineContext='),source.indexOf('\nlet erpHistoryReady='))+source.slice(source.indexOf('function filterErpSelectedModels('),source.indexOf('\nasync function loadErpModelSummary(')),ctx);ctx.rows=rows;ctx.daily=daily;vm.runInContext("renderErpModelTimeline(rows,'all',daily)",ctx);return {ctx,host,detail}}
test('overview lists Model rows only; Parent Codes live in Detail below',()=>{const {host,detail}=renderer();assert.match(host.innerHTML,/<th>Model<\/th>/);assert.doesNotMatch(host.innerHTML,/scope="row">A|>Parent Code</);assert.match(host.innerHTML,/Giá đại diện hiện tại/);assert.match(host.innerHTML,/>2.110 đ</);assert.match(detail.innerHTML,/<th>Parent Code<\/th>/);assert.match(detail.innerHTML,/>A<\/button>/);assert.match(detail.innerHTML,/>B<\/button>/)});
test('period mapping uses the filtered catalog without inventing a price',()=>{const {ctx}=renderer();ctx.rows=[{parent_code:'A',model_name:'Chưa đối chiếu Model',net_price:1000},{parent_code:'C',model_name:'S741',net_price:12000}];const result=vm.runInContext('filterErpSelectedModels(rows)',ctx);assert.equal(result.length,1);assert.equal(result[0].model_name,'S956');assert.equal(result[0].net_price,1000)});

test('development Plan is retained but first price above 1000 resets mass GAP',()=>{const ps=[p('A','2026-01-01','2026-01-03',1000),p('A','2026-01-04','2026-01-06',10000,1000),p('A','2026-01-07','2026-01-10',11000,10000)];const ds=[d('A','2026-01-02',1000,200),d('A','2026-01-05',10000,300),d('A','2026-01-08',11000,100)];const [m]=buildModelTimeline(ps,ds,{to:'2026-01-10'});assert.equal(m.developmentQty,200);assert.equal(m.massQty,400);assert.equal(m.qty,600);assert.equal(m.unknownQty,0);assert.equal(m.gap,100000);assert.deepEqual(m.segments.map(s=>s.phase),['development','mass-baseline','mass']);assert.equal(m.segments[0].details[0].gap_value,null);assert.equal(m.segments[1].details[0].gap_value,0);assert.equal(m.segments[2].details[0].mass_base_price,10000);const [clipped]=buildModelTimeline(ps,ds,{from:'2026-01-08',to:'2026-01-10'});assert.equal(clipped.gap,100000);assert.equal(clipped.details[0].mass_base_price,10000)});
test('S947 representative prefers mass suffix A over development A, without averaging 1000 into price',()=>{const ps=[p('GH96-21341A','2026-01-01','2026-01-10',1000),p('GH96-21998A','2026-01-02','2026-01-10',7658),p('GH96-21998B','2026-01-02','2026-01-10',7658),p('GH96-21998C','2026-01-02','2026-01-10',7658),p('GH96-21998D','2026-01-02','2026-01-10',7658)];const ds=[d('GH96-21341A','2026-01-01',1000,100000),d('GH96-21998A','2026-01-03',7658,50)];const [m]=buildModelTimeline(ps,ds,{to:'2026-01-10'});assert.equal(m.currentPrice,7658);assert.equal(m.representativeCode,'GH96-21998A');assert.equal(m.developmentQty,100000);assert.equal(m.gap,0);assert.equal(m.unknownQty,0)});
test('mass does not count a return from development as a 1000-to-mass increase',()=>{const ps=[p('A','2026-01-01','2026-01-02',10000),p('A','2026-01-03','2026-01-04',1000,10000),p('A','2026-01-05','2026-01-10',11000,1000)];const mass=applyMassRules(ps);assert.equal(mass.at(-1).old_price,10000);assert.equal(mass.at(-1).mass_base_price,10000)});
test('compact summary opens a Model dialog and closes with its X button',()=>{
 const button={dataset:{summaryModel:'0'}},close={},summary={innerHTML:'',querySelectorAll:()=>[button]},detail={innerHTML:'',hidden:true,querySelector:()=>close,querySelectorAll:()=>[],scrollIntoView(){}};
 const x={focus(){}},title={},dialog={open:false,querySelector:()=>x,showModal(){this.open=true},close(){this.open=false}};
 const ctx={buildModelMassStages,buildModelTimeline,applyMassRules,$:id=>id==='stErpModelSummary'?summary:id==='stErpOverviewDialog'?dialog:id==='stErpOverviewDialogTitle'?title:detail,chartFilters:()=>({from:'',to:'2026-01-10'}),todayIso:()=> '2026-01-10',esc:v=>String(v??''),dateLabel:v=>v||'—',money:new Intl.NumberFormat('vi-VN'),rows,daily};vm.createContext(ctx);
 vm.runInContext(source.slice(source.indexOf('function renderErpCompactSummary('),source.indexOf('\nlet erpHistoryReady=')),ctx);vm.runInContext('renderErpCompactSummary(rows,daily)',ctx);
 assert.equal((summary.innerHTML.match(/<tbody>(.*?)<\/tbody>/s)[1].match(/<tr>/g)||[]).length,1);assert.doesNotMatch(summary.innerHTML,/erp-price-pair/);assert.equal(detail.hidden,true);
 button.onclick();assert.equal(dialog.open,true);assert.equal(title.textContent,'S956');assert.equal(detail.hidden,false);assert.match(detail.innerHTML,/Parent Code · S956/);assert.equal((detail.innerHTML.match(/data-overview-code=/g)||[]).length,2);x.onclick();assert.equal(dialog.open,false);button.onclick();assert.equal(dialog.open,true);close.onclick();assert.equal(dialog.open,false);
});
test('mass financial averages exclude development price when Model has mass codes',()=>{
 const ctx={modelKey:s=>s,rows:[{model_name:'S947 Block 3',current_price:1000},...Array.from({length:4},()=>({model_name:'S947 Block 3',current_price:7658}))]};vm.createContext(ctx);vm.runInContext(source.slice(source.indexOf('function massFinancialRows('),source.indexOf('\nfunction renderKpis(')),ctx);const mean=vm.runInContext('massFinancialRows(rows).reduce((n,r)=>n+r.current_price,0)/massFinancialRows(rows).length',ctx);assert.equal(mean,7658);
});
test('Excel records development separately and resets mass price baseline',()=>{
 const ctx={applyMassRules,rows:[{...p('A','2026-01-01','2026-01-03',1000),plan_qty:200},{...p('A','2026-01-04','2026-01-06',10000,1000),plan_qty:300},{...p('A','2026-01-07','2026-01-10',11000,10000),plan_qty:100}]};vm.createContext(ctx);vm.runInContext(source.slice(source.indexOf('function erpPeriodExportRows('),source.indexOf('\nfunction appendErpPeriodSheet(')),ctx);const data=vm.runInContext('erpPeriodExportRows(rows)',ctx);assert.equal(data[0]['GAP sau thay đổi (VND)'],null);assert.equal(data[1]['GAP sau thay đổi (VND)'],0);assert.equal(data[1]['Giá gốc (VND/EA)'],10000);assert.equal(data[2]['GAP sau thay đổi (VND)'],100000);assert.equal(data[2]['GAP gốc lũy kế (VND)'],100000);
});

test('representative has no suffix requirement and may be B, C or another mass code',()=>{const ps=[{...p('GH96-TESTA','2026-01-01','2026-01-10',1000),plan_qty:500000},{...p('GH96-TESTB','2026-01-02','2026-01-10',7000),plan_qty:100},{...p('GH96-TESTC','2026-01-02','2026-01-10',7100),plan_qty:300}];const [m]=buildModelTimeline(ps,[d('GH96-TESTB','2026-01-03',7000,100),d('GH96-TESTC','2026-01-03',7100,300)],{to:'2026-01-10'});assert.equal(m.representativeCode,'GH96-TESTC');assert.equal(m.currentPrice,7100);assert.equal(m.massQty,400);assert.equal(m.gap,0)});


test('all three price bands retain exact Plan and only mass changes generate GAP',()=>{
 const ps=[p('A','2026-01-01','2026-01-01',0),p('A','2026-01-02','2026-01-02',500),p('A','2026-01-03','2026-01-03',1000),p('A','2026-01-04','2026-01-04',10000),p('A','2026-01-05','2026-01-05',11000),p('A','2026-01-06','2026-01-06',10500)];
 const ds=ps.map((r,i)=>d('A',r.start_date,r.net_price,(i+1)*100));
 const [m]=buildModelTimeline(ps,ds,{to:'2026-01-06'});
 assert.equal(m.belowThresholdQty,300);assert.equal(m.developmentQty,300);assert.equal(m.massQty,1500);assert.equal(m.qty,2100);assert.equal(m.qty,m.belowThresholdQty+m.developmentQty+m.massQty);assert.equal(m.unknownQty,0);
 assert.equal(m.up,500000);assert.equal(m.down,-300000);assert.equal(m.gap,200000);assert.equal(m.value,16200000);
 assert.equal(m.segments[0].currentPrice,0);assert.equal(m.segments[0].phase,'below-threshold');assert.equal(m.details[0].gap_value,null);assert.equal(m.details[3].gap_value,0);
 const [clipped]=buildModelTimeline(ps,ds,{from:'2026-01-05',to:'2026-01-06'});assert.equal(clipped.massQty,1100);assert.equal(clipped.gap,200000);assert.equal(clipped.belowThresholdQty,0);
});
test('a Model can show a known early price before its eventual representative starts',()=>{
 const ps=[{...p('B','2026-01-01','2026-01-10',1000),plan_qty:10},{...p('C','2026-01-04','2026-01-10',7000),plan_qty:1000}];const [m]=buildModelTimeline(ps,[d('B','2026-01-01',1000,10),d('C','2026-01-04',7000,1000)],{to:'2026-01-10'});assert.equal(m.representativeCode,'C');assert.equal(m.segments[0].currentPrice,1000);assert.equal(m.segments[0].priceUnknown,false);
});
test('Excel exports each price band without assigning pre-mass Plan to mass GAP',()=>{
 const ctx={applyMassRules,rows:[{...p('A','2026-01-01','2026-01-01',0),plan_qty:100},{...p('A','2026-01-02','2026-01-02',1000),plan_qty:200},{...p('A','2026-01-03','2026-01-03',11000),plan_qty:300}]};vm.createContext(ctx);vm.runInContext(source.slice(source.indexOf('function erpPeriodExportRows('),source.indexOf('\nfunction appendErpPeriodSheet(')),ctx);const data=vm.runInContext('erpPeriodExportRows(rows)',ctx);
 assert.equal(data[0]['Plan giá <1000 (EA)'],100);assert.equal(data[0]['GAP so giá gốc (VND)'],null);assert.equal(data[0]['GAP sau thay đổi (VND)'],null);assert.equal(data[1]['Plan giá =1000 (EA)'],200);assert.equal(data[2]['Plan giá >1000 (EA)'],300);assert.equal(data[2]['GAP sau thay đổi (VND)'],0);
});
test('ERP sync accepts an explicit zero but rejects blank, null, negative and invalid prices',()=>{
 const edge=fs.readFileSync(new URL('../supabase/functions/st-erp-preview/index.ts',import.meta.url),'utf8');const extraction=edge.match(/const rawPrice = order.custom_gmes_raw_net_price;[\s\S]*?const net_price = [^;]+;/)[0];
 const parse=raw=>vm.runInNewContext(extraction+'net_price',{order:{custom_gmes_raw_net_price:raw}});
 assert.equal(parse(0),0);assert.equal(parse('0'),0);assert.equal(parse(500),500);for(const raw of [null,undefined,'','   ','bad'])assert.equal(Number.isFinite(parse(raw)),false);assert.match(edge,/net_price < 0/);assert.equal(parse(-1)<0,true);
});

test('Plan band totals never drop actual ERP quantities when a period is unresolved',()=>{
 const [m]=buildModelTimeline([p('A','2026-01-01','2026-01-02',11000)],[d('A','2026-01-01',11000,100),d('A','2026-01-02',12000,200),d('A','2026-01-02',0,30),d('A','2026-01-02',1000,40)],{to:'2026-01-02'});assert.equal(m.massQty,300);assert.equal(m.belowThresholdQty,30);assert.equal(m.developmentQty,40);assert.equal(m.qty,370);assert.equal(m.unknownQty,200);
});


test('S958 mass stage excludes development and does not split for new codes at the same price',()=>{
 const ps=[p('B','2026-11-27','2026-11-27',10),p('B','2026-11-28','2026-12-03',9746),p('C','2026-11-30','2026-12-03',9746),p('A','2026-12-02','2026-12-03',9746)];
 const ds=[d('B','2026-11-27',10,200),d('B','2026-11-28',9746,8500),d('C','2026-11-30',9746,16500),d('A','2026-12-02',9746,3500)];const stages=buildModelMassStages(ps,ds,{to:'2026-12-03'});
 assert.equal(stages.length,1);assert.equal(stages[0].start_date,'2026-11-28');assert.equal(stages[0].qty,28500);assert.equal(stages[0].cumulativeQty,28500);assert.equal(stages[0].value,277761000);assert.equal(stages[0].gap,0);assert.deepEqual(stages[0].prices,[9746]);
});
test('stage Plan accumulates from mass while each stage keeps its actual prices and GAP',()=>{
 const ps=[p('A','2026-01-01','2026-01-03',10000),p('A','2026-01-04','2026-01-06',11000),p('A','2026-01-07','2026-01-10',12000)];const ds=[d('A','2026-01-01',10000,100),d('A','2026-01-04',11000,200),d('A','2026-01-07',12000,1000)];const stages=buildModelMassStages(ps,ds,{to:'2026-01-10'});
 assert.deepEqual(stages.map(s=>s.qty),[100,200,1000]);assert.deepEqual(stages.map(s=>s.cumulativeQty),[100,300,1300]);assert.deepEqual(stages.map(s=>s.gap),[0,200000,1000000]);assert.equal(stages.at(-1).cumulativeGap,1200000);
 const clipped=buildModelMassStages(ps,ds,{from:'2026-01-05',to:'2026-01-10'});assert.equal(clipped[0].qty,0);assert.equal(clipped[0].cumulativeQty,300);assert.equal(clipped.at(-1).cumulativeQty,1300);
});
test('asynchronous code changes create exact stage boundaries and preserve unknown GAP',()=>{
 const ps=[p('A','2026-01-01','2026-01-03',10000),p('A','2026-01-04','2026-01-10',11000),p('B','2026-01-02','2026-01-06',10000),{...p('B','2026-01-07','2026-01-10',12000),mixed:true}];const ds=[d('A','2026-01-01',10000,100),d('B','2026-01-02',10000,200),d('A','2026-01-04',11000,300),d('B','2026-01-06',10000,400),d('B','2026-01-07',12000,50)];const ss=buildModelMassStages(ps,ds,{to:'2026-01-10'});
 assert.deepEqual(ss.map(s=>s.start_date),['2026-01-01','2026-01-04','2026-01-07']);assert.deepEqual(ss.map(s=>s.qty),[300,700,50]);assert.equal(ss.at(-1).cumulativeQty,1050);assert.equal(ss.at(-1).unknownQty,50);assert.equal(ss.at(-1).cumulativeGap,300000);
});
