import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const ctx={window:{XLSX:{original:true}},console,setTimeout,clearTimeout};vm.createContext(ctx);vm.runInContext(fs.readFileSync(new URL('../vendor/xlsx-style-1.2.0.js',import.meta.url),'utf8'),ctx);const xlsx=ctx.ISTStyledXlsx;
const source=fs.readFileSync(new URL('../services/st-excel-report.js',import.meta.url),'utf8');const {styleStWorkbook}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
test('styled export preserves numbers, dates, codes, filter and cumulative meaning in real XLSX bytes',()=>{
 const wb=xlsx.utils.book_new();xlsx.utils.book_append_sheet(wb,xlsx.utils.aoa_to_sheet([['Parent Code','Giá'],['GH96-24189B',9746]]),'Chi tiet Parent Code');
 xlsx.utils.book_append_sheet(wb,xlsx.utils.aoa_to_sheet([['Model','Từ ngày','Đến ngày','Plan giai đoạn (EA)','Plan lũy kế từ mass (EA)','Thành tiền mass (đ)','GAP giai đoạn (đ)'],['S958 Block 3','2026-11-28','2026-12-03',28500,28500,277761000,0],['S958 Block 3','2026-12-04','2026-12-05',1000,29500,9746000,-182000]]),'Hanh trinh mass');
 styleStWorkbook(wb,xlsx,{date:'2026-12-03',models:['S958 Block 3']});assert.equal(wb.SheetNames[0],'Hanh trinh mass');const ws=wb.Sheets['Hanh trinh mass'];assert.equal(ws.D7.v,28500);assert.equal(xlsx.SSF.format(ws.B7.z,ws.B7.v),'28/11/2026');assert.equal(ws.D9.f,'SUM(D7:D8)');assert.equal(ws.E9.v,'');assert.equal(ws['!autofilter'].ref,'A6:G8');assert.equal(ws['!merges'].length,3);
 const bytes=xlsx.write(wb,{type:'array',bookType:'xlsx',cellStyles:true,compression:true});const reread=xlsx.read(bytes,{type:'array',cellStyles:true});assert.equal(reread.Sheets['Hanh trinh mass'].F7.v,277761000);assert.equal(reread.Sheets['Chi tiet Parent Code'].A7.v,'GH96-24189B');
 const zip=xlsx.CFB.read(new Uint8Array(bytes),{type:'array'});const styles=zip.FileIndex[zip.FullPaths.findIndex(p=>p.endsWith('/xl/styles.xml'))];assert.ok(styles);const xml=Buffer.from(styles.content).toString();assert.match(xml,/173E6B/);assert.match(xml,/C24050/);assert.equal(ctx.window.XLSX.original,true);
});
