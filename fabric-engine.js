/* Fabric.js professional canvas adapter. The application state remains the source of truth. */
let fabricLayoutCanvas=null,fabricSyncing=false;
// Layout badges count the active LOB stations when present, otherwise the
// visible people/equipment/jig symbols on the drawing. Manual values are
// persisted per Model/Version and never written into the LOB source.
function fabricTypeCounts(items){
 const doc=model(),stations=(doc.processes||[]).filter(s=>s.isActive!==false);
 const layers=new Map((doc.layoutDocument?.layers||[]).map(l=>[l.id,l]));
 const visible=(items||[]).filter(o=>o.visible!==false&&layers.get(o.layerId)?.visible!==false);
 const count=types=>visible.filter(o=>types.includes(o.type)).length;
 const role=layoutStationRole;
 const roles={leader:0,support:0,mp:0,iqc:0,oqc:0,pqc:0};
 if(stations.length){
  for(const station of stations){
   roles[role(station)]+=Math.max(0,Number(station.mp??station.manpower)||0);
  }
  // Roles that are drawn explicitly but not recorded in LOB still count.
  for(const [key,type] of [['leader','worker-leader'],['support','worker-support']]){
   if(!roles[key])roles[key]=count([type]);
  }
 }else{
  for(const person of visible){
   if(!['worker','worker-pink','worker-leader','worker-support'].includes(person.type)&&person.metadata?.factoryCategory!=='operator')continue;
   const name=layoutRoleName(person.text||person.metadata?.factoryCategory||'');
   const key=person.type==='worker-leader'||/\bLEADER\b/.test(name)?'leader'
      :person.type==='worker-support'||/\bSUPPORT\b/.test(name)?'support'
      :/\bIQC\b/.test(name)?'iqc':/\bPQC\b/.test(name)?'pqc'
      :person.type==='worker-pink'||/\bOQC\b|\bQC\b/.test(name)?'oqc':'mp';
   roles[key]++;
  }
 }
 const skills=stations.filter(s=>typeof stationSkills==='function'&&stationSkills(s).length).length;
 const skillShapes=count(['star','star-4','star-6','star-8']);
 const declaredJigs=stations.flatMap(s=>typeof getJigs==='function'?getJigs(s):s.jigs||[]);
 const jigShapeTypes=['jig-v0','jig-v3','jig-attach','jig-cclip','jig-dino','jig-test','tester-dmc','tester-wlt','tester-vswr'];
 const jigs=declaredJigs.length?declaredJigs.length:count(jigShapeTypes);
 const machines=stations.filter(s=>s.equipment||s.equipmentName||s.machineName||s.auto).length;
 const drawingMachines=count(['laser','machine-frame','machine','equipment','auto','vinyl','vision']);
 const pressJigs=declaredJigs.filter(j=>typeof jigType==='function'?jigType(j)==='press':/press/i.test(String(j.type||j.name||''))).length;
 return{
  ...roles,dkn:Math.max(skills,skillShapes),
  total:Object.values(roles).reduce((a,v)=>a+v,0),
  equipment:machines||drawingMachines||pressJigs,
  jig:jigs,
  process:stations.length||count(['process-station']),
  tables:count(['table','station'])
 };
}
const layoutSummaryKeys=['leader','dkn','support','mp','iqc','oqc','qc','pqc','total','equipment','jig'];
function resolvedLayoutSummaryCounts(auto,manual={}){
 const effective={};
 for(const key of layoutSummaryKeys){
  const override=manual[key],numeric=Number(override);
  const valid=Object.prototype.hasOwnProperty.call(manual,key)&&override!==null&&override!==''&&Number.isInteger(numeric)&&numeric>=0;
  if(key!=='total')effective[key]=valid?numeric:auto[key]||0;
 }
 effective.qc=Object.prototype.hasOwnProperty.call(manual,'qc')&&manual.qc!==null&&manual.qc!==''&&Number.isSafeInteger(Number(manual.qc))&&Number(manual.qc)>=0?Number(manual.qc):effective.iqc+effective.oqc+(Number(auto.visionLaser)||0)+(Number(auto.visionEnd)||0);
 const calculated=effective.leader+effective.support+effective.mp+effective.qc+effective.pqc;
 const raw=manual.total,number=Number(raw);
 effective.total=Object.prototype.hasOwnProperty.call(manual,'total')&&raw!==null&&raw!==''&&Number.isInteger(number)&&number>=0?number:calculated;
 return effective;
}
function layoutRoleName(s){return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase()}
function layoutStationRole(s){
  const name=layoutRoleName(s.name||s.stationName);
  if(/\bLEADER\b/.test(name))return'leader';
  if(/\bSUPPORT\b/.test(name))return'support';
  if(/\bIQC\b/.test(name))return'iqc';
  if(/\bOQC\b/.test(name))return'oqc';
  if(/\bPQC\b/.test(name))return'pqc';
  return'mp';
}
function bindLayoutSummaryCards(){
 const box=$('shapeSummaryCards');if(!box||box.dataset.bound)return;
 box.dataset.bound='true';
 box.addEventListener('change',event=>{
  const input=event.target.closest('[data-layout-summary]');
  if(!input||!canEditLayout())return;
  const value=Number(input.value);
  if(!input.value.trim()||!Number.isSafeInteger(value)||value<0||value>99999){
   renderShapeSummary(shapeArray());
   toast('Chỉ nhập số nguyên từ 0 đến 99.999.');
   return;
  }
  snapshot();
  const manual=model().layoutSummaryManual||(model().layoutSummaryManual={});
  const key=input.dataset.layoutSummary,previous=manual[key];
  manual[key]=value;
  recordAudit('Sửa số lượng Layout '+key,key,previous??'Auto',value);
  persistLocal();scheduleSave();renderShapeSummary(shapeArray());
 });
 box.addEventListener('click',event=>{
  const button=event.target.closest('[data-summary-auto]');
  if(!button||!canEditLayout())return;
  const manual=model().layoutSummaryManual||{},key=button.dataset.summaryAuto;
  if(!Object.prototype.hasOwnProperty.call(manual,key))return;
  snapshot();const previous=manual[key];delete manual[key];
  recordAudit('Khôi phục tự động Layout '+key,key,previous,'Auto');
  persistLocal();scheduleSave();renderShapeSummary(shapeArray());
 });
}
renderShapeSummary=function(items){
 const current=model();if(typeof ensureSourceWorkforce==='function')ensureSourceWorkforce(current);
 const observed=fabricTypeCounts(items),source=current.sourceWorkforce,auto={...observed,...(source||{})},manual=current.layoutSummaryManual||{};
 const counts=resolvedLayoutSummaryCounts(auto,manual);
 const qcInput=$('shapeQcCount');if(qcInput){qcInput.title='QC = IQC ('+counts.iqc+') + Vision Laser ('+(auto.visionLaser||0)+') + OQC ('+counts.oqc+'). Có thể sửa số tổng hợp, không đổi dữ liệu nhân lực LOB.';}
 const calculated=counts.leader+counts.support+counts.mp+counts.qc+counts.pqc;
 bindLayoutSummaryCards();
 let note=$('layoutWorkforceSourceNote');
 if(!note){note=document.createElement('p');note.id='layoutWorkforceSourceNote';$('shapeSummaryCards').after(note)}
 const diff=source?observed.mp-source.mp:0;
 note.textContent=source?'Nhân lực theo Excel gốc · dòng '+source.sourceRow+(diff?' · MP công đoạn '+observed.mp+' khác MP nguồn '+source.mp+' ('+(diff>0?'+':'')+diff+'). Cần đối chiếu phân bổ công đoạn.':' · MP đã khớp.')+(source.sourceTotal!==undefined&&source.sourceTotal!==counts.total?' · Total nguồn '+source.sourceTotal+' khác tổng thành phần '+counts.total+'.':''):current.sourceWorkforceError||'Đang đối chiếu bảng nhân lực Excel gốc…';
 note.style.cssText='margin:0;padding:6px 12px;font-size:11px;color:'+(diff?'#9a650a':'#55748c');
 globalThis.ISTOperations?.workforceNotice?.(note,source,observed,counts,layoutStationRole);
 globalThis.ISTOperations?.showSaveState?.(current);

 for(const key of layoutSummaryKeys){
  const input=document.querySelector('[data-layout-summary="'+key+'"]');
  const button=document.querySelector('[data-summary-auto="'+key+'"]');
  const isManual=Object.prototype.hasOwnProperty.call(manual,key);
  if(input){
   if(document.activeElement!==input)input.value=counts[key];
   input.disabled=!canEditLayout();
   input.title=(isManual?'Đã chỉnh tay. ':source?'Từ bảng nhân lực Excel gốc. ':'Tự đếm từ công đoạn/Layout. ')+(key==='total'?'Total = Leader + Support + MP + IQC + OQC + PQC; ĐKN không cộng vào Total.':key==='mp'?'MP sản xuất; QC và Leader/Support tính riêng.':'Dữ liệu từ LOB/đối tượng Layout.');
   input.classList.toggle('summary-manual',isManual);
   input.classList.toggle('summary-mismatch',key==='total'&&isManual&&counts.total!==calculated);
  }
  if(button){
   button.hidden=!canEditLayout();
   button.disabled=!isManual||!canEditLayout();
   button.textContent=isManual?'↺ Auto':'Auto';
   button.title=isManual?'Bỏ số chỉnh tay, quay lại tự đếm':'Đang tự đếm';
   button.classList.toggle('manual',isManual);
  }
 }
};
function fabricLabel(o){return String(o.text||'').trim()}
function fabricWorker(o,color='#00aeef'){const fill=o.fillColor&&o.fillColor!=='none'?o.fillColor:color,w=Math.max(32,o.width),h=Math.max(44,o.height),stroke=o.strokeColor&&o.strokeColor!=='none'?o.strokeColor:fill,line=Math.max(2.5,Math.min(w,h)*.08),cx=w/2,head=new fabric.Circle({left:cx-h*.105,top:h*.04,radius:h*.105,fill,stroke,strokeWidth:Math.max(1,line*.35)}),torso=new fabric.Polygon([{x:cx-h*.12,y:h*.3},{x:cx+h*.12,y:h*.3},{x:cx+h*.16,y:h*.64},{x:cx-h*.16,y:h*.64}],{fill,stroke,strokeWidth:Math.max(1,line*.3),strokeLineJoin:'round'}),armA=new fabric.Line([cx-h*.1,h*.35,w*.12,h*.56],{stroke,strokeWidth:line,strokeLineCap:'round'}),armB=new fabric.Line([cx+h*.1,h*.35,w*.88,h*.56],{stroke,strokeWidth:line,strokeLineCap:'round'}),legA=new fabric.Line([cx-h*.07,h*.62,w*.28,h*.94],{stroke,strokeWidth:line,strokeLineCap:'round'}),legB=new fabric.Line([cx+h*.07,h*.62,w*.72,h*.94],{stroke,strokeWidth:line,strokeLineCap:'round'});return new fabric.Group([head,torso,armA,armB,legA,legB],{left:o.x,top:o.y,angle:o.rotation||0,objectCaching:false})}
function fabricTable(o,common){const fill=o.fillColor&&o.fillColor!=='none'?o.fillColor:'#1f6687',stroke=o.strokeColor&&o.strokeColor!=='none'?o.strokeColor:'#0c415b',rect=new fabric.Rect({width:o.width,height:o.height,fill,stroke,strokeWidth:Math.max(2,+o.strokeWidth||3)}),label=fabricLabel(o);const members=[rect];if(label&&!/^(table|work table|bàn)$/i.test(label))members.push(new fabric.Textbox(label,{left:6,top:Math.max(4,o.height/2-12),width:Math.max(20,o.width-12),fontSize:o.style?.fontSize||Math.min(16,Math.max(10,o.height/4)),fontWeight:o.style?.fontWeight||'bold',textAlign:'center',fill:o.style?.textColor||'#fff',selectable:false,evented:false}));return new fabric.Group(members,{...common,fill:undefined,stroke:undefined,width:o.width,height:o.height})}
function fabricObject(o){const editable=canEdit(),inspectable=!editable&&matchMedia('(max-width: 768px), (max-height: 500px) and (max-width: 950px)').matches,common={left:o.x,top:o.y,angle:o.rotation||0,fill:o.fillColor==='none'?'transparent':o.fillColor||'#fff',stroke:o.strokeColor==='none'?'transparent':o.strokeColor||'#334',strokeWidth:+o.strokeWidth||2,opacity:o.style?.opacity==null?1:+o.style.opacity,objectCaching:false,selectable:editable,evented:editable||inspectable,hasControls:editable,transparentCorners:false,cornerColor:'#fff',cornerStrokeColor:'#0f766e',borderColor:'#0f766e',cornerSize:11,padding:2};let obj;
 if(o.type==='polyline'||o.type==='polygon')obj=new fabric.Polyline(o.points||[],{...common,fill:o.type==='polygon'?common.fill:'transparent'});
 else if(o.type==='dimension-h'||o.type==='dimension-v'){const horizontal=o.type==='dimension-h',len=horizontal?o.width:o.height,line=new fabric.Line(horizontal?[0,o.height/2,o.width,o.height/2]:[o.width/2,0,o.width/2,o.height],{stroke:common.stroke,strokeWidth:2}),a=new fabric.Triangle({width:10,height:10,fill:common.stroke,left:horizontal?0:o.width/2,top:horizontal?o.height/2:0,angle:horizontal?90:180,originX:'center',originY:'center'}),b=new fabric.Triangle({width:10,height:10,fill:common.stroke,left:horizontal?o.width:o.width/2,top:horizontal?o.height/2:o.height,angle:horizontal?270:0,originX:'center',originY:'center'}),label=new fabric.Textbox(fabricLabel(o),{left:horizontal?10:o.width/2+8,top:horizontal?0:o.height/2-10,width:horizontal?o.width-20:70,fontSize:12,fill:'#17343f',backgroundColor:'#fff',textAlign:'center'});obj=new fabric.Group([line,a,b,label],{left:o.x,top:o.y,angle:o.rotation||0})}
 else if(o.type==='fabric-path')obj=new fabric.Path(o.path||[],{...common,fill:'transparent'});
 else if(['worker','worker-pink','worker-leader','worker-support'].includes(o.type))obj=fabricWorker(o,o.type==='worker'?'#10b9de':o.type==='worker-pink'?'#d979c5':o.type==='worker-leader'?'#9b59b6':'#43a047');
 else if(o.type==='table')obj=fabricTable(o,common);
 else if(o.type==='circle')obj=new fabric.Ellipse({...common,rx:o.width/2,ry:o.height/2});
 else if(o.type==='triangle')obj=new fabric.Triangle({...common,width:o.width,height:o.height});
 else if(o.type==='line')obj=new fabric.Line([0,o.height/2,o.width,o.height/2],{...common,fill:null});
 else if(o.type==='arrow'||o.type==='block-arrow')obj=new fabric.Path(`M 0 ${o.height*.3} L ${o.width*.65} ${o.height*.3} L ${o.width*.65} 0 L ${o.width} ${o.height/2} L ${o.width*.65} ${o.height} L ${o.width*.65} ${o.height*.7} L 0 ${o.height*.7} Z`,{...common});
 else if(o.type==='star')obj=new fabric.Polygon(Array.from({length:10},(_,i)=>{const a=-Math.PI/2+i*Math.PI/5,r=i%2?o.width*.22:o.width*.48;return{x:o.width/2+Math.cos(a)*r,y:o.height/2+Math.sin(a)*r}}),{...common});
 else if(o.type==='text')obj=new fabric.IText(fabricLabel(o)||'Văn bản',{...common,fontSize:o.style?.fontSize||18,fontFamily:o.style?.fontFamily||'Arial',fontWeight:o.style?.fontWeight||'normal',fontStyle:o.style?.fontStyle||'normal',underline:!!o.style?.underline,textAlign:o.style?.textAlign||'left',fill:o.style?.textColor||common.fill,width:o.width});
 else {const radius=Math.max(0,Number(o.style?.borderRadius??(o.type==='rounded-rectangle'?10:0))||0),rect=new fabric.Rect({width:o.width,height:o.height,rx:radius,ry:radius,fill:common.fill,stroke:common.stroke,strokeWidth:common.strokeWidth,strokeDashArray:o.style?.strokeDashArray||null});const label=new fabric.Textbox(fabricLabel(o),{left:6,top:Math.max(4,o.height/2-15),width:Math.max(20,o.width-12),fontSize:o.style?.fontSize||Math.min(16,Math.max(10,o.height/4)),fontWeight:o.style?.fontWeight||'bold',fontStyle:o.style?.fontStyle||'normal',underline:!!o.style?.underline,fontFamily:o.style?.fontFamily||'Arial',textAlign:o.style?.textAlign||'center',fill:o.style?.textColor||'#17343f',selectable:false,evented:false});obj=new fabric.Group([rect,label],{...common,fill:undefined,stroke:undefined,width:o.width,height:o.height})}
 obj.layoutId=o.id;obj.layoutType=o.type;obj.layoutText=o.text||'';obj.lockMovementX=!editable||!!o.locked;obj.lockMovementY=!editable||!!o.locked;obj.lockScalingX=!editable||!!o.locked;obj.lockScalingY=!editable||!!o.locked;obj.lockRotation=!editable||!!o.locked;obj.setControlsVisibility({mt:editable,mb:editable,ml:editable,mr:editable,tl:editable,tr:editable,bl:editable,br:editable,mtr:editable});return obj}
function syncFabricObject(obj){if(fabricSyncing||!canEdit()||!obj?.layoutId)return;const row=shapeArray().find(o=>o.id===obj.layoutId);if(!row)return;const old={x:row.x,y:row.y,width:row.width,height:row.height,rotation:row.rotation};row.x=Math.max(0,Math.round(obj.left));row.y=Math.max(0,Math.round(obj.top));row.width=Math.max(8,Math.round(obj.getScaledWidth()));row.height=Math.max(8,Math.round(obj.getScaledHeight()));row.rotation=Math.round(obj.angle||0);recordAudit('Chỉnh sửa đối tượng Fabric.js',row.text||row.type,old,{x:row.x,y:row.y,width:row.width,height:row.height,rotation:row.rotation});persistLocal();scheduleSave();renderShapeSummary(shapeArray())}
function editFabricText(obj){if(!canEdit()||obj.lockMovementX)return;const row=shapeArray().find(o=>o.id===obj.layoutId);if(!row)return;if(obj.type==='i-text'){obj.enterEditing();obj.selectAll();return}const host=$('equipmentDiagram'),box=host.getBoundingClientRect(),input=document.createElement('textarea');input.className='fabric-inline-editor';input.value=row.text||'';input.style.left=(obj.left*shapeZoom-host.parentElement.scrollLeft)+'px';input.style.top=(obj.top*shapeZoom-host.parentElement.scrollTop)+'px';input.style.width=Math.max(150,obj.getScaledWidth()*shapeZoom)+'px';host.appendChild(input);const finish=save=>{if(save){row.text=input.value.trim()||row.text;recordAudit('Sửa chữ trên Fabric.js',row.type,null,row.text);persistLocal();scheduleSave()}input.remove();renderShapesCanvas()};input.onkeydown=e=>{if(e.key==='Escape')finish(false);else if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();finish(true)}};input.onblur=()=>finish(true);setTimeout(()=>{input.focus();input.select()},0)}
renderShapesCanvas=function(){if(!$('equipmentDiagram')||!window.fabric)return;ensureShapeObjects();const items=shapeArray(),scroll=document.querySelector('.shapes-canvas-scroll'),sx=scroll?.scrollLeft||0,sy=scroll?.scrollTop||0;renderShapeSummary(items);$('shapeObjectCount').textContent=`${items.length} đối tượng · Fabric.js`;
 if(fabricLayoutCanvas){fabricLayoutCanvas.dispose();fabricLayoutCanvas=null}$('equipmentDiagram').innerHTML='<canvas id="fabricLayoutSurface"></canvas>';const worldSize=model().layoutDocument?.canvas||SHAPE_CANVAS,officeHost=document.querySelector('.pro-canvas-host'),viewportWidth=Math.max(720,(officeHost?.clientWidth||1000)-84),viewportHeight=Math.max(520,Math.min(760,(officeHost?.clientHeight||650)-40));$('equipmentDiagram').style.width=viewportWidth+'px';$('equipmentDiagram').style.height=viewportHeight+'px';const world=model().layoutDocument?.canvas||SHAPE_CANVAS;fabricLayoutCanvas=new fabric.Canvas('fabricLayoutSurface',{width:viewportWidth,height:viewportHeight,selection:canEdit(),preserveObjectStacking:true,backgroundColor:'#fbfdfc',fireRightClick:true,stopContextMenu:true});fabricLayoutCanvas.setZoom(shapeZoom);fabricSyncing=true;items.forEach(o=>fabricLayoutCanvas.add(fabricObject(o)));fabricSyncing=false;fabricLayoutCanvas.on('object:moving',e=>{const canvas=model().layoutDocument?.canvas;if(!canvas?.snapGrid)return;const g=Math.max(1,(canvas.gridMeters||.5)*(canvas.pixelsPerMeter||60));e.target.set({left:Math.round(e.target.left/g)*g,top:Math.round(e.target.top/g)*g})});fabricLayoutCanvas.on('object:modified',e=>syncFabricObject(e.target));fabricLayoutCanvas.on('text:changed',e=>{const row=shapeArray().find(o=>o.id===e.target.layoutId);if(row){row.text=e.target.text;persistLocal();scheduleSave()}});fabricLayoutCanvas.on('path:created',e=>{if(fabricSyncing||!canEdit())return;const p=e.path,row={id:'shape-'+Date.now(),type:'fabric-path',path:p.path,x:p.left,y:p.top,width:p.width,height:p.height,text:'Nét vẽ',fillColor:'none',strokeColor:p.stroke||'#0f766e',strokeWidth:p.strokeWidth||2,rotation:p.angle||0};p.layoutId=row.id;p.layoutType=row.type;shapeArray().push(row);recordAudit('Vẽ nét Fabric.js','Canvas',null,{id:row.id});persistLocal();scheduleSave();renderShapeSummary(shapeArray());proSetTool('select')});fabricLayoutCanvas.on('mouse:dblclick',e=>e.target&&editFabricText(e.target));fabricLayoutCanvas.on('selection:created',e=>{shapeSelectedId=e.selected?.[0]?.layoutId||'';updateShapeProperties()});fabricLayoutCanvas.on('selection:updated',e=>{shapeSelectedId=e.selected?.[0]?.layoutId||'';updateShapeProperties()});fabricLayoutCanvas.on('selection:cleared',()=>{shapeSelectedId='';updateShapeProperties()});fabricLayoutCanvas.on('mouse:down',e=>{if(e.e.button===2&&e.target){e.e.preventDefault();const row=items.find(o=>o.id===e.target.layoutId);openStationContextMenu(e.e,{shape:row,station:stationForShape(row)})}});if(scroll){scroll.scrollLeft=sx;scroll.scrollTop=sy}$('shapeZoomReset').textContent=Math.round(shapeZoom*100)+'%';updateShapeProperties()};
applyShapeZoom=function(){renderShapesCanvas()};
setShapeZoom=function(value){shapeZoom=Math.max(.5,Math.min(1.5,Math.round(value*10)/10));renderShapesCanvas()};

setActiveShapeTool=function(tool){activeShapeTool=tool;document.querySelectorAll('#shapeToolbar [data-tool]').forEach(b=>b.classList.toggle('active',b.dataset.tool===tool));if(fabricLayoutCanvas){fabricLayoutCanvas.isDrawingMode=tool==='pen'||tool==='polyline';if(fabricLayoutCanvas.isDrawingMode){fabricLayoutCanvas.freeDrawingBrush=new fabric.PencilBrush(fabricLayoutCanvas);fabricLayoutCanvas.freeDrawingBrush.color=$('shapeStrokeInput').value;fabricLayoutCanvas.freeDrawingBrush.width=+$('shapeStrokeWidth').value||2}}toast(tool==='select'?'Đã bật con trỏ chọn':'Kéo chuột để vẽ bằng Fabric.js')}

