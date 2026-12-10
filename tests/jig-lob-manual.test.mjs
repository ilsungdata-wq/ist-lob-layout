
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
