import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../st-info.js',import.meta.url),'utf8');
function renderer(rows){
 const inspector={innerHTML:''},host={innerHTML:'',querySelectorAll:()=>[],querySelector:()=>inspector};
 const ctx={filtered:[{product_code:'GH96-A',model_name:'S956'}],$:()=>host,money:new Intl.NumberFormat('vi-VN'),esc:v=>String(v??''),todayIso:()=> '2026-12-02',dateLabel:v=>v};
 vm.createContext(ctx);
 vm.runInContext(source.slice(source.indexOf('function renderErpModelTimeline('),source.indexOf('\nlet erpHistoryReady='))+source.slice(source.indexOf('function filterErpSelectedModels('),source.indexOf('\nasync function loadErpModelSummary(')),ctx);
 ctx.rows=rows;vm.runInContext("renderErpModelTimeline(rows,'S956')",ctx);
 return {ctx,host,inspector};
}
test('one-day latest price remains readable in a separate current-price column',()=>{
 const rows=[{model_name:'S956',parent_code:'GH96-A',start_date:'2026-01-01',end_date:'2026-12-01',net_price:100,plan_qty:10},{model_name:'S956',parent_code:'GH96-A',start_date:'2026-12-02',end_date:'2026-12-02',net_price:120,plan_qty:1000,gap_value:20000}];
 const {host,inspector}=renderer(rows.reverse());
 assert.match(host.innerHTML,/Giá hiện tại/);
 assert.match(host.innerHTML,/<b>120<\/b><small>Từ 2026-12-02/);
 assert.match(inspector.innerHTML,/120 đ\/EA/);assert.match(inspector.innerHTML,/1.000 EA/);assert.match(inspector.innerHTML,/120.000 đ/);assert.match(inspector.innerHTML,/\+20.000 đ/);
 assert.ok(host.innerHTML.indexOf('2026-01-01')<host.innerHTML.indexOf('2026-12-02 · Hôm nay'));
});
test('periods inherit BOM-resolved catalog model while retaining ERP price 1000',()=>{
 const {ctx}=renderer([]);ctx.rows=[{parent_code:'GH96-A',model_name:'Chưa đối chiếu Model',net_price:1000},{parent_code:'GH96-B',model_name:'S741',net_price:12000}];
 const result=vm.runInContext('filterErpSelectedModels(rows)',ctx);
 assert.equal(result.length,1);assert.equal(result[0].model_name,'S956');assert.equal(result[0].net_price,1000);
});
test('multiple ERP prices are not presented as a single confirmed current price',()=>{
 const {host}=renderer([{model_name:'S956',parent_code:'GH96-A',start_date:'2026-12-02',end_date:'2026-12-02',net_price:120,plan_qty:10,mixed:true}]);
 assert.match(host.innerHTML,/<b>Nhiều giá<\/b>/);
});
