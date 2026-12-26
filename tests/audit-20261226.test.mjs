import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {spawnSync} from 'node:child_process';

const source=fs.readFileSync(new URL('../st-info.js',import.meta.url),'utf8');
const parse=source.slice(source.indexOf('function normalizedHeader('),source.indexOf('async function readVocFile('));
function parsers(){const context=vm.createContext({Date});vm.runInContext(parse,context);return context}

test('VOC prices accept numeric cells, Vietnamese separators and decimal amounts',()=>{
 const c=parsers();
 for(const [input,expected] of [[9746.5,9746.5],['9.746',9746],['9,746',9746],['9.746,50',9746.5],['9,746.50',9746.5],['3445,5',3445.5],['0',0]])assert.equal(c.parsePrice(input),expected);
 for(const input of ['',null,'9.746.5','abc'])assert.ok(Number.isNaN(c.parsePrice(input)));
});

test('VOC dates reject empty and impossible dates instead of inventing today',()=>{
 const c=parsers();
 for(const input of ['',null,'2027-02-29','31/04/2027',new Date(NaN)])assert.equal(c.parseDate(input),'');
 assert.equal(c.parseDate('29/02/2028'),'2028-02-29');assert.equal(c.parseDate('2027-01-02'),'2027-01-02');
});

test('real Excel date and price cells import correctly in the factory timezone',()=>{
 const result=spawnSync(process.execPath,['--input-type=commonjs','-e',String.raw`
 const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
 require('./vendor/xlsx-style-1.2.0.js');const XLSX=globalThis.ISTStyledXlsx;
 const source=fs.readFileSync('st-info.js','utf8'),helpers=source.slice(source.indexOf('function normalizedHeader('),source.indexOf('async function readVocFile('));
 const importer=source.slice(source.indexOf('async function importErpVoc('),source.indexOf('function stWindows('));
 async function run(price){
  const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,XLSX.utils.json_to_sheet([{'Parent Code':'GH96-TEST','Ngày đổi giá':new Date(2027,0,2),'Giá mới':price}]),'VOC');
  const bytes=XLSX.write(book,{type:'buffer',bookType:'xlsx'}),posted=[],status={textContent:''};
  const context=vm.createContext({Date,XLSX,canImport:()=>true,$:()=>status,confirm:()=>true,readErpPeriods:async()=>[{parent_code:'GH96-TEST',start_date:'2027-01-02',net_price:9746.5}],supabaseRequest:async(url,options)=>posted.push(options.body),renderErpTimeline(){}});
  vm.runInContext(helpers+importer,context);await context.importErpVoc({arrayBuffer:async()=>bytes});
  assert.equal(posted.length,1,status.textContent);assert.equal(posted[0][0].change_date,'2027-01-02');assert.equal(posted[0][0].net_price,9746.5);
 }
 (async()=>{await run(9746.5);await run('9.746,50')})().catch(error=>{console.error(error);process.exitCode=1});
 `],{cwd:new URL('../',import.meta.url),env:{...process.env,TZ:'Asia/Bangkok'},encoding:'utf8'});
 assert.equal(result.status,0,result.stderr||result.stdout);
});

test('price-import preview excludes impossible effective dates',async()=>{
 const rows=[{'Parent Code':'GH96-TEST','Ngày hiệu lực':'2027-02-29','Giá mới':9746},{'Parent Code':'GH96-OK','Ngày hiệu lực':'02/01/2027','Giá mới':9746}];
 const context=vm.createContext({Date,catalog:[{product_code:'GH96-TEST'},{product_code:'GH96-OK'}],vocRows:[],XLSX:{read:()=>({SheetNames:['VOC'],Sheets:{VOC:{}}}),utils:{sheet_to_json:()=>rows}},renderVocPreview(){}});
 vm.runInContext(parse+source.slice(source.indexOf('async function readVocFile('),source.indexOf('function renderVocPreview(')),context);
 await context.readVocFile({arrayBuffer:async()=>new ArrayBuffer(0)});
 assert.equal(context.vocRows[0].valid,false);assert.equal(context.vocRows[1].valid,true);
});

test('monthly history keeps correct month keys across timezones and preserves historical prices',()=>{
 for(const timezone of ['Asia/Bangkok','UTC','America/Los_Angeles']){
  const result=spawnSync(process.execPath,['--input-type=commonjs','-e',String.raw`
   const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),source=fs.readFileSync('st-info.js','utf8');
   let filters={from:'2026-10-01',to:'2026-11-30',period:'month'};
   const c=vm.createContext({chartFilters:()=>filters,todayIso:()=>'2026-12-26'});
   vm.runInContext(source.slice(source.indexOf('function periodKey('),source.indexOf('function chartHtml(')),c);
   const history=[{change_date:'2026-10-01',new_price:10000,new_st:3},{change_date:'2026-11-01',new_price:11000,new_st:4}];
   const points=c.historyPoints(history,[{current_price:20000,current_st:7}]);
   assert.deepEqual(Array.from(points,p=>p.key),['2026-10','2026-11']);assert.equal(points[1].price,11000);assert.equal(points[1].date,'2026-11-01');assert.ok(!points[1].current);
   filters={from:'',to:'',period:'month'};const current=c.historyPoints(history,[{current_price:20000,current_st:7}]);
   assert.deepEqual(Array.from(current,p=>p.key),['2026-10','2026-11','2026-12']);assert.equal(current[2].price,20000);assert.equal(current[2].current,true);
  `],{cwd:new URL('../',import.meta.url),env:{...process.env,TZ:timezone},encoding:'utf8'});
  assert.equal(result.status,0,timezone+': '+(result.stderr||result.stdout));
 }
});

test('invalid date labels cannot crash status and history rendering',()=>{
 const c=vm.createContext({esc:String});vm.runInContext(source.slice(source.indexOf('const dateLabel='),source.indexOf('const modelKey=')),c);
 assert.equal(vm.runInContext("dateLabel('invalid')",c),'invalid');assert.equal(vm.runInContext("dateTimeLabel('invalid')",c),'invalid');
});

test('Jig KPI filters and toggles stations with equipment while preserving their LOB numbers',()=>{
 const equipment=fs.readFileSync(new URL('../equipment-field.js',import.meta.url),'utf8'),pure=vm.createContext({});vm.runInContext(equipment,pure);
 const model={processes:[{id:'a',stt:2,jigs:[]},{id:'b',stt:7,jigs:[{name:'Jig',spec:''}]},{id:'c',stt:12,jig:'Legacy Jig'}]};
 assert.deepEqual(Array.from(pure.ISTEquipmentField.stationsFor(model,'','jigs'),row=>row.no),[7,12]);
 let renders=0;const buttons=['all','jigs','specified','missing'].map(key=>({dataset:{eqKpi:key}})),select={value:'all'},strip={innerHTML:'',querySelectorAll:()=>buttons};
 const context=vm.createContext({$:id=>id==='eqKpiStrip'?strip:select,filter:'all',escape:String,renderField:()=>renders++});
 vm.runInContext(equipment.slice(equipment.indexOf(' function renderKpis('),equipment.indexOf(' function ensureUI(')),context);
 context.renderKpis({total:3,jigs:2,specified:0,missing:3});buttons[1].onclick();assert.equal(context.filter,'jigs');assert.equal(select.value,'jigs');
 buttons[1].onclick();assert.equal(context.filter,'all');assert.equal(select.value,'all');assert.equal(renders,2);
});
