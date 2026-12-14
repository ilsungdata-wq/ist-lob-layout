import test from'node:test';import assert from'node:assert/strict';import fs from'node:fs';import vm from'node:vm';
import{createRequire}from'node:module';const require=createRequire(import.meta.url),XLSX=require('../dist/xlsx.full.min.js');
const source=fs.readFileSync(new URL('../services/excel-import-utils.js',import.meta.url),'utf8'),context={};vm.createContext(context);vm.runInContext(source,context);const x=context.ISTExcelImport;
test('detects and preserves complete generic Layout model names',()=>{assert.equal(x.normalizeModelName('Layout S948'),'S948');assert.equal(x.normalizeModelName('Layout S948 Block 3'),'S948 Block 3');assert.equal(x.normalizeModelName('Layout S947 Block-3'),'S947 Block 3');assert.equal(x.normalizeModelName('Layout F731 Main'),'F731 Main');assert.equal(x.normalizeModelName('Layout F731 Sub'),'F731 Sub');assert.equal(x.isLayoutCandidate('Layout X999'),true);assert.equal(x.isLayoutCandidate('Notes'),false)});
test('stable process ids do not depend on import time',()=>{assert.equal(x.stableProcessId('S948',5,'Tape Press'),x.stableProcessId('S948',5,'Tape Press'));assert.match(x.stableProcessId('S948',5,'Tape Press'),/^process-s948-5-tape-press$/)});
test('versions sort newest first and latest remains separate from published',()=>{const rows=x.sortVersionsNewest([{version:'Ver 2',published:true},{version:'Ver 3',published:false},{version:'Ver 1',published:false}]);assert.equal(rows[0].version,'Ver 3');assert.equal(rows.find(row=>row.published).version,'Ver 2');assert.equal(x.nextVersionNumber(rows),'Ver 4')});
test('preview reports imported content and fidelity warnings',()=>{const p=x.previewSummary({data:{processes:[{mp:1,isActive:true,multiSkills:[40]},{mp:0,isActive:true}],layoutObjects:[]},media:{images:2,shapes:1},warnings:['DrawingML']});assert.deepEqual(JSON.parse(JSON.stringify(p)),{processCount:2,mp:1,layoutObjects:2,images:2,shapes:1,multiSkill:1,warnings:['DrawingML']})});
test('worksheet parser maps process name, T/T and MP without hard-coded models',()=>{const ws=XLSX.utils.aoa_to_sheet([[1,2,3],['IQC','PRESS','OQC'],[12.5,15.2,13.1],[1,2,1]]),parsed=x.parseLayoutWorksheet(XLSX,ws,'Layout F731 Main');assert.equal(parsed.modelName,'F731 Main');assert.deepEqual(JSON.parse(JSON.stringify(parsed.items.map(i=>[i.no,i.name,i.time,i.mp]))),[[1,'IQC',12.5,1],[2,'PRESS',15.2,2],[3,'OQC',13.1,1]])});
test('worksheet parser imports process and MP when T/T is blank',()=>{const ws=XLSX.utils.aoa_to_sheet([[1,2,3],['IQC','PRESS','OQC'],[1,2,1],['','',''],['','','T/T']]),parsed=x.parseLayoutWorksheet(XLSX,ws,'Layout S956');assert.deepEqual(JSON.parse(JSON.stringify(parsed.items.map(i=>[i.no,i.name,i.time,i.mp]))),[[1,'IQC',null,1],[2,'PRESS',null,2],[3,'OQC',null,1]])});
test('an existing model sheet remains an import candidate even when it only contains Excel drawing content',()=>{assert.equal(x.isLayoutCandidate('Layout S956',['S956']),true);assert.equal(x.normalizeModelName('Layout S956'),'S956')});

test('imports WLT, DINO, ATTACH and QC as real stations including zero MP and blank T/T',()=>{
 const ws=XLSX.utils.aoa_to_sheet([[1,2,3,4,5,''],['IQC','WLT','DINO','ATTACH','QC','MP'],[1,0,0,1,2,'MP'],[12,15,14,null,13,'T/T']]);
 const p=x.parseLayoutWorksheet(XLSX,ws,'Layout S958 Block 3');
 assert.deepEqual(JSON.parse(JSON.stringify(p.items.map(i=>i.name))),['IQC','WLT','DINO','ATTACH','QC']);
 assert.equal(p.items.find(i=>i.name==='WLT').mp,0);
 assert.equal(p.items.find(i=>i.name==='ATTACH').time,null);
});
test('keeps a short last process block with explicit MP/T/T labels',()=>{
 const ws=XLSX.utils.aoa_to_sheet([[1,2,3,''],['IQC','PRESS','OQC',''],[1,1,2,'MP'],[12,13,14,'T/T'],[],[4,''],['WLT',''],[0,'MP'],[15.2,'T/T']]);
 const p=x.parseLayoutWorksheet(XLSX,ws,'Layout S958 Block 3');
 assert.equal(p.items.length,4);assert.equal(p.items.at(-1).name,'WLT');assert.equal(p.items.at(-1).time,15.2);assert.equal(p.items.at(-1).mp,0);
});
test('retains a station with no process number within a recognized block',()=>{
 const ws=XLSX.utils.aoa_to_sheet([[1,2,3,null,''],['IQC','PRESS','OQC','WLT',''],[1,1,2,0,'MP'],[12,13,14,15,'T/T']]);
 const p=x.parseLayoutWorksheet(XLSX,ws,'Layout S958');assert.equal(p.items.length,4);assert.ok(p.items.some(i=>i.name==='WLT'));
});

test('preserves numbered WLT with both T/T and MP absent without inventing values',()=>{
 const ws=XLSX.utils.aoa_to_sheet([[1,2,3,4,''],['IQC','PRESS','OQC','WLT',''],[1,1,2,null,'MP'],[12,13,14,null,'T/T']]);
 const p=x.parseLayoutWorksheet(XLSX,ws,'Layout S958');const w=p.items.find(i=>i.name==='WLT');
 assert.ok(w);assert.equal(w.time,null);assert.equal(w.mp,null);assert.equal(p.items.length,4);
});

test('reads two-level source workforce with Vision Laser and excludes DKN from headcount',()=>{
 const ws=XLSX.utils.aoa_to_sheet([['Model','Type','Line','Leader','ĐKN','Support','MP','QC','','','','Total'],['','','','','','','','IQC','Vision Laser','OQC','PQC',''],['S958','Normal',6,1,9,1,31,1,1,2,1,38]]);
 const w=x.parseWorkforce(XLSX,ws,'S958');
 assert.equal(w.mp,31);assert.equal(w.qc,4);assert.equal(w.leader,1);assert.equal(w.support,1);assert.equal(w.pqc,1);assert.equal(w.dkn,9);assert.equal(w.total,38);assert.equal(w.sourceTotal,38);
 assert.equal(x.parseWorkforce(XLSX,ws,'S741'),null);
});
test('absent source workforce stays unavailable instead of reporting zero',()=>{
 const ws=XLSX.utils.aoa_to_sheet([[1,2,3],['IQC','PRESS','OQC'],[12,13,14],[1,1,2]]);
 assert.equal(x.parseWorkforce(XLSX,ws,'S958'),null);
});

test('skill markers between process blocks cannot become names with process numbers as T/T',()=>{
 const ws=XLSX.utils.aoa_to_sheet([
  [1,2,3,4,''],
  ['IQC','CLEANING','LASER WELDING','OQC',''],
  [13,14.82,11.74,13,'T/T Avg.'],
  [1,1,1,2,'MP'],
  ['*','*','','*',''],
  [17,18,19,31,''],
  ['MAIN VOL KEY FPCB ASSY','WLT TEST','DECO 5G','SIDE KEY ATTACH',''],
  [13.32,12.24,null,11.98,''],
  [1,0,0,1,'']
 ]);
 const parsed=x.parseLayoutWorksheet(XLSX,ws,'Layout F731 Main');
 assert.deepEqual(JSON.parse(JSON.stringify(parsed.items.map(i=>[i.no,i.name,i.time,i.mp]))),[
  [1,'IQC',13,1],[2,'CLEANING',14.82,1],[3,'LASER WELDING',11.74,1],[4,'OQC',13,2],
  [17,'MAIN VOL KEY FPCB ASSY',13.32,1],[18,'WLT TEST',12.24,0],[19,'DECO 5G',null,0],[31,'SIDE KEY ATTACH',11.98,1]
 ]);
 assert.equal(parsed.items.filter(i=>i.name==='*').length,0);
 assert.equal(new Set(parsed.items.map(i=>i.block)).size,2);
});

test('symbol-only annotations are excluded while full Vietnamese and marked process names are retained',()=>{
 const ws=XLSX.utils.aoa_to_sheet([
  [1,2,3,4,5,6,7,8,''],
  ['IQC','ÉP BĂNG DÍNH + KIỂM TRA (W89)','★ LASER WELDING','*','★','✓','—','1.2',''],
  [12,15.08,11.74,17,31,22,20,19,'T/T'],
  [1,1,0,0,0,0,0,0,'MP']
 ]);
 const parsed=x.parseLayoutWorksheet(XLSX,ws,'Layout Test');
 assert.deepEqual(JSON.parse(JSON.stringify(parsed.items.map(i=>i.name))),['IQC','ÉP BĂNG DÍNH + KIỂM TRA (W89)','★ LASER WELDING']);
});
