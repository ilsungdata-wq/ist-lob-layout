import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {buildStDashboardModels,stDashboardCards,createStDashboard} from '../services/st-dashboard.js';
const p=(code,start,end,price,model='F776 Main')=>({parent_code:code,model_name:model,start_date:start,end_date:end,net_price:price});
const d=(code,date,price,qty)=>({parent_code:code,rd_date:date,net_price:price,plan_qty:qty});
const periods=[p('B','2026-01-01','2026-01-03',24161),p('B','2026-01-04','2026-01-06',25741),p('B','2026-01-07','2026-01-10',25193)];
const daily=[d('B','2026-01-01',24161,180000),d('B','2026-01-04',25741,30000),d('B','2026-01-08',25193,90000)];
test('dashboard separates a positive mass-baseline gain from a negative last-change GAP',()=>{
 const [m]=buildStDashboardModels(periods,daily,{to:'2026-01-10'});
 assert.equal(m.baseGap,140280000);assert.equal(m.latestGap,-49320000);assert.equal(m.massQty,300000);assert.equal(m.currentPrice,25193);assert.equal(m.representativeCode,'B');
 assert.deepEqual(m.stages.map(s=>s.baseGap),[0,47400000,92880000]);assert.deepEqual(m.stages.map(s=>s.cumulativeQty),[180000,210000,300000]);
 const html=stDashboardCards([m],{modelDetail:true});assert.match(html,/GAP so giá khởi điểm mass/);assert.match(html,/GAP giai đoạn mới nhất/);assert.match(html,/140\.280\.000/);assert.match(html,/-49\.320\.000/);
});
test('new mass S958 Block 3 retains all three Plan bands and starts with zero mass GAP',()=>{
 const ps=[p('B','2026-11-26','2026-11-26',10,'S958 Block 3'),p('B','2026-11-27','2026-11-27',1000,'S958 Block 3'),p('B','2026-11-28','2026-12-10',9746,'S958 Block 3')];
 const ds=[d('B','2026-11-26',10,200),d('B','2026-11-27',1000,300),d('B','2026-11-28',9746,28500)];
 const [m]=buildStDashboardModels(ps,ds,{to:'2026-12-10'});assert.equal(m.massStart,'2026-11-28');assert.equal(m.belowThresholdQty,200);assert.equal(m.developmentQty,300);assert.equal(m.massQty,28500);assert.equal(m.massValue,277761000);assert.equal(m.baseGap,0);assert.equal(m.latestGap,0);assert.equal(m.massSegments[0].start_date,'2026-11-28');
});
test('date filtering clips actual daily Plan while cumulative Plan remains mass-to-date',()=>{
 const [m]=buildStDashboardModels(periods,daily,{from:'2026-01-07',to:'2026-01-10'});assert.equal(m.massQty,90000);assert.equal(m.baseGap,92880000);assert.equal(m.latestGap,-49320000);assert.equal(m.stages[0].cumulativeQty,300000);assert.equal(m.massValue,2267370000);
});
test('asynchronous codes never apply representative prices to other code Plan',()=>{
 const ps=[p('A','2026-01-01','2026-01-04',10000),p('A','2026-01-05','2026-01-10',11000),p('C','2026-01-01','2026-01-06',20000),p('C','2026-01-07','2026-01-10',19000)];
 const ds=[d('A','2026-01-05',11000,100),d('C','2026-01-06',20000,900),d('C','2026-01-07',19000,50)];const [m]=buildStDashboardModels(ps,ds,{to:'2026-01-10'});assert.equal(m.massQty,1050);assert.equal(m.baseGap,50000);assert.equal(m.massValue,20050000);assert.equal(m.stages.reduce((n,s)=>n+s.qty,0),1050);
});
test('unmatched daily mass prices are visibly unresolved rather than assigned zero GAP',()=>{
 const [m]=buildStDashboardModels([p('A','2026-01-01','2026-01-10',10000)],[d('A','2026-01-02',12000,200)],{to:'2026-01-10'});assert.equal(m.baseUnknownQty,200);assert.equal(m.massQty,200);assert.equal(m.massValue,2400000);assert.match(stDashboardCards([m],{modelDetail:true}),/200 EA chưa xác định GAP/);
 assert.match(stDashboardCards([]),/Không có dữ liệu/);
});
test('controller keeps Parent Codes in the modal and binds X/backdrop closing',()=>{
 const nodes=new Map(),buttons=[],close={focus(){}};const node=id=>{if(!nodes.has(id))nodes.set(id,{innerHTML:'',textContent:'',hidden:false,open:false,classList:{toggle(){}},querySelectorAll(){return[]},querySelector(){return close},showModal(){this.open=true},close(){this.open=false}});return nodes.get(id)};
 const document={getElementById:node};let selectedCode='';const view=createStDashboard({document,onCode:c=>selectedCode=c});view.render({periods,daily,filters:{to:'2026-01-10'}});
 const timeline=node('stErpModelTimeline').innerHTML;assert.equal((timeline.match(/class="stdash-model-row"/g)||[]).length,1);assert.doesNotMatch(timeline,/Parent Code<\/th>/);assert.match(timeline,/25\.193 đ/);
 view.openModel(0);assert.equal(node('stDashboardDialog').open,true);assert.equal(node('stDashboardDialogTitle').textContent,'F776 Main');assert.match(node('stDashboardDialogContent').innerHTML,/data-dashboard-code="B"/);assert.match(node('stDashboardDialogContent').innerHTML,/Plan lũy kế/);close.onclick();assert.equal(node('stDashboardDialog').open,false);
 view.openModel(0);const dialog=node('stDashboardDialog');dialog.onclick({target:dialog});assert.equal(dialog.open,false);
});
test('KPI strip computes per-person price by Model and Published SX+QC, without NaN on empty results',()=>{
 const source=fs.readFileSync(new URL('../st-info.js',import.meta.url),'utf8'),host={innerHTML:''};
 const ctx={catalog:[],modelMetricRows:[],modelReportMetricRows:[{model_name:'S947 Block',direct_mp:12,uph:230,lob:85.6}],massFinancialRows:r=>r.filter(x=>x.current_price>1000),lobModelKey:s=>s.toLowerCase().replace('block 3','block'),modelKey:s=>s.toLowerCase(),percentValue:Number,percent:n=>n,decimal:new Intl.NumberFormat('vi-VN',{maximumFractionDigits:3}),money:new Intl.NumberFormat('vi-VN',{maximumFractionDigits:0}),esc:String,$:()=>host,rows:[{model_name:'S947 Block 3',current_price:1000,current_st:1},{model_name:'S947 Block 3',current_price:7658,current_st:2.223}]};vm.createContext(ctx);vm.runInContext(source.slice(source.indexOf('function renderKpis('),source.indexOf("let stCommittedSearch=''")),ctx);vm.runInContext('renderKpis(rows)',ctx);assert.match(host.innerHTML,/638 đ\/MP/);assert.match(host.innerHTML,/19,17 EA\/người\/giờ/);assert.match(host.innerHTML,/12 người/);vm.runInContext('renderKpis([])',ctx);assert.doesNotMatch(host.innerHTML,/NaN|Infinity|638/);
});

test('overview restores GAP increase, decrease and net from previous-price differences',()=>{
 const [m]=buildStDashboardModels(periods,daily,{to:'2026-01-10'}),html=stDashboardCards([m]);
 assert.match(html,/>GAP tăng</);assert.match(html,/>GAP giảm</);assert.match(html,/>GAP ròng</);
 assert.match(html,/47\.400\.000 đ/);assert.match(html,/-49\.320\.000 đ/);assert.match(html,/-1\.920\.000 đ/);
 assert.doesNotMatch(html,/GAP so giá khởi điểm mass|GAP giai đoạn mới nhất|Plan sản xuất mass/);
});

test('business rates use mass Plan and published direct hours only',async()=>{
 const {businessRows}=await import('../services/st-dashboard.js');
 const models=buildStDashboardModels(periods,daily,{from:'2026-01-07',to:'2026-01-10'});
 const [row]=businessRows(models,[{model_name:'F776 Main',direct_mp:30,uph:300}]);
 assert.equal(row.hours,9000);assert.equal(row.value,25193*90000);
 assert.equal(row.rate,251930);assert.equal(businessRows(models,[])[0].rate,null);
});

test('UPH is rounded for display while the initial scenario preserves the LOB rate',async()=>{
 const {displayUph,scenarioUph}=await import('../services/st-dashboard.js');
 assert.deepEqual([213.6,213.5,213.4,0,null].map(displayUph),['214','214','213','—','—']);
 assert.equal(scenarioUph('214',213.6),213.6);
 assert.equal(scenarioUph('220',213.6),220);
 assert.equal(scenarioUph('214',213.6,true),214);
 assert.equal(scenarioUph('214',0),214);
});
