/* Equipment setup sheets share the same LOB / revision data as the inventory. */
(function(root){
 'use strict';
 const text=value=>String(value??'');
 const escape=value=>text(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const readJigs=station=>Array.isArray(station.jigs)?station.jigs:(station.jig||Number(station.setup)?[{name:station.jig||'',setup:Number(station.setup)||0}]:[]);
 const typeTone=value=>{
  const kind=text(value).toUpperCase();
  if(/PRESS|V0|V3/.test(kind))return'press';
  if(/ATTACH/.test(kind))return'attach';
  if(/LASER|VISION/.test(kind))return'laser';
  if(/TEST|DMC|WLT|VSWR|TOOL|DINO|C[-_]?CLIP/.test(kind))return'test';
  if(/AUTO/.test(kind))return'auto';
  return'default';
 };
 const language=(vi,en)=>root.ISTI18n?.language==='en'?en:vi;
 function status(station){
  const jigs=readJigs(station);
  if(!jigs.length&&station.jigNotApplicable===true)return{key:'excluded',label:language('Không áp dụng','Not applicable')};
  if(!jigs.length)return{key:'empty',label:language('Chưa khai báo Jig / thiết bị','No equipment declared')};
  if(jigs.some(jig=>!text(jig.name).trim()))return{key:'missing',label:language('Thiếu tên Jig / thiết bị','Missing equipment name')};
  if(jigs.some(jig=>!text(jig.spec).trim()))return{key:'missing',label:language('Cần bổ sung thông số','Missing specifications')};
  return{key:'specified',label:language('Đã nhập tên & thông số','Name and specifications entered')};
 }
 function shortStatusLabel(state){
  if(state.key==='excluded')return state.label;
  if(state.key==='specified')return language('Đủ thông số','Complete');
  if(state.key==='empty')return language('Chưa khai báo','Undeclared');
  return language('Thiếu thông số','Incomplete');
 }
 function stationsFor(current,query='',filter='all'){
  const q=text(query).trim().toLocaleLowerCase('vi');
  return(current.processes||[]).map((station,index)=>({station,index,no:station.stt??index+1,state:status(station)})).filter(row=>{
   const searchable=[row.no,row.station.name,...readJigs(row.station).flatMap(jig=>[jig.name,jig.eqType,jig.type,jig.spec,jig.setupNote])].join(' ').toLocaleLowerCase('vi');
   return(!q||searchable.includes(q))&&(filter==='all'||filter==='jigs'&&readJigs(row.station).length>0||filter==='missing'&&['empty','missing'].includes(row.state.key)||filter==='incomplete'&&row.state.key==='missing'||filter===row.state.key);
  });
 }
 function summary(current){
  const rows=stationsFor(current);
  return{total:rows.length,jigs:rows.reduce((sum,row)=>sum+readJigs(row.station).length,0),specified:rows.filter(row=>row.state.key==='specified').length,missing:rows.filter(row=>['empty','missing'].includes(row.state.key)).length};
 }
 function readiness(current){
  const counts=summary(current),rows=stationsFor(current);
  const count=key=>rows.filter(row=>row.state.key===key).length;
  const excluded=count('excluded'),applicable=counts.total-excluded;
  return {...counts,excluded,applicable,empty:count('empty'),incomplete:count('missing'),
   percent:applicable?Math.round(100*counts.specified/applicable):null};
 }
 function photoSource(value){
  const source=text(value);
  return /^https:\/\//i.test(source)||/^data:image\/(?:jpeg|png|webp);base64,/i.test(source)?source:'';
 }
 function jigMarkup(jig,{editable=false,index=0,photo=''}={}){
  const source=photoSource(photo),name=text(jig.name).trim(),spec=text(jig.spec).trim(),setup=Number(jig.setup??jig.setupTimeMin),type=jig.eqType||jig.type||'JIG';
  return '<div class="eq-item" data-eq-index="'+index+'"><div class="eq-identity"><div class="eq-identity-top"><span class="eq-type eq-tone-'+typeTone(type)+'">'+escape(type)+'</span>'+(Number.isFinite(setup)&&setup>0?'<span class="eq-setup-badge">Setup '+escape(setup)+' phút</span>':'')+'</div><h3>'+escape(name||'Chưa đặt tên Jig / thiết bị')+'</h3><p>Version: <strong>'+escape(jig.version||'Chưa khai báo')+'</strong></p>'+(editable?'<button class="eq-link" type="button" data-eq-edit="'+index+'">Chỉnh sửa thông tin</button>':'')+'</div><div class="eq-spec '+(!spec?'eq-missing':'')+'"><span>THÔNG SỐ SETUP</span><div>'+escape(spec||'Chưa khai báo thông số — cần đối chiếu W.I')+'</div>'+(jig.setupNote?'<p class="eq-note"><b>Lưu ý:</b> '+escape(jig.setupNote)+'</p>':'')+'</div><div class="eq-photo">'+(source?'<button type="button" class="eq-photo-open" aria-label="Xem ảnh '+escape(name||'Jig')+'"><img src="'+escape(source)+'" alt="Ảnh nhận biết '+escape(name||'Jig')+'" loading="lazy"><span class="eq-photo-hint">Phóng to ảnh</span></button>':'<span class="eq-photo-empty">'+escape(jig.photoAsset?.path?'Ảnh chưa tải được':'Chưa có ảnh nhận biết')+'</span>')+'</div></div>';
 }
 const jigKind=type=>/^(V0|V3|PRESS)$/.test(type)?'press':type==='ATTACH'?'attach':'tool';
 const jigNames=current=>[...new Set(current.processes.flatMap(st=>readJigs(st).map(jig=>jig.name)).filter(Boolean))]
  .map(name=>'<option value="'+escape(name)+'"></option>').join('');
 function nameRow(jig,index,types){
  const no=String(index+1).padStart(2,'0'),type=jig?.eqType||jig?.type||'JIG';
  const label=language('Tên Jig ','Jig name ')+no;
  const kind=jig?'<span class="eq-type eq-tone-'+typeTone(type)+'">'+escape(type)+'</span>':
   '<select aria-label="'+language('Loại Jig ','Jig type ')+no+'">'+types.map(value=>'<option value="'+escape(value)+'"'+(value==='ATTACH'?' selected':'')+'>'+escape(value)+'</option>').join('')+'</select>';
  return '<div class="eq-name-row"><span class="eq-name-no">'+no+'</span>'+
   '<input type="text" data-eq-name list="eqQuickNames" aria-label="'+label+'" placeholder="'+language('Nhập tên Jig hoặc chọn tên đã dùng','Enter or choose a jig name')+'" autocomplete="off" value="'+escape(jig?.name)+'">'+kind+
   (!jig&&index>0?'<button type="button" data-eq-remove aria-label="'+language('Bỏ dòng Jig ','Remove new jig ')+no+'">×</button>':'')+'</div>';
 }
 function quickFields(items,options){
  const types=options.types||['ATTACH'];
  const fields=items.length?items.map((jig,i)=>nameRow(jig,i,types)).join(''):nameRow(null,0,types);
  return '<div class="eq-quick-form">'+
   '<div class="eq-name-head"><span>#</span><span>'+language('Tên Jig / Thiết bị','Jig / equipment name')+'</span><span>'+language('Loại','Type')+'</span></div>'+
   '<div class="eq-name-list">'+fields+'</div><datalist id="eqQuickNames">'+(options.suggestions||'')+'</datalist>'+
   '<div class="eq-quick-actions"><button type="button" class="btn" data-eq-add>＋ '+language('Thêm Jig','Add jig')+'</button>'+
   '<button type="button" class="eq-link" data-eq-full-add>'+language('Thêm kèm thông số và ảnh','Add with specs and photo')+'</button></div></div>';
 }
 function stationMarkup(row,options={}){
  const {station,no,state}=row,items=readJigs(station);
  const title=options.rename?
   '<label class="eq-lob-label" id="eqDetailStation" for="eqStationName">'+language('Tên công đoạn LOB','LOB station name')+'</label>'+
   '<input id="eqStationName" type="text" autocomplete="off" value="'+escape(station.name)+'" placeholder="'+language('Nhập tên công đoạn','Enter station name')+'">':
   '<h2 id="eqDetailStation">'+escape(station.name||'Chưa có tên công đoạn')+'</h2>';
  const count='<p>'+items.length+' '+language('Jig / thiết bị','jigs / equipment')+(station.isActive===false?language(' · Công đoạn đã tắt',' · Inactive station'):'')+'</p>';
  const badge='<span class="eq-status eq-status-'+state.key+'">'+escape(state.label)+'</span>';
  const heading=options.rename?'<div>'+title+'<div class="eq-lob-meta">'+count+badge+'</div></div>':'<div>'+title+count+'</div>'+badge;
  const header='<header class="eq-station-head'+(options.rename?' eq-with-name':'')+'"><span class="eq-number">'+escape(String(no).padStart(2,'0'))+'</span>'+heading+'</header>';
  const form=options.editable||options.rename?'<form id="eqQuickForm">'+header+(options.editable?quickFields(items,options):'')+
   (options.pending?'<p class="eq-save-note">'+language('Lưu sẽ ghi cả các thay đổi đang chờ của phiên bản này.','Saving includes other pending edits to this version.')+'</p>':'')+
   '<p role="status" id="eqQuickMessage"></p></form>':header;
  const start='<article class="eq-station" data-eq-station="'+escape(station.id)+'">'+form;
  const details=items.map((jig,index)=>jigMarkup(jig,{...options,index,photo:options.photos?.get(jig.photoAsset?.path)||jig.photoData||''})).join('');
  if(options.editable){
   const advanced=items.length?'<details class="eq-setup-details"><summary>'+language('Thông số setup, ảnh và chỉnh sửa chi tiết','Setup specifications, photos and details')+'</summary>'+details+'</details>':
    '<footer class="eq-station-actions"><button type="button" class="eq-link" data-eq-applicable>'+(state.key==='excluded'?language('Đặt lại thành chưa khai báo','Reset to undeclared'):language('Xác nhận không áp dụng','Mark as not applicable'))+'</button></footer>';
   return start+advanced+'</article>';
  }
  const empty='<div class="eq-empty-station">'+(state.key==='excluded'?language('Công đoạn này không sử dụng Jig / thiết bị.','This station uses no equipment.'):language('Chưa khai báo Jig / thiết bị cho công đoạn này.','No equipment declared for this station.'))+'</div>';
  return start+(details||empty)+'</article>';
 }
 function compactTableMarkup(rows,editable=false,rename=false){
  const noInventory=!rows.some(row=>readJigs(row.station).length);
  return '<table class="eq-compact-table'+(noInventory?' eq-no-inventory':'')+'"><colgroup><col class="eq-col-no"><col class="eq-col-process"><col class="eq-col-jig"><col class="eq-col-spec"><col class="eq-col-state"><col class="eq-col-status"></colgroup><thead><tr><th>No.</th><th>Công đoạn LOB</th><th>Jig / Thiết bị</th><th>Thông số setup</th><th>Trạng thái</th><th><span class="eq-sr-only">Xem chi tiết</span></th></tr></thead><tbody>'+rows.map(row=>{
   const jigs=readJigs(row.station),names=jigs.map(jig=>[jig.eqType||jig.type,jig.name||'Chưa đặt tên'].filter(Boolean).join(' · ')).join(' / '),specs=jigs.map(jig=>jig.spec||'Chưa có thông số').join(' / '),primary=jigs[0],hasSpec=jigs.some(jig=>text(jig.spec).trim()),type=primary?.eqType||primary?.type||'JIG';
   const nameCell=primary?'<div class="eq-jig-cell" title="'+escape(names)+'"><span class="eq-kind-chip eq-tone-'+typeTone(type)+'">'+escape(type)+'</span><span class="eq-jig-primary">'+escape(primary.name||'Chưa đặt tên')+'</span>'+(jigs.length>1?'<span class="eq-more-jigs">+'+(jigs.length-1)+' Jig</span>':'')+'</div>':'<div class="eq-muted">'+(row.state.key==='excluded'?escape(row.state.label):language('Chưa khai báo thiết bị','No equipment declared'))+'</div>';
   const spec=hasSpec?jigs.find(jig=>text(jig.spec).trim()).spec:primary?'Chưa có thông số':'—';
   const statusPill='<span class="eq-state-pill eq-state-'+escape(row.state.key)+'" title="'+escape(row.state.label)+'"><i></i>'+escape(shortStatusLabel(row.state))+'</span>';
   const action=editable||rename?(primary||rename?language('Sửa','Edit'):language('Thêm','Add')):language('Xem','View');
   const symbol=editable||rename?(primary||rename?'<path d="M4 16l-1 5 5-1L21 7l-5-5L4 16ZM14 5l5 5"/>':'<path d="M12 4v16M4 12h16"/>'):'<path d="M2 12s3.5-7 10-7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>';
   const open='<td class="eq-open-cell"><div><span class="eq-row-open" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none">'+symbol+'</svg><span>'+action+'</span></span></div></td>';
   const noLabel=String(row.no).padStart(2,'0');
   const label=action+(rename?language(' công đoạn ',' station '):language(' Jig công đoạn ',' jigs at station '))+noLabel+' '+text(row.station.name);
   return '<tr data-eq-station="'+escape(row.station.id)+'" tabindex="0" aria-haspopup="dialog" aria-label="'+escape(label)+'">'
    +'<td class="eq-no-cell" data-label="No."><div title="'+escape(noLabel)+'">'+escape(noLabel)+'</div></td>'
    +'<td class="eq-process-cell" data-label="Công đoạn"><div title="'+escape(row.station.name)+'">'+escape(row.station.name)+'</div></td>'
    +'<td class="eq-jig-td" data-label="Jig / Thiết bị">'+nameCell+'</td>'
    +'<td class="eq-spec-cell '+(!hasSpec?'eq-no-spec':'')+'" data-label="Thông số setup"><div title="'+escape(specs||'Chưa khai báo thiết bị')+'">'+(hasSpec?'<span class="eq-spec-dot" aria-hidden="true"></span>':'')+escape(spec)+'</div></td>'
    +'<td class="eq-state-cell" data-label="Trạng thái"><div>'+statusPill+'</div></td>'
    +open+'</tr>';
  }).join('')+'</tbody></table>';
 }
 function overviewSizing(available,count){
  const height=Math.max(17,Math.min(36,Math.floor((available-34)/Math.max(1,count))));
  return{rowHeight:height,fontSize:Math.max(12,Math.min(14,height-5))};
 }
 function printDocument(current,rows,photos=new Map(),date=new Date()){
  const counts=summary(current),stamp=date.toLocaleString('vi-VN',{timeZone:'Asia/Bangkok',hour12:false}),version=current.version||'—';
  const blocks=rows.map(row=>{
   const jigs=readJigs(row.station),heading='<div class="print-station-head"><b>'+escape(row.no)+' · '+escape(row.station.name||'Chưa có tên công đoạn')+'</b><span>'+escape(row.state.label)+(row.station.isActive===false?' · Công đoạn đã tắt':'')+'</span></div>';
   if(row.state.key==='excluded')return '<section class="print-station"><div class="print-item">'+heading+'<p>Không sử dụng Jig / thiết bị.</p></div></section>';
   const items=jigs.length?jigs:[null];
   return '<section class="print-station">'+items.map((jig,index)=>{
    const photo=photoSource(photos.get(jig?.photoAsset?.path)||jig?.photoData||'');
    return '<div class="print-item">'+(index===0?heading:'<div class="print-station-head continuation"><b>'+escape(row.no)+' · '+escape(row.station.name)+' (tiếp)</b></div>')+'<div class="print-item-grid"><div><span class="print-label">JIG / THIẾT BỊ</span><h2>'+escape(jig?.name||'Chưa khai báo Jig / thiết bị')+'</h2><p>'+escape(jig?.eqType||jig?.type||'—')+' · Version: '+escape(jig?.version||'Chưa khai báo')+'</p>'+(Number(jig?.setup??jig?.setupTimeMin)>0?'<p>Thời gian setup: '+escape(Number(jig.setup??jig.setupTimeMin))+' phút</p>':'')+'</div><div class="print-spec"><span class="print-label">THÔNG SỐ SETUP</span><div>'+escape(jig?.spec||'Chưa khai báo — cần đối chiếu W.I')+'</div>'+(jig?.setupNote?'<p><b>Lưu ý:</b> '+escape(jig.setupNote)+'</p>':'')+'</div><div class="print-photo">'+(photo?'<img src="'+escape(photo)+'" alt="Ảnh nhận biết Jig">':'<span>'+(jig?.photoAsset?.path?'Ảnh chưa tải được':'Chưa có ảnh nhận biết')+'</span>')+'</div><div class="print-check"><span class="check-box"></span><span>Đã đối chiếu</span></div></div></div>';
   }).join('')+'</section>';
  }).join('');
  return '<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Phiếu setup · '+escape(current.name)+' · '+escape(version)+'</title><style>'+printStyles+'</style></head><body><table class="print-layout"><thead><tr><td><header class="print-header"><div><b>IL-SUNG TECH</b><h1>PHIẾU SETUP JIG & THIẾT BỊ</h1><p>Model: <strong>'+escape(current.name)+'</strong> · Phiên bản: <strong>'+escape(version)+'</strong> · Line tham chiếu: '+escape(current.line||'—')+'</p></div><div class="print-meta">Rev '+escape(current._remote?.revision??'—')+'<br>'+escape(stamp)+'<br>'+rows.length+'/'+counts.total+' công đoạn trong bản in</div></header></td></tr></thead><tbody><tr><td><p class="print-notice">Kiểm tra đúng Model / phiên bản trước khi setup. Ô trống hoặc thông số chưa khai báo cần đối chiếu W.I hiện hành. Ô đánh dấu dùng để đối chiếu trên bản in.</p>'+blocks+'<div class="print-signatures"><span>Line thực tế: __________________</span><span>Ngày / Ca: __________________</span><span>Người setup: __________________</span><span>Người kiểm tra: __________________</span></div></td></tr></tbody></table></body></html>';
 }
 const printStyles=`
 @page{size:A4 landscape;margin:10mm;@bottom-left{content:"IL-SUNG TECH · Setup Jig & Thiết bị";font:8pt Arial;color:#52677b}@bottom-right{content:"Trang " counter(page) " / " counter(pages);font:8pt Arial;color:#52677b}}*{box-sizing:border-box}body{margin:0;color:#172d40;font-family:Arial,sans-serif;font-size:11pt;line-height:1.4;-webkit-print-color-adjust:exact;print-color-adjust:exact}.print-layout{width:100%;border-collapse:collapse;table-layout:fixed}.print-layout>thead{display:table-header-group}.print-layout>thead>tr>td,.print-layout>tbody>tr>td{padding:0;border:0}.print-header{display:flex;justify-content:space-between;align-items:center;padding:0 0 4mm;border-bottom:2px solid #193a54;margin-bottom:3mm}.print-header b{font-size:11pt;letter-spacing:.8px}.print-header h1{font-size:18pt;margin:1mm 0}.print-header p{margin:1mm 0}.print-meta{text-align:right;font-size:9pt}.print-notice{font-size:9pt;margin:0 0 4mm}.print-station{margin-bottom:4mm}.print-item{border:1px solid #9daebd;break-inside:avoid-page;page-break-inside:avoid;margin-bottom:2mm}.print-station-head{display:flex;justify-content:space-between;gap:5mm;background:#e8eff5;border-bottom:1px solid #9daebd;padding:2mm 3mm}.print-station-head b{font-size:12pt}.print-station-head span{font-size:9pt}.print-item-grid{display:grid;grid-template-columns:30% 42% 18% 10%;min-height:25mm}.print-item-grid>div{padding:3mm;border-right:1px solid #c0ccd6;min-width:0;overflow-wrap:anywhere}.print-item-grid>div:last-child{border-right:0}.print-label{display:block;font-size:8pt;letter-spacing:.5px;color:#42596c;margin-bottom:1mm}.print-item h2{font-size:12pt;margin:0 0 2mm}.print-item p{margin:1mm 0;font-size:10pt}.print-spec>div{font-weight:700;font-size:13pt;white-space:pre-wrap;overflow-wrap:anywhere}.print-spec p{white-space:pre-wrap}.print-photo{display:flex;align-items:center;justify-content:center;font-size:9pt;color:#42596c}.print-photo img{max-width:100%;max-height:29mm;object-fit:contain}.print-check{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:2mm;font-size:9pt}.check-box{width:5mm;height:5mm;border:1.5px solid #172d40}.print-signatures{display:grid;grid-template-columns:1fr 1fr;gap:8mm;border-top:1px solid #9daebd;padding-top:4mm;margin-top:6mm;break-inside:avoid}img{break-inside:avoid}@media screen{body{max-width:277mm;margin:8mm auto;background:#fff}}`;
 const api={status,stationsFor,summary,readiness,photoSource,stationMarkup,compactTableMarkup,overviewSizing,printDocument,printStyles};
 root.ISTEquipmentField=api;
 if(typeof document==='undefined')return;
 let view='field',query='',filter='all',currentDocument=null,editor=null;
 function saveNotice(doc,fallback){
  const state=doc?._remote?.equipmentSync;
  if(state==='live')return language('Đã cập nhật bản đang công bố.','Updated the published version.');
  if(state==='draft')return language('Đã lưu. Phiên bản này chưa được công bố cho người xem.','Saved to a version that is not currently live.');
  if(state==='partial')return language('Đã lưu. Công đoạn hoặc Jig chưa công bố vẫn chờ Pushlist.','Saved. Unpublished stations or jigs still require Pushlist.');
  if(state==='unchanged')return language('Không có thay đổi cần lưu.','No changes to save.');
  return fallback;
 }
 const photoCache=new Map();
 const photoURLs=()=>new Map([...photoCache].filter(([,v])=>v.expires>Date.now()).map(([key,v])=>[key,v.url]));
 const mayEdit=()=>editableVersion()&&(can('equipment.edit')||can('jig.edit'));
 const mayRename=()=>editableVersion()&&can('lob.edit');
 function visibleRows(){return stationsFor(model(),query,filter)}
 function renderKpis(counts){
  const strip=$('eqKpiStrip');if(!strip)return;
  const pct=counts.percent;
  const label=(vi,en)=>globalThis.ISTI18n?.language==='en'?en:vi;
  const card=(key,label,value,note,extra='')=>'<button type="button" class="eq-kpi-card eq-kpi-'+key+(filter===key?' is-active':'')+'" data-eq-kpi="'+key+'" aria-pressed="'+String(filter===key)+'"><span>'+escape(label)+'</span><strong>'+escape(value)+'</strong><small>'+escape(note)+'</small>'+extra+'</button>';
  strip.innerHTML=
   card('all',label('Tổng công đoạn','Stations'),counts.total,label('Theo thứ tự LOB','In LOB order'))+
   card('jigs',label('Jig / Thiết bị','Jigs / Equipment'),counts.jigs,label('Đang khai báo trên chuyền','Listed on this line'))+
   card('specified',label('Đã đủ thông số','Complete'),counts.specified,pct==null?label('Không có mục áp dụng','No applicable stations'):pct+'% · '+counts.specified+'/'+counts.applicable+label(' công đoạn',' stations'),'<i class="eq-kpi-bar"><b style="width:'+(pct??0)+'%"></b></i>')+
   card('incomplete',label('Thiếu thông số','Incomplete'),counts.incomplete,label('Thiếu tên hoặc thông số','Name or specs missing'))+
   card('empty',label('Chưa khai báo','Undeclared'),counts.empty,label('Cần đối chiếu','Requires review'))+
   card('excluded',label('Không áp dụng','Not applicable'),counts.excluded,label('Đã xác nhận','Confirmed'));
  strip.querySelectorAll('[data-eq-kpi]').forEach(button=>button.onclick=()=>{
   const target=button.dataset.eqKpi;
   filter=filter===target&&target!=='all'?'all':target;
   if($('eqFieldFilter'))$('eqFieldFilter').value=filter;
   renderField();
  });
 }
 function ensureUI(){
  const host=$('jigView');if(!host||$('equipmentFieldToolbar'))return;
  host.classList.add('equipment-field-view');
  const original=host.querySelector('.process-table-wrap');original.id='equipmentInventoryWrap';
  const kpis=document.createElement('div');kpis.id='eqKpiStrip';kpis.className='eq-kpi-strip';kpis.setAttribute('aria-label','Tổng quan trạng thái Jig & Thiết bị');
  const toolbar=document.createElement('div');toolbar.id='equipmentFieldToolbar';toolbar.className='eq-toolbar';
  toolbar.innerHTML='<label class="eq-search"><span class="eq-sr-only">Tìm công đoạn / Jig / thông số</span><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg><input id="eqFieldSearch" type="search" placeholder="Tìm công đoạn, tên Jig, loại hoặc thông số…"></label><label class="eq-filter"><span class="eq-sr-only">Hiển thị</span><select id="eqFieldFilter"><option value="all">Tất cả công đoạn</option><option value="jigs">Có Jig / thiết bị</option><option value="missing">Cần bổ sung thông tin</option><option value="incomplete">Thiếu tên hoặc thông số</option><option value="empty">Chưa khai báo thiết bị</option><option value="excluded">Không áp dụng</option><option value="specified">Đã nhập tên & thông số</option></select></label><span id="eqVisibleCount" class="eq-visible-count"></span><div class="eq-view-switch" role="group" aria-label="Chế độ Thiết bị & Jig"><button type="button" data-eq-view="field">Tổng quan</button><button type="button" data-eq-view="inventory">Chỉnh sửa dữ liệu</button></div>';
  original.before(kpis,toolbar);
  const cards=document.createElement('div');cards.id='equipmentFieldCards';original.before(cards);
  toolbar.querySelector('input').oninput=e=>{query=e.target.value;renderField()};
  toolbar.querySelector('select').onchange=e=>{filter=e.target.value;renderField()};
  toolbar.querySelectorAll('[data-eq-view]').forEach(button=>button.onclick=()=>{
   view=button.dataset.eqView;
   if(view==='inventory'&&mayEdit()&&!canEditEquipment())enterEditMode('equipment');
   renderField();
  });
  const print=$('printJigsBtn');
  print.innerHTML='<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 9V4h10v5M6 17H4v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5h-2M7 14h10v6H7z"/></svg><span>In phiếu setup</span>';
  print.classList.add('eq-print-btn');
  print.onclick=openPrint;
  const actions=document.createElement('div');actions.className='eq-head-actions';print.before(actions);actions.appendChild(print);
  if($('jigSaveBtn'))actions.prepend($('jigSaveBtn'));
  const files=host.querySelector('.tab-file-actions');
  if(files){
   const docs=document.createElement('details');docs.className='eq-documents';
   docs.innerHTML='<summary><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg><span>Tài liệu</span><i aria-hidden="true">▾</i></summary>';
   docs.appendChild(files);actions.prepend(docs);
   document.addEventListener('pointerdown',event=>{if(docs.open&&!docs.contains(event.target))docs.open=false});
   document.addEventListener('keydown',event=>{if(event.key==='Escape'&&docs.open)docs.open=false});
  }
  const heading=host.querySelector('.process-view-head>div:first-child');heading?.classList.add('eq-title-block');
  if(heading){const symbol=document.createElement('div');symbol.className='eq-page-symbol';symbol.innerHTML='<svg viewBox="0 0 24 24" fill="none"><path d="M14 5a5 5 0 0 0-6.3 6.3L3 16l5 5 4.7-4.7A5 5 0 0 0 19 10l-3 3-4-4 3-3Z"/></svg>';heading.prepend(symbol)}
  const info=host.querySelector('.process-view-head p');if(info)info.textContent='Tất cả công đoạn theo thứ tự LOB. Đối chiếu Jig, thông số và ảnh nhận biết để setup tại chuyền.';
  const eyebrow=host.querySelector('.eyebrow');if(eyebrow)eyebrow.textContent='TAB 4 · EQM · HƯỚNG DẪN TẠI CHUYỀN';
  const oldSummary=$('jigInventorySummary');oldSummary.classList.add('eq-summary');
  const context=document.createElement('div');context.className='eq-context-row';const controls=host.querySelector('.jig-model-controls');controls.before(context);context.append(controls,oldSummary);
 }
 function renderField(){
  ensureUI();if(!$('equipmentFieldCards'))return;
  const current=model();
  if(currentDocument!==current){currentDocument=current;query='';filter='all';$('eqFieldSearch').value='';$('eqFieldFilter').value='all'}
  const counts=readiness(current),rows=visibleRows(),editable=mayEdit(),field=view==='field';
  $('jigView').dataset.equipmentView=view;
  $('jigViewTitle').textContent=language('Thiết bị & Jig','Equipment & Jigs');
  const english={all:'All stations',jigs:'With equipment',empty:'Undeclared',incomplete:'Missing name or specs',excluded:'Not applicable',specified:'Complete',missing:'Requires review'};
  for(const option of $('eqFieldFilter').options){
   option.dataset.vi??=option.textContent;
   option.textContent=language(option.dataset.vi,english[option.value]||option.dataset.vi);
  }
  $('eqFieldSearch').placeholder=language('Tìm công đoạn, tên Jig, loại hoặc thông số…','Find station, jig, type or specifications…');
  $('equipmentFieldToolbar').querySelector('[data-eq-view="field"]').textContent=language('Tổng quan','Overview');
  const info=$('jigView').querySelector('.process-view-head p');if(info)info.textContent=language('Hướng dẫn setup tại chuyền · ','Line setup guide · ')+current.name+' · '+current.version;
  $('jigInventorySummary').innerHTML='<span class="eq-stat"><strong>'+counts.total+'</strong> công đoạn</span><span class="eq-stat"><strong>'+counts.jigs+'</strong> Jig / thiết bị</span><span class="eq-stat eq-stat-muted"><strong>'+counts.missing+'</strong> cần bổ sung</span>';
  renderKpis(counts);
  $('eqVisibleCount').textContent=rows.length+'/'+counts.total+language(' công đoạn',' stations');
  $('equipmentFieldToolbar').querySelector('[data-eq-view="inventory"]').textContent=editable?language('Chỉnh sửa dữ liệu','Edit data'):language('Bảng dữ liệu','Inventory');
  $('equipmentInventoryWrap').hidden=field;
  $('equipmentFieldCards').hidden=!field;
  $('equipmentFieldToolbar').querySelectorAll('[data-eq-view]').forEach(button=>{const active=button.dataset.eqView===view;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active))});
  const ids=new Set(rows.map(row=>String(row.station.id)));
  $('jigInventoryBody').querySelectorAll('tr[data-station]').forEach(row=>row.hidden=!ids.has(row.dataset.station));
  if($('mobileEquipmentPanel'))$('mobileEquipmentPanel').hidden=true;
  if(!field)return;
  $('equipmentFieldCards').innerHTML=rows.length?compactTableMarkup(rows,editable,mayRename()):'<div class="eq-no-results">Không có công đoạn phù hợp. Hãy đổi từ khóa hoặc bộ lọc.</div>';
  $('equipmentFieldCards').querySelectorAll('tr[data-eq-station]').forEach((row,index)=>{
   const {station}=rows[index];
   row.onclick=event=>openStationDetails(station,'',!!event?.target?.closest('.eq-process-cell,.eq-no-cell'));
   row.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();openStationDetails(station)}};
  });
  requestAnimationFrame(fitOverview);
  loadPhotos(current,rows);
 }
 function fitOverview(){
  const table=$('equipmentFieldCards')?.querySelector('table');if(!table||view!=='field')return;
  let bottom=innerHeight;
  for(let parent=table.parentElement;parent;parent=parent.parentElement){if(parent.id==='equipmentFieldCards')continue;const style=getComputedStyle(parent);if(['auto','scroll','hidden','clip'].includes(style.overflowY)&&parent.clientHeight>0)bottom=Math.min(bottom,parent.getBoundingClientRect().bottom)}
  const available=Math.max(120,bottom-table.getBoundingClientRect().top-14),size=overviewSizing(available,table.tBodies[0].rows.length);
  table.parentElement.style.maxHeight=available+'px';
  table.style.setProperty('--eq-row-height',size.rowHeight+'px');table.style.setProperty('--eq-table-font',size.fontSize+'px');
 }
 // Keep the exact LOB row and jig order, even when the user filters repeated process names.
 function stationDraft(current,row){
  const {station,index}=row,items=readJigs(station);
  const original=items.map(jig=>({jig,name:text(jig.name)}));
  const name=text(station.name),version=current._remote?.versionId,revision=current._remote?.revision;
  function matches(){
   const list=readJigs(station);
   return current.processes[index]===station&&text(station.name)===name&&current._remote?.versionId===version&&current._remote?.revision===revision&&
    list.length===original.length&&original.every(({jig,name},i)=>(!Array.isArray(station.jigs)||list[i]===jig)&&text(list[i].name)===name);
  }
  return {current,station,name,original,matches};
 }
 async function saveNames(draft,values,stationName=draft.name){
  const {current,station,original,matches}=draft;
  const name=stationName.trim(),rename=name!==draft.name.trim();
  const valid=()=>model()===current&&activeView==='jigs'&&matches()&&(!rename||mayRename())&&(!values||mayEdit());
  const changed=language('Công đoạn, phiên bản hoặc quyền sửa đã thay đổi. Hãy mở lại công đoạn.','Station, version or access changed. Reopen the station.');
  if(!valid()||(!rename&&!values))throw Error(changed);
  if(rename&&!name)throw Error(language('Vui lòng nhập tên công đoạn.','Enter a station name.'));
  if(values&&(!values.length||values.length<original.length||values.some(v=>!v.name.trim())))throw Error(language('Vui lòng nhập tên Jig.','Enter a jig name.'));
  if(values&&!canEditEquipment())enterEditMode('equipment');
  if(!valid()||(values&&!canEditEquipment()))throw Error(changed);
  const updated={...station};
  if(rename)updated.name=name;
  if(values){
   updated.jigs=values.map(({name,eqType},index)=>{
    name=name.trim();
    if(index<original.length)return name===original[index].name.trim()?original[index].jig:{...original[index].jig,name};
    return {id:'j-'+crypto.randomUUID(),name,eqType,type:jigKind(eqType),spec:'',setup:0};
   });
   delete updated.jigNotApplicable;
  }
  const document={...current,processes:current.processes.map(item=>item===station?updated:item)};
  // Older layouts can infer order from names on every render. Keep the displayed sequence.
  const fixOrder=rename&&!current.manualProcessOrder&&!current.processes.some(item=>Number(item.excelNo)>0);
  if(fixOrder)document.manualProcessOrder=true;
  if(current._remote)document._remote={...current._remote};
  // One revision for both fields. Renaming requires LOB access, even when jigs also changed.
  const result=await saveCurrent(rename?'LOB':'EQUIPMENT',{document,renameStation:rename,renameId:rename?station.id:null,apply(){
   if(!valid()||(values&&!canEditEquipment()))throw Error(changed);
   snapshot();
   if(fixOrder)current.manualProcessOrder=true;
   if(rename)station.name=name;
   if(values){station.jigs=updated.jigs;delete station.jigNotApplicable}
  }});
  if(!result)throw Error(changed);
 }
 function openStationDetails(station,notice='',focusName=false){
  if(!station)return;
  const current=model(),editable=mayEdit(),rename=mayRename(),rows=visibleRows(),position=rows.findIndex(item=>item.station===station);
  if(position<0)return;
  const row=rows[position],types=editable?equipmentTypes():[];
  let dialog=$('eqStationDetailDialog');
  if(!dialog){
   dialog=document.createElement('dialog');dialog.id='eqStationDetailDialog';dialog.className='eq-station-dialog';
   dialog.setAttribute('aria-labelledby','eqDetailModel eqDetailStation');
   dialog.innerHTML='<div class="eq-detail-heading"><div><span class="eq-dialog-kicker"></span><b id="eqDetailModel"></b></div><button class="btn" type="button" data-eq-close-detail></button></div>'+
    '<div id="eqStationDetailContent"></div><footer class="eq-detail-navigation"><button class="btn" type="button" data-eq-previous></button><span id="eqDetailPosition"></span>'+
    '<button class="btn" form="eqQuickForm" type="submit" data-eq-save></button><button class="btn" type="button" data-eq-next></button></footer>';
   document.body.appendChild(dialog);
   // The workspace's undo shortcut must not replace the model while typing.
   dialog.onkeydown=event=>event.stopPropagation();
  }
  dialog.classList.toggle('eq-quick-dialog',editable||rename);
  dialog.querySelector('.eq-dialog-kicker').textContent=editable||rename?language('CÔNG ĐOẠN & JIG','STATION & JIGS'):language('HƯỚNG DẪN SETUP','SETUP GUIDE');
  $('eqDetailModel').textContent=current.name+' · '+current.version;
  $('eqDetailPosition').textContent=(position+1)+' / '+rows.length;
  const close=dialog.querySelector('[data-eq-close-detail]'),previous=dialog.querySelector('[data-eq-previous]'),next=dialog.querySelector('[data-eq-next]'),save=dialog.querySelector('[data-eq-save]');
  const content=$('eqStationDetailContent');
  content.innerHTML=stationMarkup(row,{editable,rename,photos:photoURLs(),types,suggestions:editable?jigNames(current):'',pending:hasUnsavedChanges});
  const form=$('eqQuickForm'),nameField=$('eqStationName'),draft=form?stationDraft(current,row):null;
  let dirty=false,busy=false;
  const canLeave=()=>!busy&&(!dirty||window.confirm(language('Bỏ các thay đổi chưa lưu ở công đoạn này?','Discard unsaved changes to this station?')));
  const navigate=to=>{if(canLeave()&&current===model())openStationDetails(rows[to]?.station,'',focusName)};
  close.textContent=language('Đóng ×','Close ×');
  close.onclick=()=>{if(canLeave())dialog.close()};
  dialog.oncancel=event=>{if(!canLeave())event.preventDefault()};
  dialog.onclick=event=>{
   if(event.target!==dialog)return;
   const box=dialog.getBoundingClientRect();
   if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)close.click();
  };
  previous.textContent=language('← Trước','← Previous');previous.disabled=position===0;
  previous.onclick=()=>navigate(position-1);
  next.textContent=language('Tiếp →','Next →');next.disabled=position===rows.length-1;
  next.onclick=()=>navigate(position+1);
  save.hidden=!form;save.disabled=true;save.textContent=language('Lưu','Save');
  if(form){
   const list=form.querySelector('.eq-name-list'),message=$('eqQuickMessage');
   const inputs=()=>[...form.querySelectorAll('[data-eq-name]')];
   const jigsChanged=()=>inputs().some((input,i)=>input.value.trim()!==(draft.original[i]?.name||'').trim());
   const refresh=()=>{
    dirty=jigsChanged()||!!(nameField&&nameField.value.trim()!==draft.name.trim());
    save.disabled=!dirty;
    next.textContent=dirty&&!next.disabled?language('Lưu & tiếp →','Save & next →'):language('Tiếp →','Next →');
    message.removeAttribute('data-success');message.textContent='';
   };
   form.oninput=refresh;
   if(list)form.querySelector('[data-eq-add]').onclick=()=>{
    const fields=inputs(),empty=fields.find(input=>!input.value.trim());
    if(empty){message.removeAttribute('data-success');message.textContent=language('Nhập tên Jig ở dòng trống trước khi thêm.','Fill in the empty jig name first.');empty.focus();return}
    list.insertAdjacentHTML('beforeend',nameRow(null,fields.length,types));
    inputs().at(-1).focus();refresh();
   };
   if(list)list.onclick=event=>{
    const remove=event.target.closest('[data-eq-remove]');if(!remove)return;
    remove.closest('.eq-name-row').remove();
    [...list.children].forEach((item,i)=>{
     const no=String(i+1).padStart(2,'0');
     item.querySelector('.eq-name-no').textContent=no;
     item.querySelector('input').setAttribute('aria-label',language('Tên Jig ','Jig name ')+no);
     item.querySelector('select')?.setAttribute('aria-label',language('Loại Jig ','Jig type ')+no);
     item.querySelector('button')?.setAttribute('aria-label',language('Bỏ dòng Jig ','Remove new jig ')+no);
    });
    refresh();inputs().at(-1).focus();
   };
   const commit=async advance=>{
    if(busy||!dirty)return;
    const name=nameField?.value.trim()??draft.name;
    if(nameField&&!name){message.textContent=language('Tên công đoạn không được để trống.','Enter a station name.');nameField.focus();return}
    const fields=jigsChanged()?inputs():[],empty=fields.find(input=>!input.value.trim());
    if(empty){message.textContent=language('Nhập tên Jig hoặc bỏ dòng mới còn trống.','Enter a jig name or remove the empty new row.');empty.focus();return}
    const values=fields.length?fields.map(input=>({name:input.value,eqType:input.parentElement.querySelector('select')?.value})):null;
    const controls=[...dialog.querySelectorAll('input:enabled,select:enabled,button:enabled')];
    busy=true;controls.forEach(control=>control.disabled=true);message.textContent=language('Đang lưu…','Saving…');
    try{await saveNames(draft,values,name)}
    catch(error){
     message.textContent=error.name==='RevisionConflictError'||/revision_conflict/i.test(error.message)?
      language('Phiên bản này vừa được người khác cập nhật. Hãy sao chép tên đã nhập rồi tải lại phiên bản mới nhất.','This version has changed. Copy your edits and reload the latest version.'):
      error.userMessage||error.message;
     message.scrollIntoView?.({block:'nearest'});return;
    }
    finally{busy=false;controls.forEach(control=>control.disabled=false)}
    dirty=false;
    const saved=language('Công đoạn ','Station ')+String(row.no).padStart(2,'0')+' · '+saveNotice(current,language('Đã lưu.','Saved.'));
    renderAll();
    if(advance&&rows[position+1]&&visibleRows().some(item=>item.station===rows[position+1].station))openStationDetails(rows[position+1].station,saved,!values);
    else{dialog.close();toast(saved)}
   };
   form.onsubmit=event=>{event.preventDefault();commit(false)};
   next.onclick=()=>dirty?commit(true):navigate(position+1);
   message.toggleAttribute('data-success',!!notice);message.textContent=notice;
   const advanced=index=>{if(canLeave()&&model()===current&&draft.matches()){dialog.close();openEditor(station,index)}};
   if(list)form.querySelector('[data-eq-full-add]').onclick=()=>advanced(null);
   content.querySelectorAll('[data-eq-edit]').forEach(button=>button.onclick=()=>advanced(Number(button.dataset.eqEdit)));
  }
  content.querySelector('[data-eq-applicable]')?.addEventListener('click',()=>{
   if(!canLeave()||!mayEdit()||model()!==current||!draft.matches()||readJigs(station).length)return;
   if(!canEditEquipment())enterEditMode('equipment');
   if(!canEditEquipment()||model()!==current||!draft.matches()||readJigs(station).length)return;
   snapshot();
   if(station.jigNotApplicable===true)delete station.jigNotApplicable;
   else station.jigNotApplicable=true;
   scheduleSave();dialog.close();renderAll();
   toast(language('Đã cập nhật. Nhấn Lưu thiết bị để lưu phiên bản.','Updated. Save equipment to keep this change.'));
  });
  content.querySelectorAll('.eq-photo-open').forEach(button=>button.onclick=()=>openPhoto(button.querySelector('img')));
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=content.scrollTop=0;
  const field=focusName&&nameField?nameField:form?.querySelector('[data-eq-name]')||nameField;
  if(field){field.focus({preventScroll:true});field.select()}
  const article=content.firstElementChild;
  loadPhotos(current,[row]).then(()=>{if(dialog.open&&model()===current&&content.firstElementChild===article){
   content.querySelectorAll('.eq-photo').forEach((box,index)=>{const jig=readJigs(station)[index],url=photoURLs().get(jig?.photoAsset?.path);if(url){box.innerHTML='<button type="button" class="eq-photo-open"><img src="'+escape(url)+'" alt="Ảnh nhận biết '+escape(jig.name)+'"><span class="eq-photo-hint">Phóng to ảnh</span></button>';box.querySelector('button').onclick=()=>openPhoto(box.querySelector('img'))}})
  }});
 }
 addEventListener('resize',()=>requestAnimationFrame(fitOverview));
 async function loadPhotos(current,rows){
  if(!persistenceBridge?.getAssetUrl)return;
  const paths=[...new Set(rows.flatMap(row=>readJigs(row.station).map(jig=>jig.photoAsset?.path).filter(Boolean)))];
  let changed=false;
  await Promise.all(paths.map(async path=>{
   const cached=photoCache.get(path);if(cached&&(cached.pending||cached.expires>Date.now()))return;
   photoCache.set(path,{pending:true,expires:0,url:''});
   try{const result=await persistenceBridge.getAssetUrl(path,3600),url=photoSource(result.signedURL||result.signedUrl);photoCache.set(path,{url,expires:Date.now()+(url?3300000:60000)});changed=changed||!!url}
   catch{photoCache.set(path,{url:'',expires:Date.now()+60000})}
  }));
  if(changed&&model()===current&&view==='field')renderField();
 }
 function openPhoto(image){
  let dialog=$('eqPhotoDialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='eqPhotoDialog';dialog.className='eq-photo-dialog';dialog.innerHTML='<button type="button" class="btn">Đóng ×</button><img alt="">';document.body.appendChild(dialog);dialog.querySelector('button').onclick=()=>dialog.close();dialog.onclick=e=>{if(e.target===dialog)dialog.close()}}
  dialog.querySelector('img').src=image.src;dialog.querySelector('img').alt=image.alt;dialog.showModal();
 }
 function editorDialog(){
  let dialog=$('equipmentSetupDialog');if(dialog)return dialog;
  dialog=document.createElement('dialog');dialog.id='equipmentSetupDialog';dialog.className='eq-edit-dialog';
  dialog.innerHTML='<form id="eqSetupForm"><header><div><span class="eq-dialog-kicker">THÔNG TIN SETUP</span><h2 id="eqEditorTitle"></h2></div><button class="eq-close" type="button" aria-label="Đóng">×</button></header><div class="eq-editor-grid"><label>Loại thiết bị<select id="eqEditType"></select></label><label>Tên Jig / Thiết bị<input id="eqEditName" list="eqNameSuggestions" required placeholder="Gõ tên hoặc chọn tên đã dùng"><datalist id="eqNameSuggestions"></datalist></label><label class="eq-wide">Mẫu thông số đã dùng<select id="eqEditPreset"><option value="">Chọn để điền nhanh…</option></select></label><label class="eq-wide">Thông số setup<textarea id="eqEditSpec" rows="4" placeholder="Nhập thông số theo W.I: giá trị, dung sai, đơn vị…"></textarea></label><label>Version Jig<input id="eqEditVersion" placeholder="Ví dụ: V1"></label><label>Thời gian setup (phút)<input id="eqEditTime" type="number" min="0" step="0.1"></label><label class="eq-wide">Lưu ý khi setup<textarea id="eqEditNote" rows="2" placeholder="Vị trí lắp, hướng đặt sản phẩm, điểm cần kiểm tra…"></textarea></label><label class="eq-wide">Ảnh nhận biết Jig / vị trí setup<input id="eqEditPhoto" type="file" accept="image/jpeg,image/png,image/webp"><small>Chọn ảnh thực tế. Ảnh được tối ưu để xem và in.</small></label><div class="eq-photo-editor eq-wide"><img id="eqEditPhotoPreview" alt="Ảnh Jig hiện tại" hidden><label><input type="checkbox" id="eqRemovePhoto"> Bỏ ảnh hiện tại</label></div><label class="eq-wide eq-preset-check"><input id="eqRememberSpec" type="checkbox"> Ghi nhớ thông số này để chọn nhanh lần sau</label></div><p id="eqEditorMessage" role="status"></p><footer><button class="btn eq-cancel" type="button">Hủy</button><button class="btn danger" id="eqDeleteJig" type="button">Xóa Jig</button><button class="btn primary" id="eqCommitJig" type="submit">Lưu thông tin</button></footer></form>';
  document.body.appendChild(dialog);
  dialog.querySelector('.eq-close').onclick=dialog.querySelector('.eq-cancel').onclick=()=>dialog.close();
  dialog.addEventListener('cancel',event=>{if(editor?.busy)event.preventDefault()});
  $('eqEditPreset').onchange=e=>{if(e.target.value!=='')$('eqEditSpec').value=jigSpecPresets()[Number(e.target.value)]||''};
  $('eqSetupForm').onsubmit=saveEditor;
  $('eqEditPhoto').onchange=()=>{
   if(editor?.previewURL)URL.revokeObjectURL(editor.previewURL);
   const file=$('eqEditPhoto').files[0];if(!file)return;
   if(!/^image\/(jpeg|png|webp)$/.test(file.type)){$('eqEditorMessage').textContent='Chọn ảnh JPG, PNG hoặc WebP.';$('eqEditPhoto').value='';return}
   editor.previewURL=URL.createObjectURL(file);$('eqEditPhotoPreview').src=editor.previewURL;$('eqEditPhotoPreview').hidden=false;$('eqRemovePhoto').checked=false;
  };
  dialog.addEventListener('close',()=>{if(editor?.previewURL)URL.revokeObjectURL(editor.previewURL);editor=null});
  $('eqDeleteJig').onclick=()=>{
   if(!editor||editor.busy||!canEditEquipment()||model()!==editor.current)return;
   const jigs=getJigs(editor.station),jig=editor.jig,index=jigs.indexOf(jig);if(index<0)return;
   if(!window.confirm('Xóa Jig "'+(jig.name||'Chưa đặt tên')+'" khỏi công đoạn "'+editor.station.name+'"?'))return;
   snapshot();jigs.splice(index,1);scheduleSave();dialog.close();renderAll();toast('Đã xóa dòng Jig. Nhấn Lưu thiết bị để lưu thay đổi.');
  };
  return dialog;
 }
 function openEditor(station,index=null){
  if(!mayEdit())return;
  if(!canEditEquipment())enterEditMode('equipment');
  const current=model();if(!canEditEquipment()||!current.processes.includes(station))return;
  const dialog=editorDialog(),jig=index===null?null:getJigs(station)[index];
  if(index!==null&&!jig)return;
  editor={current,station,jig,busy:false,revision:current._remote?.revision};$('eqSetupForm').reset();
  $('eqEditorTitle').textContent=(station.stt??current.processes.indexOf(station)+1)+' · '+station.name;
  const types=[...new Set([...equipmentTypes(),jig?.eqType||'ATTACH'])];
  $('eqEditType').innerHTML=types.map(value=>'<option value="'+escape(value)+'">'+escape(value)+'</option>').join('');$('eqEditType').value=jig?.eqType||'ATTACH';
  $('eqNameSuggestions').innerHTML=jigNames(current);
  $('eqEditPreset').innerHTML='<option value="">Chọn để điền nhanh…</option>'+jigSpecPresets().map((value,k)=>'<option value="'+k+'">'+escape(value)+'</option>').join('');
  for(const [id,key] of [['eqEditName','name'],['eqEditSpec','spec'],['eqEditVersion','version'],['eqEditNote','setupNote']])$(id).value=jig?.[key]||'';
  $('eqEditTime').value=jig?.setup??jig?.setupTimeMin??0;
  const src=photoURLs().get(jig?.photoAsset?.path)||photoSource(jig?.photoData);
  $('eqEditPhotoPreview').hidden=!src;if(src)$('eqEditPhotoPreview').src=src;else $('eqEditPhotoPreview').removeAttribute('src');
  $('eqDeleteJig').hidden=!jig;$('eqEditorMessage').textContent='';dialog.showModal();
 }
 async function photoFile(file){
  if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>15*1024*1024)throw Error('Chọn ảnh JPG, PNG hoặc WebP dưới 15 MB.');
  const bitmap=await createImageBitmap(file),scale=Math.min(1,1400/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');
  canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.85));if(!blob)throw Error('Không đọc được ảnh.');
  return new File([blob],'jig-setup.jpg',{type:'image/jpeg'});
 }
 async function saveEditor(event){
  event.preventDefault();const draft=editor;
  if(!draft||draft.busy||model()!==draft.current||!canEditEquipment())return;
  const name=$('eqEditName').value.trim();if(!name)return;
  const values={name,eqType:$('eqEditType').value,spec:$('eqEditSpec').value.trim(),version:$('eqEditVersion').value.trim(),setup:Math.max(0,Number($('eqEditTime').value)||0),setupNote:$('eqEditNote').value.trim()};
  values.type=jigKind(values.eqType);
  const file=$('eqEditPhoto').files[0],remove=$('eqRemovePhoto').checked,remember=$('eqRememberSpec').checked;
  draft.busy=true;const dialog=$('equipmentSetupDialog');dialog.querySelectorAll('button,input,select,textarea').forEach(input=>input.disabled=true);$('eqEditorMessage').textContent='Đang cập nhật thông tin…';
  try{
   if(file&&!remove){
    const optimized=await photoFile(file);
    if(persistenceBridge?.configured){
     const modelId=draft.current._remote?.modelId;if(!modelId)throw Error('Lưu Model / phiên bản trước khi thêm ảnh.');
     const uploaded=await persistenceBridge.uploadAsset(modelId,optimized,{path:'jig-setup/'+crypto.randomUUID()+'.jpg'});
     values.photoAsset={path:uploaded.path,name:file.name,id:uploaded.record?.id||null};values.photoData=undefined;
    }else{values.photoData=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(optimized)});values.photoAsset=undefined}
   }else if(remove){values.photoAsset=undefined;values.photoData=undefined}
   if(model()!==draft.current||!canEditEquipment()||!draft.current.processes.includes(draft.station))throw Error('Model / phiên bản đã thay đổi. Mở lại công đoạn để cập nhật.');
   if(draft.jig&&!getJigs(draft.station).includes(draft.jig))throw Error('Dòng Jig đã thay đổi. Mở lại công đoạn để cập nhật.');
   if(draft.current._remote?.revision!==draft.revision)throw Error('Phiên bản đã thay đổi. Hãy mở lại công đoạn.');
   const existing=getJigs(draft.station);
   const jigs=existing.map(item=>item===draft.jig?{...item,...values}:item);
   if(!draft.jig)jigs.push({id:'j-'+crypto.randomUUID(),...values});
   const updated={...draft.station,jigs};delete updated.jigNotApplicable;
   const document={...draft.current,processes:draft.current.processes.map(st=>st===draft.station?updated:st)};
   if(draft.current._remote)document._remote={...draft.current._remote};
   const saved=await saveCurrent('EQUIPMENT',{document,apply(){
    snapshot();draft.station.jigs=jigs;delete draft.station.jigNotApplicable;
   }});
   if(!saved)throw Error('Không thể lưu thông tin Jig.');
   if(remember&&values.spec)saveJigSpecPreset(values.spec);
   dialog.close();renderAll();toast(saveNotice(draft.current,'Đã lưu thông tin Jig.'));
  }catch(error){$('eqEditorMessage').textContent=error.userMessage||error.message||'Chưa cập nhật được thông tin.'}
  finally{draft.busy=false;dialog.querySelectorAll('button,input,select,textarea').forEach(input=>input.disabled=false)}
 }
 function openPrint(){
  let dialog=$('equipmentPrintDialog');
  if(!dialog){dialog=document.createElement('dialog');dialog.id='equipmentPrintDialog';dialog.className='eq-print-dialog';dialog.innerHTML='<h2>In phiếu setup tại chuyền</h2><p id="eqPrintDescription"></p><fieldset><legend>Phạm vi in</legend><label><input type="radio" name="eqPrintScope" value="all" checked> Toàn bộ công đoạn LOB</label><label><input type="radio" name="eqPrintScope" value="filtered"> Các công đoạn đang hiển thị</label></fieldset><p>A4 ngang · Tự chia nhiều trang · Giữ cỡ chữ dễ đọc</p><p id="eqPrintMessage" role="status"></p><footer><button class="btn" type="button" data-eq-print-cancel>Hủy</button><button class="btn primary" type="button" data-eq-print-go>In / Lưu PDF</button></footer>';document.body.appendChild(dialog);dialog.querySelector('[data-eq-print-cancel]').onclick=()=>dialog.close();dialog.querySelector('[data-eq-print-go]').onclick=async()=>{
   const button=dialog.querySelector('[data-eq-print-go]');button.disabled=true;
   try{await printSetup(dialog.querySelector('[name="eqPrintScope"]:checked').value==='filtered');dialog.close()}catch(error){$('eqPrintMessage').textContent=error.message}finally{button.disabled=false}
  }}
  const current=model();$('eqPrintDescription').textContent=current.name+' · '+current.version+' · '+visibleRows().length+'/'+(current.processes||[]).length+' công đoạn đang hiển thị'+(hasUnsavedChanges?' · Có thay đổi chưa lưu':'');$('eqPrintMessage').textContent='';dialog.showModal();
 }
 async function printSetup(filtered=false){
  const current=model(),rows=filtered?visibleRows():stationsFor(current);
  if(!rows.length)throw Error('Không có công đoạn để in.');
  await loadPhotos(current,rows);if(model()!==current)throw Error('Model đã thay đổi. Hãy in lại.');
  $('equipmentSetupPrintFrame')?.remove();const frame=document.createElement('iframe');frame.id='equipmentSetupPrintFrame';frame.title='Phiếu setup Jig & Thiết bị';frame.style.cssText='position:fixed;left:-12000px;top:0;width:1122px;height:794px;border:0';
  const loaded=new Promise(resolve=>frame.onload=resolve);frame.srcdoc=printDocument(current,rows,photoURLs());document.body.appendChild(frame);
  try{
   await loaded;const doc=frame.contentDocument,win=frame.contentWindow;await doc.fonts.ready;
   await Promise.all([...doc.images].map(async img=>{try{await img.decode()}catch{img.replaceWith(doc.createTextNode('Ảnh chưa tải được — xem trên webapp'))}}));
   win.addEventListener('afterprint',()=>setTimeout(()=>frame.remove(),100),{once:true});win.focus();win.print();
  }catch(error){frame.remove();throw error}
 }
 const originalRender=renderJigInventory;
 renderJigInventory=function(){originalRender();renderField()};
 const originalPrint=printCurrentView;
 printCurrentView=function(...args){return activeView==='jigs'?openPrint():originalPrint(...args)};
 Object.assign(api,{render:renderField,openPrint,printSetup,openEditor,saveNotice,refreshDetail(id){
  const row=visibleRows().find(item=>String(item.station.id)===id);
  if(row)openStationDetails(row.station);else $('eqStationDetailDialog')?.close();
 }});
 renderField();
})(globalThis);
