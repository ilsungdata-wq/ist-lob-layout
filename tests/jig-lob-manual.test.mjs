
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const studio=fs.readFileSync(new URL('../studio.js',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
test('Equipment/Jig page lists every LOB process including processes without Jig',()=>{
 assert.match(studio,/stations\.map\(\(station,index\)=>\{/);
 assert.match(studio,/class="jig-lob-station-row"/);
 assert.match(studio,/getJigs\(station\)/);
 assert.match(studio,/Chưa khai báo Jig/);
});
test('manual Jig input is anchored to the LOB station and edit permission',()=>{
 assert.match(studio,/class="btn jig-add-at-station"/);
 assert.match(studio,/if\(!canEditEquipment\(\)\)return/);
 assert.match(studio,/station\.jigs\.push\(\{id,name:'',type:'attach'/);
 assert.match(studio,/inventory-jig-name/);
 assert.match(studio,/inventory-jig-spec/);
 assert.match(studio,/scheduleSave\(\)/);
 assert.match(html,/Tất cả công đoạn theo thứ tự LOB/);
});

test('Add Jig is placed in its own row after the LOB station details',()=>{
 assert.match(studio,/class="jig-lob-add-row"/);
 assert.match(studio,/return heading\+details\+addRow/);
 assert.match(studio,/Thêm Jig vào công đoạn/);
});
test('Jig setup has quick dropdown and editable reusable text templates',()=>{
 assert.match(studio,/JIG_SPEC_PRESET_KEY/);
 assert.match(studio,/function jigSpecPresets\(\)/);
 assert.match(studio,/function saveJigSpecPreset\(spec\)/);
 assert.match(studio,/class="inventory-jig-spec-select"/);
 assert.match(studio,/class="inventory-jig-spec"/);
 assert.match(studio,/jig-spec-save-preset/);
 assert.match(studio,/jig\.spec=picked/);
 assert.match(studio,/jig\.spec=value/);
});

test('each editable Jig has its own confirmed delete action without removing the LOB process',()=>{
 assert.match(studio,/class="jig-delete-row"/);
 assert.match(studio,/row\.querySelector\('\.jig-delete-row'\)/);
 assert.match(studio,/if\(!canEditEquipment\(\)\)return/);
 assert.match(studio,/window\.confirm\(/);
 assert.match(studio,/list\.splice\(position,1\)/);
 assert.match(studio,/station\.jigs=list/);
 assert.match(studio,/renderAll\(\);scheduleSave\(\)/);
});

test('LOB station heading displays name once, not repeated in Jig detail rows',()=>{
 const start=studio.indexOf('const details=items.map(jig=>');
 const end=studio.indexOf('const addRow=editable?',start);
 assert.ok(start>=0&&end>start);
 const details=studio.slice(start,end);
 assert.doesNotMatch(details,/esc\(station\.name\)/);
 assert.match(details,/class="jig-lob-detail-indent"/);
 assert.match(studio,/class="jig-lob-station-row"/);
});
