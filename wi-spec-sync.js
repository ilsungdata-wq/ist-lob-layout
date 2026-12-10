/* W.I → EQM pressure import. Client-side only; nothing is changed until confirmed. */
(function(){
'use strict';
const $id=id=>document.getElementById(id);
const norm=value=>String(value??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/Đ/g,'D').replace(/đ/g,'d').toUpperCase().replace(/\([^)]*\)/g,' ').replace(/\b(?:S|SIDE)\s+(?=METAL\s+SHEET)/g,'').replace(/\b\d+\s*P\b/g,'').replace(/[^A-Z0-9]+/g,' ').trim().replace(/\s+/g,' ');
const numbers=value=>{const m=String(value??'').match(/\(([^)]*)\)/);return m?(m[1].match(/\d+/g)||[]).sort((a,b)=>+a-+b).join(','):''};
const pressure=value=>{
 const lines=String(value??'').split(/\n|\r|(?=■)/).map(v=>v.trim());
 for(const line of lines){
  if(!/(?:입력\s*공압|공압|압착력|압력|PRESSURE|ÁP\s*LỰC|AP\s*LUC)/i.test(line))continue;
  const m=line.match(/(\d+(?:[.,]\d+)?)\s*(?:(±|\+\s*\/\s*-|\+\s*-|\+\s*−|\+)\s*(\d+(?:[.,]\d+)?))?\s*(kgf\s*(?:\/|／)\s*(?:㎠|cm\s*(?:\^?2|²))|MPa\b|bar\b)/i);
  if(!m)continue;
  const unit=/^kgf/i.test(m[4])?'kgf/㎠':/^mpa/i.test(m[4])?'MPa':'bar';
  const tolerance=m[2]?' '+(m[2].trim()==='+'?'+':'±')+' '+m[3].replace('.',','):'';
  return 'Áp lực: '+m[1].replace('.',',')+tolerance+' '+unit;
 }
 return '';
};
const scoreMatch=(raw,station)=>{
 const a=norm(raw),b=norm(station);if(!a||!b)return 0;
 const ax=numbers(raw),bx=numbers(station);
 if(ax&&bx&&ax!==bx)return 0;
 if(a===b)return 100;
 if(a.length>10&&b.length>10&&(a.includes(b)||b.includes(a)))return 90;
 const aa=a.split(' ').filter(v=>v.length>1),bb=b.split(' ').filter(v=>v.length>1);
 if(ax&&bx&&ax===bx&&aa.includes('METAL')&&aa.includes('SHEET')&&bb.includes('METAL')&&bb.includes('SHEET'))return 88;
 if(aa.length<3||bb.length<3)return 0;
 const shared=aa.filter(v=>bb.includes(v)).length;
 return shared/Math.max(aa.length,bb.length)>=.85?85:0;
};
const cell=v=>String(v??'').trim();
const isStageHeader=t=>/^(?:APPLY\s*JIG|JIG\s*NAME|공정명|적용\s*지그|PROCESS\s*NAME|TÊN\s*CÔNG\s*ĐOẠN)/i.test(t.trim());
const isNoteHeader=t=>/^(?:비고|REMARK|NOTE|GHI\s*CHÚ|SPECIFICATION|THÔNG\s*SỐ)/i.test(t.trim());
function extract(workbook,targetModel=''){
 const out=[],visible=(workbook.SheetNames||[]).filter(name=>!workbook.Workbook?.Sheets?.find(s=>s.name===name)?.Hidden);
 const key=norm(targetModel).replace(/\s+/g,''),named=key?visible.filter(name=>norm(name).replace(/\s+/g,'')===key):[];
 const sheets=named.length?named:visible;
 for(const name of sheets){
  const sheet=workbook.Sheets[name];if(!sheet)continue;
  const rows=XLSX.utils.sheet_to_json(sheet,{header:1,defval:'',raw:false});
  let titleRow=-1,stageColumn=-1,noteColumn=-1,jigColumn=-1,processColumn=-1;
  for(let i=0;i<Math.min(rows.length,35);i++){
   const values=rows[i]||[],a=values.findIndex(v=>isStageHeader(cell(v))),b=values.findIndex(v=>isNoteHeader(cell(v)));
   if(a>=0&&b>=0){titleRow=i;stageColumn=a;noteColumn=b;
    jigColumn=values.findIndex(v=>/^(?:APPLY\s*JIG|JIG\s*NAME|적용\s*지그)/i.test(cell(v)));
    processColumn=values.findIndex(v=>/^(?:TÊN\s*CÔNG\s*ĐOẠN)/i.test(cell(v)));
    break;
   }
  }
  if(titleRow<0)continue;
  let groupName='';
  for(let i=titleRow+1;i<rows.length;i++){
   const row=rows[i]||[],vi=processColumn>=0?cell(row[processColumn]):'';
   // Vietnamese station headings are merged across multiple Attach/Press Jig rows.
   if(vi)groupName=vi.replace(/^\s*\d+[.)]\s*/,'');
   const spec=pressure(row[noteColumn])||row.map(pressure).find(Boolean)||'';
   const jigName=jigColumn>=0?cell(row[jigColumn]):'';
   const originalProcess=stageColumn>=0?cell(row[stageColumn]):'';
   const stationName=groupName||jigName||originalProcess;
   if(!stationName||!jigName||/^(?:[-—]|수작업)$/i.test(jigName))continue;
   // The applied-Jig column is the inventory source, even when the WI row has no pressure specification.
   out.push({sheet:name,row:i+1,stationName,jigName,originalProcess,spec});
  }
 }
 return out;
}
function candidatesFor(item,stations){
 return stations.map(station=>{
  const jigs=getJigs(station)||[];
  const inconsistentPositions=numbers(item.stationName)&&numbers(station.name)&&numbers(item.stationName)!==numbers(station.name);
  const nameScore=inconsistentPositions?0:Math.max(scoreMatch(item.stationName,station.name),scoreMatch(item.originalProcess||'',station.name));
  const jigScore=inconsistentPositions?0:Math.max(0,...jigs.map(j=>scoreMatch(item.jigName||item.stationName,j.name||j.eqType||'')));
  const raw=norm(item.stationName).split(' ').filter(t=>t.length>2&&!['TAPE','GAN','PRESS','JIG','ATTACH'].includes(t));
  const lob=norm(station.name).split(' ');
  const tokenScore=inconsistentPositions?0:raw.length?Math.round(raw.filter(t=>lob.includes(t)).length/raw.length*90):0;
  const score=Math.max(nameScore,tokenScore,jigScore>=90?Math.max(85,jigScore):0);
  return{station,score,jigScore};
 }).filter(c=>c.score>=45).sort((a,b)=>b.score-a.score).slice(0,5);
}
function jigSuggestions(p){
 if(!p.station)return[];
 return(getJigs(p.station)||[]).map((jig,index)=>({jig,index,score:scoreMatch(p.jigName,jig.name||jig.eqType||'')})).sort((a,b)=>b.score-a.score);
}
function selectStation(p,station){
 p.station=station||null;p.jig=null;delete p.newJig;
 if(!station){p.status='unmatched';return}
 const suggestions=jigSuggestions(p),top=suggestions[0],second=suggestions[1];
 if((top&&top.score>=90&&(!second||top.score-second.score>=10))||(!p.jigName&&suggestions.length===1)){p.jig=top.jig;p.status='ready'}
 else if(!suggestions.length){p.newJig=p.jigName||p.stationName;p.status='ready'}
 else{p.status='select-jig'}
}
function proposals(rows,stations){
 const list=rows.map(item=>{
  const hits=candidatesFor(item,stations),p={...item,status:'unmatched',station:null,jig:null,candidates:hits};
  const top=hits[0],second=hits[1];
  // Only auto-assign a station when confidence is high and unambiguous.
  if(top&&top.score>=85&&(!second||top.score-second.score>=10))selectStation(p,top.station);
  else p.status=hits.length?'ambiguous':'unmatched';
  return p;
 });
 // Do not mark two different Jigs on the same LOB station as duplicates.
 // Conflicting records for the same exact Jig require manual review.
 const used=new Map();
 for(const p of list)if(p.status==='ready'&&p.station){
  const target=p.jig||p.station.id+'::'+String(p.newJig||'').trim().toUpperCase();
  if(used.has(target)){p.status='duplicate';used.get(target).status='duplicate'}
  else used.set(target,p);
 }
 return list;
}
function enc(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
let pending=null;
function mayApply(){
 return typeof canEditEquipment==='function'&&canEditEquipment();
}
function renderPreview(){
 const box=$id('wiSpecPreviewBody');if(!box||!pending)return;
 const {items,stations}=pending;
 const ready=items.filter(p=>p.status==='ready').length,unassigned=items.filter(p=>!p.station).length;
 $id('wiSpecPreviewSummary').textContent=pending.filename+' · '+stations.length+' công đoạn LOB · '+items.length+' Jig từ cột Áp dụng Jig của W.I · '+ready+' đã ghép · '+unassigned+' chưa gán.'+(mayApply()?' Rà soát rồi xác nhận lưu.':' Chế độ View chỉ đối chiếu, không ghi dữ liệu.');
 const stationDropdown=(chosen,attr,i)=>'<select '+attr+'="'+i+'" aria-label="Chọn công đoạn LOB"><option value="">-- Chọn công đoạn LOB --</option>'+stations.map((st,k)=>'<option value="'+k+'" '+(st===chosen?'selected':'')+'>'+enc((k+1)+'. '+st.name)+'</option>').join('')+'</select>';
 const sourceOptions=(station,index)=>{
  const used=new Set(items.filter(p=>p.station===station).map(p=>items.indexOf(p)));
  return '<select data-lob-add="'+index+'" aria-label="Chọn Jig từ WI"><option value="">＋ Chọn Jig từ WI để gán công đoạn</option>'+items.map((p,k)=>used.has(k)?'':'<option value="'+k+'">'+enc(p.jigName||p.stationName)+' · '+enc(p.spec||'')+'</option>').join('')+'</select>';
 };
 const targetPicker=(p,i)=>{
  const jigs=jigSuggestions(p),selectedNew=p.newJig!==undefined;
  const existing=jigs.map(({jig,index})=>'<option value="'+index+'" '+(p.jig===jig?'selected':'')+'>'+enc(jig.name||jig.eqType||'Jig '+(index+1))+'</option>').join('');
  return '<select data-jig-choice="'+i+'" aria-label="Chọn Jig nhận thông số"><option value="">-- Chọn Jig nhận --</option>'+existing+'<option value="new-lob" '+(selectedNew&&p.newJig===p.station.name?'selected':'')+'>＋ Tên theo công đoạn LOB</option><option value="new" '+(selectedNew&&p.newJig!==p.station.name?'selected':'')+'>＋ Tên Jig từ W.I / nhập mới</option></select>'+(selectedNew?'<input data-new-jig="'+i+'" aria-label="Tên Jig mới" value="'+enc(p.newJig||'')+'">':'');
 };
 const result=[];
 for(let k=0;k<stations.length;k++){
  const station=stations[k],linked=items.map((p,i)=>({p,i})).filter(x=>x.p.station===station);
  result.push('<tr class="wi-lob-station"><td>'+(k+1)+'</td><td><strong>'+enc(station.name)+'</strong><small class="wi-source-jig">'+linked.length+' Jig đang ghép · '+(getJigs(station)||[]).length+' Jig đã lưu</small></td><td colspan="3">'+sourceOptions(station,k)+'</td><td>LOB</td></tr>');
  for(const {p,i} of linked)result.push('<tr data-review-status="'+enc(p.status)+'"><td>'+enc(p.sheet)+' · '+p.row+'</td><td><input data-source-jig-name="'+i+'" aria-label="Sửa tên Jig trước khi gán" value="'+enc(p.jigName||p.stationName)+'"><small class="wi-source-jig">Từ WI: '+enc(p.originalProcess||p.stationName)+'</small></td><td>'+targetPicker(p,i)+'</td><td><input data-spec-edit="'+i+'" aria-label="Thông số Jig / máy" value="'+enc(p.spec||'')+'"></td><td><button type="button" data-unassign="'+i+'" class="wi-match-suggestion">Đổi công đoạn</button></td><td>'+enc(p.status==='ready'?'Sẵn sàng':p.status==='duplicate'?'Trùng Jig':p.status==='select-jig'?'Chọn Jig':'Cần rà soát')+'</td></tr>');
 }
 const missing=items.map((p,i)=>({p,i})).filter(x=>!x.p.station);
 if(missing.length){
  result.push('<tr class="wi-lob-station"><td>—</td><td><strong>Jig WI chưa ghép công đoạn LOB</strong></td><td colspan="4">Chọn công đoạn để chuyển Jig vào đúng vị trí LOB.</td></tr>');
  for(const {p,i} of missing)result.push('<tr data-review-status="unmatched"><td>'+enc(p.sheet)+' · '+p.row+'</td><td><input data-source-jig-name="'+i+'" aria-label="Sửa tên Jig trước khi gán" value="'+enc(p.jigName||p.stationName)+'"><small class="wi-source-jig">'+enc(p.stationName)+'</small></td><td>'+stationDropdown(null,'data-station-choice',i)+'</td><td>'+enc(p.spec)+'</td><td>'+(p.candidates||[]).map(({station,score})=>'<button type="button" class="wi-match-suggestion" data-station-hint="'+i+'" data-station-index="'+stations.indexOf(station)+'">'+enc(station.name)+' ('+score+'%)</button>').join('')+'</td><td>Chưa ghép</td></tr>');
 }
 box.innerHTML=result.join('');
 box.querySelectorAll('[data-lob-add]').forEach(el=>el.onchange=()=>{
  if(el.value==='')return;
  const p=items[Number(el.value)],station=stations[Number(el.dataset.lobAdd)];
  selectStation(p,station);renderPreview();
 });
 box.querySelectorAll('[data-station-choice]').forEach(el=>el.onchange=()=>{
  const p=items[Number(el.dataset.stationChoice)];
  selectStation(p,el.value===''?null:stations[Number(el.value)]);renderPreview();
 });
 box.querySelectorAll('[data-station-hint]').forEach(el=>el.onclick=()=>{
  selectStation(items[Number(el.dataset.stationHint)],stations[Number(el.dataset.stationIndex)]);renderPreview();
 });
 box.querySelectorAll('[data-unassign]').forEach(el=>el.onclick=()=>{
  selectStation(items[Number(el.dataset.unassign)],null);renderPreview();
 });
 box.querySelectorAll('[data-jig-choice]').forEach(el=>el.onchange=()=>{
  const p=items[Number(el.dataset.jigChoice)];
  if(el.value==='new'||el.value==='new-lob'){
   p.jig=null;p.newJig=el.value==='new-lob'?p.station.name:(p.jigName||p.stationName||'');
   p.status=p.newJig.trim()?'ready':'no-jig';
  }else{
   delete p.newJig;p.jig=el.value===''?null:getJigs(p.station)[Number(el.value)];
   p.status=p.jig?'ready':'select-jig';
  }
  renderPreview();
 });
 box.querySelectorAll('[data-new-jig]').forEach(el=>el.oninput=()=>{
  const p=items[Number(el.dataset.newJig)];p.newJig=el.value;
  p.status=el.value.trim()?'ready':'no-jig';updateApply();
 });
 box.querySelectorAll('[data-source-jig-name]').forEach(el=>el.oninput=()=>{
  const p=items[Number(el.dataset.sourceJigName)],previous=p.jigName;
  p.jigName=el.value;
  if(p.newJig!==undefined&&p.newJig===previous)p.newJig=el.value;
  updateApply();
 });
 box.querySelectorAll('[data-spec-edit]').forEach(el=>el.oninput=()=>{
  const p=items[Number(el.dataset.specEdit)];p.spec=el.value;updateApply();
 });
 updateApply();
}
function updateApply(){
 const button=$id('wiSpecApply');if(!button||!pending)return;
 const ready=pending.items.filter(p=>p.status==='ready'&&p.station&&(p.jig||p.newJig?.trim()));
 button.disabled=!(mayApply()&&ready.length);
 button.title=!mayApply()?'Chuyển sang Chỉnh sửa Thiết bị & Jig để lưu.':button.disabled?'Chọn Jig nhận và thông số máy trước khi lưu.':'';
}
async function chooseExcel(file){
 if(!file)return;
 try{
  await globalThis.ISTAssets?.excel();
  const current=model(),key=(current._remote?.versionId||current.name+'::'+current.version);
  const workbook=XLSX.read(await file.arrayBuffer(),{type:'array'});
  const extracted=extract(workbook,current.name);
  if(!extracted.length){alert('Chưa tìm thấy tên Jig ở cột Áp dụng Jig (적용 지그). Kiểm tra sheet và tiêu đề cột.');return}
  const items=proposals(extracted,current.processes||[]);
  pending={key,filename:file.name,file,items,stations:current.processes||[]};
  renderPreview();$id('wiSpecPreviewDialog').showModal();
 }catch(error){alert('Không đọc được Excel W.I: '+error.message)}
}
async function apply(){
 if(!pending)return;
 const current=model(),key=current._remote?.versionId||current.name+'::'+current.version;
 if(key!==pending.key){alert('Model/Version đã thay đổi. Hãy tải lại W.I.');return}
 if(!mayApply()){alert('Chọn Chỉnh sửa → Thiết bị & Jig trước khi cập nhật.');return}
 const ready=pending.items.filter(p=>p.status==='ready'&&p.station&&(p.jig||p.newJig?.trim()));
 if(!ready.length)return;
 const targets=new Map();
 for(const p of ready){
  if(!current.processes.includes(p.station)||(p.jig&&!getJigs(p.station).includes(p.jig))){alert('Danh sách công đoạn hoặc Jig đã thay đổi. Hãy tải lại Process Map.');return}
  const key=p.jig||p.station.id+'::'+p.newJig.trim().toUpperCase();
  if(targets.has(key)){alert('Có nhiều dòng W.I cùng chọn một Jig. Hãy rà soát lại lựa chọn trước khi lưu.');return}
  targets.set(key,p);
 }
 const count=ready.filter(p=>p.newJig?.trim()||(p.spec?.trim()&&p.jig?.spec!==p.spec)).length;
 if(!count){if(pending.file)await saveProcessMapOriginal(current,pending.file);$id('wiSpecPreviewDialog').close();return}
 if(!confirm(`Thêm hoặc cập nhật ${count} Jig trên ${current.name} · ${current.version}? Thông số cũ của những Jig này sẽ được thay thế.`))return;
 if(pending.file)await saveProcessMapOriginal(current,pending.file);
 if(!mayApply())return;
 snapshot();
 for(const p of ready){
  if(p.jig){if(p.spec?.trim())p.jig.spec=p.spec;}
  else getJigs(p.station).push({name:p.newJig.trim(),spec:p.spec||'',setup:0});
 }
 renderAll();scheduleSave();
 $id('wiSpecPreviewDialog').close();pending=null;
 alert('Đã thêm/cập nhật '+count+' Jig. Hãy kiểm tra cột Thông số setup và nhấn Lưu thiết bị để xác nhận.');
}

async function processMapApi(){
 return import('./services/supabase/client.js?v=20261016-cache-v2');
}
function processMapPrefix(current){
 const remote=current?._remote;
 if(!remote?.modelId||!remote?.versionId)throw Error('Model/Version chưa được lưu trên Supabase.');
 return remote.modelId+'/process-map/'+remote.versionId+'/';
}
async function saveProcessMapOriginal(current,file){
 const prefix=processMapPrefix(current);
 if(!persistenceBridge?.uploadAsset)throw Error('Chưa kết nối kho file Supabase.');
 const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))].map(v=>v.toString(16).padStart(2,'0')).join('');
 const ext=/\.xlsm$/i.test(file.name)?'.xlsm':/\.xlsx$/i.test(file.name)?'.xlsx':null;
 if(!ext)throw Error('Lưu file gốc hiện hỗ trợ .xlsx hoặc .xlsm. Hãy lưu lại file Excel theo một trong hai định dạng này.');
 const api=await processMapApi();
 const found=await api.supabaseRequest('/rest/v1/assets?select=storage_path&model_id=eq.'+current._remote.modelId+'&storage_path=like.'+encodeURIComponent(prefix+'*')+'&order=created_at.desc&limit=1');
 if(found.data?.[0]?.storage_path.endsWith(digest+ext))return;
 const path=prefix+Date.now()+'-'+digest+ext;
 const mime=ext==='.xlsm'?'application/vnd.ms-excel.sheet.macroEnabled.12':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
 const original=new File([file],file.name,{type:mime});
 await persistenceBridge.uploadAsset(current._remote.modelId,original,{path:path.slice(current._remote.modelId.length+1)});
}
async function downloadProcessMapOriginal(){
 const current=model(),prefix=processMapPrefix(current),api=await processMapApi();
 const rows=await api.supabaseRequest('/rest/v1/assets?select=storage_path,file_name&model_id=eq.'+current._remote.modelId+'&storage_path=like.'+encodeURIComponent(prefix+'*')+'&order=created_at.desc&limit=1');
 const file=rows.data?.[0];if(!file)throw Error('Version này chưa lưu Process Map gốc. Hãy import và xác nhận cập nhật một lần.');
 const signed=await persistenceBridge.getAssetUrl(file.storage_path),url=signed.signedURL||signed.signedUrl;
 const response=await fetch(url);if(!response.ok)throw Error('Không tải được file gốc ('+response.status+').');
 const blob=await response.blob(),objectUrl=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=objectUrl;a.download=file.file_name;a.click();setTimeout(()=>URL.revokeObjectURL(objectUrl),30000);
}

async function downloadEquipmentTemplate(){
 try{await globalThis.ISTAssets?.excel()}catch(error){alert(error.message);return}
 if(!window.XLSX){alert('Chưa tải được bộ đọc Excel.');return}
 const data=[['Tên công đoạn','Loại thiết bị','Tên thiết bị','Thông số setup','Version','Setup (phút)','Ghi chú'],['METAL SHEET (15,16,17,18)','ATTACH','SIDE METAL SHEET ATTACH','Áp lực: 5,5 ± 0,5 kgf/㎠','','','']];
 const book=XLSX.utils.book_new(),sheet=XLSX.utils.aoa_to_sheet(data);
 sheet['!cols']=[{wch:40},{wch:18},{wch:38},{wch:35},{wch:18},{wch:18},{wch:26}];
 XLSX.utils.book_append_sheet(book,sheet,'Thiết bị & Jig');
 XLSX.writeFile(book,'Mau_Excel_Thiet_bi_Jig.xlsx');
}
function init(){
 const btn=$id('wiSpecImportBtn'),file=$id('wiSpecFile'),dlg=$id('wiSpecPreviewDialog');
 if(!btn||!file||!dlg)return;
 btn.onclick=()=>file.click();
 file.onchange=()=>{const f=file.files?.[0];file.value='';chooseExcel(f)};
 const template=$id('jigXlsxTemplateBtn'),processUpload=$id('jigXlsxImportBtn'),processFile=$id('jigXlsxFile');
 if(template)template.onclick=downloadEquipmentTemplate;
 const originalButton=$id('processMapOriginalDownloadBtn');
 if(originalButton)originalButton.onclick=async()=>{originalButton.disabled=true;try{await downloadProcessMapOriginal()}catch(error){alert(error.message)}finally{originalButton.disabled=false}};
 if(processUpload&&processFile){
  processUpload.onclick=()=>processFile.click();
  processFile.onchange=()=>{const f=processFile.files?.[0];processFile.value='';chooseExcel(f)};
 }
 $id('wiSpecCancel').onclick=()=>dlg.close();
 $id('wiSpecApply').onclick=()=>apply().catch(error=>alert('Chưa cập nhật Process Map: '+error.message));
 const sync=()=>{
  const allowed=typeof canEditEquipment==='function'&&canEditEquipment();
  btn.hidden=false;
  if(processUpload)processUpload.hidden=false;
  if(dlg.open&&pending)updateApply();
 };
 sync();new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:['class']});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
globalThis.ISTWiSpecSync={extract,pressure,scoreMatch,proposals,processMapPrefix,candidatesFor,jigSuggestions};
})();
