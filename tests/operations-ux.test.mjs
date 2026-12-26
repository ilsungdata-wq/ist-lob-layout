import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {gapBreakdown,mountGapExplorer} from '../services/gap-explorer.js';
import {buildStDashboardModels} from '../services/st-dashboard.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const values=new Map();
const sandbox=vm.createContext({localStorage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)}});
vm.runInContext(read('operations-ux.js'),sandbox);
vm.runInContext(read('equipment-field.js'),sandbox);
const {ISTOperations:ux,ISTEquipmentField:eq}=sandbox;

test('price reference switches between previous-period and original-price totals without blending movements',()=>{
 const periods=[12000,14000,13000].map((net_price,i)=>({parent_code:'X',model_name:'Mixed',start_date:'2026-01-0'+(i+1),end_date:'2026-01-0'+(i+1),net_price}));
 const daily=periods.map(p=>({...p,rd_date:p.start_date,plan_qty:10}));
 const models=buildStDashboardModels(periods,daily,{from:'2026-01-01',to:'2026-01-03'});
 const before=JSON.stringify(models);
 const first=gapBreakdown(models,'previous'),second=gapBreakdown(models,'base');
 assert.deepEqual([first.up,first.down,first.net],[20000,-10000,10000]);
 assert.deepEqual([second.up,second.down,second.net],[30000,0,30000]);
 assert.equal(first.groups.down[0].index,first.groups.up[0].index);
 assert.equal(second.groups.down.length,0);
 assert.equal(JSON.stringify(models),before);
});

test('positive and negative rankings keep independent top fives and drill into all contributors by model index',()=>{
 const models=Array.from({length:14},(_,i)=>({model_name:'M'+i,gap:i%2?-i:i,down:i%2?-i:0,up:i%2?0:i,massQty:10,unknownQty:i%3,baseUnknownQty:1}));
 const data=gapBreakdown(models);
 assert.deepEqual(data.groups.down.slice(0,5).map(r=>r.index),[13,11,9,7,5]);
 assert.deepEqual(data.groups.up.slice(0,5).map(r=>r.index),[12,10,8,6,4]);
 assert.equal(data.groups.down.length,7);
 assert.equal(data.net,data.up+data.down);
 assert.equal(data.unknown,13);
 assert.equal(gapBreakdown(models,'base').unknown,14);
 assert.equal(gapBreakdown([]).groups.net.length,0);
});

test('GAP controls, unresolved plan and detail buttons stay linked when changing basis and escape model names',()=>{
 const trigger={dataset:{basis:'base'}},negative={dataset:{gapDetail:'down'}},unknown={dataset:{gapDetail:'unknown'}},focus={focus(){}};
 const strip={querySelectorAll:s=>s==='[data-basis]'?[trigger]:[negative,unknown],querySelector:()=>focus};
 let opened=null;
 const modelButton={dataset:{gapModel:'0'}},ranks={querySelectorAll:()=>[modelButton]};
 const home={ownerDocument:{},querySelector:s=>s==='.gap-explorer'?strip:ranks};
 const dialog={querySelector:()=>({}),querySelectorAll:()=>[modelButton],showModal(){this.open=true},close(){this.open=false}};
 const doc={getElementById:id=>id==='biz-home'?home:id==='gapList'?dialog:{querySelectorAll:()=>[]}};
 const pref={basis:'previous'};
 mountGapExplorer(doc,[{model_name:'<x>',up:40,down:-30,gap:10,baseGap:-55,massQty:12,baseUnknownQty:3}],i=>opened=i,pref);
 assert.match(strip.innerHTML,/\+10 đ/);assert.doesNotMatch(ranks.innerHTML,/<x>/);
 trigger.onclick();assert.equal(pref.basis,'base');assert.match(strip.innerHTML,/-55 đ/);assert.match(strip.innerHTML,/3 EA/);
 unknown.onclick();assert.match(dialog.innerHTML,/&lt;x&gt;/);
 negative.onclick();assert.match(dialog.innerHTML,/GAP giảm · -55 đ/);
 modelButton.onclick();assert.equal(opened,0);assert.equal(dialog.open,false);
});

test('home target is local, respects displayed rounding, missing LOB and non-mutating sorts',()=>{
 assert.equal(ux.readTarget(),85);
 for(const n of [null,'bad',0,102])assert.equal(ux.targetOf(n),85);
 ux.saveTarget(87.5);assert.equal(ux.readTarget(),87.5);
 const list=[{lob:0,neck:0},{lob:.8499,neck:19},{lob:.7,neck:17},{lob:.8,neck:22}].map(model=>({model}));
 const ordered=ux.homeRows(list,m=>m,85,'lob',false);
 assert.equal(ordered.bands.get(list[0]),'unknown');
 assert.equal(ordered.bands.get(list[1]),'met');
 assert.equal(ordered.entries[0],list[2]);assert.equal(ordered.entries.at(-1),list[0]);
 assert.equal(ordered.below,2);
 const low=ux.homeRows(list,m=>m,85,'neck',true);
 assert.deepEqual(Array.from(low.entries,x=>x.model.neck),[22,17]);
 assert.equal(list[0].model.lob,0);
});

test('LOB highlights active bottlenecks using seconds per operator and preserves station numbers',()=>{
 const processes=[{time:200,isActive:false},{time:26,mp:2},{time:15},{time:14},{time:null},{time:12}];
 const priority=ux.priorities(processes,s=>Number(s.time)/Math.max(1,s.mp||1));
 assert.equal(priority.total,5);
 assert.deepEqual(Array.from(priority.top,r=>r.no),[3,4,2]);
 assert.deepEqual(Array.from(priority.missing,r=>r.no),[5]);
});

test('Jig readiness excludes explicit N/A only, identifies missing specs and follows real jig assignments',()=>{
 const current={processes:[{id:'a',stt:1,jigs:[]},{id:'b',stt:2,jigs:[],jigNotApplicable:true},{id:'c',stt:3,jigs:[{name:'Press',spec:'12'}]},{id:'d',stt:4,jigs:[{name:'Test'}]}]};
 const result=eq.readiness(current);
 assert.deepEqual([result.applicable,result.specified,result.incomplete,result.empty,result.excluded,result.percent,result.missing],[3,1,1,1,1,33,2]);
 for(const [key,no] of [['empty',1],['excluded',2],['specified',3],['incomplete',4]])assert.deepEqual(Array.from(eq.stationsFor(current,'',key),x=>x.no),[no]);
 const station=current.processes[1];
 assert.equal(eq.readiness({processes:[station]}).percent,null);
 station.jigs.push({name:'New jig',spec:'10'});
 assert.equal(eq.status(station).key,'specified');
 assert.equal(eq.readiness(current).percent,50);
});

test('Jig opt-out is editable only on empty rows, and is clear in the field guide and print',()=>{
 const current={name:'TEST',processes:[{id:'a',name:'No setup',jigNotApplicable:true,jigs:[]},{id:'b',jig:'Legacy'}]};
 const [empty,full]=eq.stationsFor(current);
 assert.doesNotMatch(eq.stationMarkup(empty,{editable:false}),/data-eq-applicable/);
 assert.match(eq.stationMarkup(empty,{editable:true}),/data-eq-applicable/);
 assert.doesNotMatch(eq.stationMarkup(full,{editable:true}),/data-eq-applicable/);
 assert.match(eq.compactTableMarkup([empty]),/Không áp dụng/);
 assert.match(eq.printDocument(current,[empty]),/Không sử dụng Jig/);
});

test('layout distinguishes the saved revision from the version shown to viewers',()=>{
 const published={canEdit:true,status:'PUBLISHED',revision:2,publishedRevision:2};
 assert.equal(ux.publication(published),'published');
 assert.equal(ux.publication({...published,revision:3}),'pending');
 assert.equal(ux.publication({...published,status:'DRAFT'}),'pending');
 assert.equal(ux.publication({...published,public:true}),'');
 assert.equal(ux.publication({...published,publishedRevision:null}),'');
});

test('staffing check flags Vision roles only when the source lists corresponding QC staffing',()=>{
 const source={visionLaser:1,visionEnd:0};
 assert.equal(ux.reviewVision({name:'VISION LASER CHECK'},source),true);
 assert.equal(ux.reviewVision({name:'VISION END'},source),false);
 assert.equal(ux.reviewVision({name:'LASER WELDING'},source),false);
 assert.equal(ux.reviewVision({name:'VISION LASER CHECK'},{}),false);
});
