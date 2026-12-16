import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync('app.js','utf8').split('function applyExcelOrder(target)')[1].split('\nfunction ')[0];
const apply=vm.runInNewContext('(function applyExcelOrder(target)'+source+')');
test('source order survives old catalog, missing number and repeated rendering',()=>{
 const rows=[42,41,42,40,28,4].map((excelNo,i)=>({excelNo,excelBlock:0,excelColumn:21+i}));
 const m={processes:rows.slice()};
 apply(m);apply(m);
 assert.deepEqual(m.processes.map(s=>s.excelColumn),[26,25,24,23,22,21]);
 m.manualProcessOrder=true;
 m.processes.reverse();apply(m);
 assert.equal(m.processes[0],rows[0]);
});
