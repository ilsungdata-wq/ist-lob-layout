// View preferences never change production targets or the published document.
(function(root){
 'use strict';
 const targetKey='ist.lob.displayTarget.v1';
 function targetOf(value){
  const n=Number(value);
  return Number.isFinite(n)&&n>=1&&n<=100?Math.round(n*10)/10:85;
 }
 function readTarget(){
  try{return targetOf(localStorage.getItem(targetKey))}catch{return 85}
 }
 function homeRows(entries,metrics,target,sort,onlyBelow){
  const rows=entries.map(item=>{
   const d=metrics(item.model);
   const percentage=d.lob>0?Math.round(d.lob*1000)/10:null;
   const band=percentage===null?'unknown':percentage<target?'below':'met';
   return {item,d,band};
  });
  const below=rows.filter(row=>row.band==='below');
  const visible=onlyBelow?below:[...rows];
  if(sort==='lob')visible.sort((a,b)=>(a.d.lob||Infinity)-(b.d.lob||Infinity));
  if(sort==='neck')visible.sort((a,b)=>b.d.neck-a.d.neck);
  return {entries:visible.map(row=>row.item),below:below.length,bands:new Map(rows.map(row=>[row.item,row.band]))};
 }
 function priorities(rows,cycle){
  const active=rows.map((station,i)=>({station,no:i+1,seconds:cycle(station)})).filter(r=>r.station.isActive!==false);
  return {total:active.length,missing:active.filter(r=>!(r.seconds>0)),
   top:active.filter(r=>r.seconds>0).sort((a,b)=>b.seconds-a.seconds||a.no-b.no).slice(0,3)};
 }
 function reviewVision(station,source){
  const name=String(station.name||station.stationName||'').toUpperCase();
  return (source?.visionLaser>0&&/VISION[ _-]*LASER/.test(name))||
   (source?.visionEnd>0&&/VISION[ _-]*END/.test(name));
 }
 function publication(remote){
  if(!remote||remote.public||!remote.canEdit)return '';
  if(remote.status==='DRAFT')return 'pending';
  if(remote.status!=='PUBLISHED')return '';
  if(remote.publishedRevision==null||remote.revision==null)return '';
  return Number(remote.revision)===Number(remote.publishedRevision)?'published':'pending';
 }
 root.ISTOperations={targetOf,readTarget,homeRows,priorities,publication,reviewVision,
  saveTarget(value){try{localStorage.setItem(targetKey,String(targetOf(value)))}catch{ /* Session only. */ }}};
})(globalThis);

(function(root){
 if(typeof document==='undefined')return;
 const api=root.ISTOperations;
 const text=(vi,en)=>root.ISTI18n?.language==='en'?en:vi;
 const linkedShape=(current,s)=>{
  if(!current||!s||current.viewerLayoutSource==='reference')return null;
  if(current.viewerLayoutSource!=='edited'&&(current.referenceAsset?.path||current.referenceImage||current.referenceSourceAsset?.path||current.sourceExcelAsset?.path))return null;
  return current.layoutObjects?.find(o=>o.metadata?.processId&&[s.id,s.processId].includes(o.metadata.processId));
 };
 function highlight(row){
  if(!fabricLayoutCanvas)return;
  const canvas=fabricLayoutCanvas,object=canvas.getObjects().find(o=>o.layoutId===row.id&&o.visible!==false);
  if(!object)return;
  // Draw the marker over the rendered frame, never in the saved Fabric scene.
  const until=performance.now()+5500;
  function paint(){
   if(performance.now()>until||activeView!=='overview'||fabricLayoutCanvas!==canvas){
    canvas.off('after:render',paint);return;
   }
   const ctx=canvas.getContext(),b=object.getBoundingRect();
   ctx.save();ctx.transform(...canvas.viewportTransform);
   ctx.lineWidth=3/canvas.getZoom();ctx.strokeStyle='#d84e1c';ctx.fillStyle='#fcb60045';
   ctx.fillRect(b.left-4,b.top-4,b.width+8,b.height+8);
   ctx.strokeRect(b.left-4,b.top-4,b.width+8,b.height+8);ctx.restore();
  }
  canvas.on('after:render',paint);canvas.requestRenderAll();
  setTimeout(()=>{canvas.off('after:render',paint);canvas.requestRenderAll()},5600);
 }
 api.renderPriorities=rows=>{
  const host=$('lobPriorities');if(!host)return;
  const data=api.priorities(rows,stationCycle),current=model();
  host.hidden=!data.total;if(host.hidden)return;
  const linkAllowed=visibleCategories().has('overview')&&!editingModule;
  const no=r=>String(r.no).padStart(2,'0');
  const card=r=>{
   const link=linkAllowed&&linkedShape(current,r.station);
   return `<div class="lob-priority${Math.abs(r.seconds-data.top[0].seconds)<.005?' is-neck':''}"><button type="button" data-priority="${r.no}" title="${esc(r.station.name)}">
    <span>${no(r)}</span><b>${esc(r.station.name)}</b><strong>${r.seconds.toLocaleString(root.ISTI18n?.language==='en'?'en-US':'vi-VN',{minimumFractionDigits:2,maximumFractionDigits:2})} s</strong>
   </button>${link?`<button type="button" data-locate="${r.no}" aria-label="Layout · ${esc(r.station.name)}">Layout ↗</button>`:''}</div>`;
  };
  host.innerHTML=`<header><b>${text('Công đoạn có chu kỳ cao nhất','Longest station cycles')}</b><small>${text('T/T trên mỗi người','T/T per operator')}</small>
    <span>${text('Đã đo','Measured')} ${data.total-data.missing.length}/${data.total}</span></header>
    ${data.top.length?`<div class="lob-priority-list">${data.top.map(card).join('')}</div>`:''}
    ${data.missing.length?`<div class="lob-missing">${text('Tạm tính · Chưa có T/T','Provisional · Missing T/T')} ${data.missing.map(r=>`<button type="button" data-priority="${r.no}" title="${esc(r.station.name)}">#${no(r)}</button>`).join('')}</div>`:''}`;
  host.querySelectorAll('[data-priority]').forEach(btn=>btn.onclick=()=>{
   const bar=$('lobChart').querySelectorAll('.lob-bar')[Number(btn.dataset.priority)-1];
   if(bar&&current===model())bar.onclick();
  });
  host.querySelectorAll('[data-locate]').forEach(btn=>btn.onclick=()=>{
   if(current!==model()||editingModule||!visibleCategories().has('overview'))return;
   const link=linkedShape(current,rows[Number(btn.dataset.locate)-1]);
   if(!link)return;
   switchView('overview');
   requestAnimationFrame(()=>requestAnimationFrame(()=>{if(current===model()&&activeView==='overview')highlight(link)}));
  });
 };
})(globalThis);

(function(root){
 if(typeof document==='undefined')return;
 const api=root.ISTOperations;
 const text=(vi,en)=>root.ISTI18n?.language==='en'?en:vi;
 const states=new WeakMap();
 api.showSaveState=(current,action)=>{
  if(!current)return;
  if(action)states.set(current,action);
  if(model()!==current)return;
  const el=$('layoutSaveBadge');if(!el)return;
  const mode=states.get(current),publication=api.publication(current._remote);
  let label='';
  if(mode==='saving')label=text('Đang lưu…','Saving…');
  else if(mode==='error')label=text('Lưu thất bại','Save failed');
  else if(hasUnsavedChanges)label=text('Chưa lưu','Unsaved');
  else if(current._remote?.equipmentSync==='live'&&publication==='pending')label=text('Đã cập nhật công đoạn · Các thay đổi khác chờ Pushlist','Station updated · Other changes pending');
  else if(current._remote?.equipmentSync==='live')label=text('Đã cập nhật bản công bố','Live version updated');
  else if(current._remote?.equipmentSync==='partial')label=text('Đã lưu · Một phần chờ Pushlist','Saved · Partially published');
  else if(publication==='pending')label=text('Đã lưu · Chưa Pushlist','Saved · Not published');
  else if(publication==='published')label=text('Đã Pushlist','Published');
  else if(mode==='saved')label=text('Đã lưu','Saved');
  el.hidden=!label;el.textContent=label;
  el.dataset.state=mode==='error'?'error':hasUnsavedChanges||publication==='pending'?'waiting':'saved';
 };
 api.workforceNotice=(note,source,observed,counts,role)=>{
  const mismatch=source&&(observed.mp!==source.mp||source.sourceTotal!=null&&source.sourceTotal!==counts.total);
  note.classList.toggle('mp-alert',!!mismatch||(!source&&!!model().sourceWorkforceError));
  if(!mismatch)return;
  const button=document.createElement('button');
  button.type='button';button.className='mp-review';button.textContent=tr('checkMp')+' ↗';
  note.append(' ',button);
  button.onclick=()=>{
   const dialog=$('mpComparison'),rows=model().processes.map((s,i)=>({s,no:i+1})).filter(({s})=>s.isActive!==false);
   const review=s=>observed.mp!==source.mp&&role(s)==='mp'&&api.reviewVision(s,source);
   const compare=rows.some(({s})=>review(s));
   const list=rows.map(({s,no})=>`<tr class="${review(s)?'mp-check':''}"><td>${no}</td><td>${esc(s.name||s.stationName||'—')}</td><td>${esc(role(s).toUpperCase())}</td><td>${Math.max(0,Number(s.mp??s.manpower)||0)}</td></tr>`).join('');
   const diff=observed.mp-source.mp;
   dialog.querySelector('section').innerHTML=`<p>${esc(model().name)} · ${esc(model().version)} · Excel #${esc(source.sourceRow)}</p>
    <div><span>${text('MP nguồn','Source MP')} <b>${esc(source.mp)}</b></span><span>${text('MP công đoạn','Station MP')} <b>${observed.mp}</b></span><span>${text('Chênh lệch','Difference')} <b>${diff>0?'+':''}${diff}</b></span></div>
    ${source.sourceTotal!=null?`<p>${text('Tổng nguồn','Source total')}: ${esc(source.sourceTotal)} · ${text('Tổng Layout','Layout total')}: ${esc(counts.total)}</p>`:''}
    ${compare?`<p class="mp-hint">${text('Kiểm tra nhóm Vision được tô vàng. Excel tính Vision vào QC, còn Layout đang tính các dòng này vào MP.','Check highlighted Vision stations. Excel counts these under QC, while the layout counts them under MP.')}</p>`:''}
    <div class="mp-table"><table><thead><tr><th>#</th><th>${text('Công đoạn','Station')}</th><th>${text('Nhóm','Role')}</th><th>${text('Người','People')}</th></tr></thead><tbody>${list}</tbody></table></div>`;
   dialog.showModal();
  };
 };
 document.addEventListener('DOMContentLoaded',()=>{
  const zone=document.querySelector('.shapes-zone'),btn=$('layoutFull');
  const active=()=>document.fullscreenElement===zone||zone.classList.contains('layout-expanded');
  const sync=()=>{
   btn.textContent=tr(active()?'exitFull':'fullView');btn.setAttribute('aria-pressed',String(active()));
   requestAnimationFrame(()=>{if(activeView==='overview'&&!layoutEditing)$('shapeFitLayout').click()});
  };
  btn.onclick=async()=>{
   if(document.fullscreenElement===zone){await document.exitFullscreen();return}
   if(!active()&&zone.requestFullscreen){
    try{await zone.requestFullscreen();return}catch{ /* use the in-page layout below */ }
   }
   zone.classList.toggle('layout-expanded');sync();
  };
  document.addEventListener('fullscreenchange',sync);
  document.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&zone.classList.contains('layout-expanded')&&!document.querySelector('dialog[open]')){
    zone.classList.remove('layout-expanded');sync();
   }
  });
  document.addEventListener('ist-language-change',()=>{
   btn.textContent=tr(active()?'exitFull':'fullView');
   api.showSaveState(model());
   if(activeView==='processes')renderLobChart();
   if(activeView==='jigs')renderJigInventory();
  });
 });
})(globalThis);
