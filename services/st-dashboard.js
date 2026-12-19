import {applyMassRules,buildModelTimeline,buildModelMassStages} from './st-model-timeline.js';
const DAY=86400000,stamp=s=>Date.parse(s+'T00:00:00Z'),iso=t=>new Date(t).toISOString().slice(0,10);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:0}),num=v=>number.format(Number(v)||0),cash=v=>num(v)+' đ',signed=v=>(v>0?'+':'')+cash(v),tone=v=>v>0?'positive':v<0?'negative':'neutral';
const date=s=>s?String(s).slice(0,10).split('-').reverse().join('/'):'—',days=(a,b)=>Math.max(0,Math.round((stamp(b)-stamp(a))/DAY)+1);
const priceLabel=s=>s.prices?.length?s.prices.map(num).join(' / '):'Chưa xác định';

// Presentation model only: use exact ERP daily Plan, and keep the two GAP bases separate.
export function buildStDashboardModels(periods,daily,{from='',to}={}){
 const annotated=applyMassRules(periods.map(p=>({...p,model_name:p.model_name||'Chưa đối chiếu Model'}))),models=buildModelTimeline(annotated,daily,{from,to}),allStages=buildModelMassStages(annotated,daily,{from,to});
 const byModel=new Map(models.map(m=>[m.model_name,m])),byCode=new Map();
 for(const p of annotated){if(!byCode.has(p.parent_code))byCode.set(p.parent_code,[]);byCode.get(p.parent_code).push(p)}
 for(const m of models){
  const source=annotated.filter(p=>p.model_name===m.model_name),mass=source.filter(p=>p.net_price>1000&&p.start_date<=to);
  m.massStart=mass.map(p=>p.mass_start_date||p.start_date).sort()[0]||null;m.source=source;
  m.referenceBase=source.find(p=>p.parent_code===m.representativeCode&&p.mass_base_price>1000)?.mass_base_price??null;
  m.baseGap=0;m.baseUp=0;m.baseDown=0;m.baseUnknownQty=0;m.massValue=0;
  m.stages=allStages.filter(s=>s.model_name===m.model_name).map(s=>({...s,baseGap:0,baseUnknownQty:0}));
  m.massSegments=m.segments.filter(s=>m.massStart&&s.end_date>=m.massStart).map(s=>({...s,start_date:s.start_date<m.massStart?m.massStart:s.start_date,baseGap:0,massValue:0}));
 }
 for(const d of daily){
  if(d.rd_date>to||(from&&d.rd_date<from)||Number(d.net_price)<=1000)continue;
  const codePeriods=byCode.get(d.parent_code);if(!codePeriods)continue;
  const model=byModel.get(codePeriods[0].model_name);if(!model)continue;
  const p=codePeriods.find(p=>p.start_date<=d.rd_date&&p.end_date>=d.rd_date&&Number(p.net_price)===Number(d.net_price));
  const qty=Number(d.plan_qty)||0,value=Number(d.net_price)*qty,known=!!p&&!p.mixed&&Number(p.mass_base_price)>1000;
  const gap=known?(Number(d.net_price)-Number(p.mass_base_price))*qty:0;
  model.massValue+=value;
  if(known){model.baseGap+=gap;model.baseUp+=Math.max(0,gap);model.baseDown+=Math.min(0,gap)}else model.baseUnknownQty+=qty;
  const stage=model.stages.find(s=>s.start_date<=d.rd_date&&s.end_date>=d.rd_date);
  if(stage){stage.baseGap+=gap;if(!known)stage.baseUnknownQty+=qty}
  const segment=model.massSegments.find(s=>s.start_date<=d.rd_date&&s.end_date>=d.rd_date);
  if(segment){segment.baseGap+=gap;segment.massValue+=value}
 }
 for(const m of models){m.latestStage=m.stages.at(-1)||null;m.latestGap=m.latestStage?.gap||0}
 return models;
}
export function stDashboardCards(models,{modelDetail=false}={}){
 const sum=key=>models.reduce((n,m)=>n+Number(m[key]||0),0),base=sum('baseGap'),latest=sum('latestGap'),unknown=sum('baseUnknownQty');
 if(!models.length)return '<div class="stdash-empty">Không có dữ liệu trong bộ lọc đã chọn.</div>';
 if(!modelDetail){
  const unresolved=sum('unknownQty'),note=unresolved?num(unresolved)+' EA chưa xác định GAP · Chỉ cộng phần đã đối chiếu':'Theo Plan ERP trong kỳ đã chọn';
  return `<article class="stdash-money-card stdash-gap-increase"><span>GAP tăng</span><strong class="positive">${signed(sum('up'))}</strong><small>Giá tăng so với lần trước × Plan giai đoạn</small></article><article class="stdash-money-card stdash-gap-decrease"><span>GAP giảm</span><strong class="negative">${signed(sum('down'))}</strong><small>Giá giảm so với lần trước × Plan giai đoạn</small></article><article class="stdash-money-card stdash-gap-net"><span>GAP ròng</span><strong class="${tone(sum('gap'))}">${signed(sum('gap'))}${unresolved?' *':''}</strong><small>${note}</small></article>`;
 }

 return `<article class="stdash-money-card"><span>GAP so giá khởi điểm mass</span><strong class="${tone(base)}">${signed(base)}${unknown?' *':''}</strong><small>${unknown?num(unknown)+' EA chưa xác định GAP · Chỉ cộng phần đã đối chiếu':'Giá trị tăng thêm theo Plan trong kỳ'}</small><div class="stdash-money-breakdown"><span class="positive">Tăng ${cash(sum('baseUp'))}</span><span class="negative">Giảm ${cash(sum('baseDown'))}</span></div></article><article class="stdash-money-card"><span>GAP giai đoạn mới nhất</span><strong class="${tone(latest)}">${signed(latest)}${models.some(m=>m.latestStage?.unknownQty)?' *':''}</strong><small>So với giá liền trước của từng Parent Code</small></article><article class="stdash-money-card"><span>Plan sản xuất mass</span><strong>${num(sum('massQty'))} <em>EA</em></strong><small>${models.length} Model · Chỉ tính giá &gt;1.000 đ</small></article>`;
}
function spark(m){const prices=m.massSegments.map(s=>s.currentPrice).filter(p=>p!=null),lo=Math.min(...prices),hi=Math.max(...prices),pts=prices.map((p,i)=>`${i*90/Math.max(1,prices.length-1)},${hi===lo?12:22-(p-lo)/(hi-lo)*20}`);if(pts.length===1)pts.push('90,12');return `<svg class="stdash-spark" viewBox="0 0 90 26" aria-label="Xu hướng giá đại diện"><polyline points="${pts.join(' ')}" fill="none" stroke="#5585d4" stroke-width="2"/></svg>`}
function timelineHtml(models,to){
 if(!models.length)return '<div class="stdash-empty">Không có Model trong bộ lọc.</div>';
 const starts=models.map(m=>m.massStart?m.massSegments[0]?.start_date:null).filter(Boolean),start=starts.sort()[0]||to,span=Math.max(1,days(start,to)),pos=d=>(stamp(d)-stamp(start))/DAY/span*100;
 const ticks=Array.from({length:5},(_,i)=>date(iso(stamp(start)+(span-1)*DAY*i/4)));
 return `<div class="stdash-timeline-scroll"><div class="stdash-timeline-inner"><div class="stdash-axis"><span>MODEL / GAP SO GIÁ MASS</span><div>${ticks.map((d,i)=>`<span style="left:${i*25}%;transform:translateX(${i===0?'0':i===4?'-100':'-50'}%)">${d}</span>`).join('')}</div><span>GIÁ ĐẠI DIỆN CUỐI KỲ</span></div>${models.map((m,mi)=>`<div class="stdash-model-row"><div><button class="stdash-model-link" data-dashboard-model="${mi}" type="button">${esc(m.model_name)}</button><small>${num(m.massQty)} EA mass trong kỳ</small><b class="stdash-row-gap ${tone(m.baseGap)}">${m.massStart?signed(m.baseGap)+(m.baseUnknownQty?' *':''):'Chưa mass'}</b></div><div class="stdash-track">${[0,25,50,75,100].map(v=>`<i style="left:${v}%"></i>`).join('')}${m.massSegments.length?m.massSegments.map((s,si)=>{
 const width=days(s.start_date,s.end_date)/span*100,previous=m.massSegments[si-1]?.currentPrice,kind=s.phase==='development'||s.phase==='below-threshold'?'development':s.priceUnknown?'review':previous==null?'origin':s.currentPrice>previous?'up':s.currentPrice<previous?'down':'origin',label=`${m.model_name} · ${date(s.start_date)} – ${date(s.end_date)} · Giá đại diện ${s.currentPrice==null?'chưa xác định':cash(s.currentPrice)} · Plan mass ${num(s.massQty)} EA · GAP so giá mass ${signed(s.baseGap)}`;
 return `<button type="button" data-dashboard-segment="${mi}:${si}" class="stdash-segment ${kind}" style="left:${pos(s.start_date)}%;width:calc(${Math.max(.2,width)}% - 2px)" title="${esc(label)}" aria-label="${esc(label)}">${width>10?`<b>${s.currentPrice==null?'Chưa rõ giá':num(s.currentPrice)} <em>đ</em></b><small>${num(s.massQty)} EA</small>`:''}</button>`;
 }).join(''):'<span class="stdash-no-mass">Chưa có giá khởi điểm mass</span>'}</div><div class="stdash-current"><b>${m.currentPrice==null?'Chưa rõ giá':cash(m.currentPrice)}</b><small>${esc(m.phase==='development'?'Phát triển':m.massStart?'Mass từ '+date(m.massStart):'Trước mass')}</small><button type="button" data-dashboard-model="${mi}">Xem chi tiết</button></div></div>`).join('')}</div></div><div class="stdash-legend"><span><i class="origin"></i>Khởi điểm / không đổi</span><span><i class="up"></i>Giá tăng so lần trước</span><span><i class="down"></i>Giá giảm so lần trước</span><span><i class="review"></i>Chưa rõ giá</span><span>Chọn đoạn để xem Plan và GAP từng giai đoạn</span></div>`;
}
function summaryHtml(models){return `<div class="stdash-table-scroll"><table class="stdash-table"><thead><tr><th>Model / Bắt đầu mass</th><th>Giá mass / cuối kỳ<small>đ/EA · mã đại diện</small></th><th>Plan mass<small>EA · trong kỳ</small></th><th>Thành tiền mass<small>đ</small></th><th>GAP so giá mass<small>đ</small></th><th>GAP đoạn mới nhất<small>đ · so giá liền trước</small></th><th>Xu hướng giá</th></tr></thead><tbody>${models.map((m,i)=>`<tr data-dashboard-model="${i}" class="stdash-clickable"><td><button type="button" class="stdash-model-link" data-dashboard-model="${i}">${esc(m.model_name)}<small>${date(m.massStart)} · ${m.codeCount} Parent Code</small></button></td><td><span class="stdash-old">${m.referenceBase==null?'—':num(m.referenceBase)}</span><span class="stdash-divider">/</span><b>${m.currentPrice==null?'—':num(m.currentPrice)}</b></td><td>${num(m.massQty)}</td><td>${num(m.massValue)}</td><td><span class="stdash-net ${tone(m.baseGap)}">${num(m.baseGap)}${m.baseUnknownQty?' *':''}</span></td><td class="${tone(m.latestGap)}">${num(m.latestGap)}${m.latestStage?.unknownQty?' *':''}</td><td>${spark(m)}</td></tr>`).join('')}</tbody></table></div>`}
function stageInspector(m,index){const s=m.stages[index];if(!s)return '<p>Chưa có giai đoạn mass. Plan trước mass nằm trong chi tiết Parent Code.</p>';return `<span class="stdash-eyebrow">GIAI ĐOẠN ĐANG XEM</span><h3>${priceLabel(s)} <em>đ/EA</em></h3><p>${date(s.start_date)} – ${date(s.end_date)} · ${days(s.start_date,s.end_date)} ngày</p><dl>${[['Plan giai đoạn',num(s.qty)+' EA'],['Plan lũy kế từ mass',num(s.cumulativeQty)+' EA'],['Thành tiền',cash(s.value)],['GAP so giá mass',signed(s.baseGap)+(s.baseUnknownQty?' *':''),tone(s.baseGap)],['GAP so lần trước',signed(s.gap)+(s.unknownQty?' *':''),tone(s.gap)]].map(([a,b,c])=>`<div><dt>${a}</dt><dd class="${c||''}">${b}</dd></div>`).join('')}</dl><div class="stdash-explain">GAP mass so với giá khởi điểm của từng mã. GAP lần trước so với giá liền trước. Hai chỉ số là hai cách so sánh riêng.</div>`}
function stageChart(m,index){
 if(!m.stages.length)return '<p class="stdash-empty">Chưa có giá mass trong kỳ này.</p>';
 const rows=m.stages,start=rows[0].start_date,end=rows.at(-1).end_date,total=Math.max(1,days(start,end)),x=d=>65+(stamp(d)-stamp(start))/DAY/total*780;
 const prices=rows.map(s=>m.source.find(p=>p.parent_code===m.representativeCode&&p.start_date<=s.end_date&&p.end_date>=s.end_date&&!p.mixed)?.net_price??null),valid=prices.filter(p=>p!=null),lo=Math.min(...valid),hi=Math.max(...valid),y=p=>132-(p-lo)/Math.max(1,hi-lo)*62;
 let path='',last=null;rows.forEach((s,i)=>{const p=prices[i];if(p==null){last=null;return}const left=x(s.start_date),right=x(iso(stamp(s.end_date)+DAY));path+=(last==null?`M ${left} ${y(p)}`:` L ${left} ${y(last)} L ${left} ${y(p)}`)+` L ${right} ${y(p)}`;last=p});
 const selected=rows[index],highlight=selected?`<rect x="${x(selected.start_date)}" y="40" width="${Math.max(1,days(selected.start_date,selected.end_date)/total*780)}" height="165" fill="#eaf1ff"/>`:'';
 return `<div class="stdash-chart"><svg viewBox="0 0 900 245" role="img" aria-label="Hành trình giá đại diện và Plan giai đoạn của ${esc(m.model_name)}">${highlight}<text x="65" y="25" fill="#71859e" font-size="13">Đơn giá đại diện · đ/EA</text><line x1="65" y1="132" x2="845" y2="132" stroke="#dde6f2" stroke-dasharray="4 4"/><path d="${path}" fill="none" stroke="#2563eb" stroke-width="3"/><text x="65" y="169" fill="#71859e" font-size="13">Plan giai đoạn · EA</text>${rows.map((s,i)=>{const left=x(s.start_date),width=days(s.start_date,s.end_date)/total*780-2,mid=left+Math.max(0,width)/2;return `<rect x="${left}" y="179" width="${Math.max(1,width)}" height="13" rx="3" fill="${i===index?'#5385db':'#c1d3ed'}"/>${width>68?`<text x="${mid}" y="214" text-anchor="middle" fill="#58708f" font-size="13">${num(s.qty)}</text>`:''}${prices[i]!=null&&width>76?`<text x="${mid}" y="${y(prices[i])-16}" text-anchor="middle" fill="#204472" font-size="15" font-weight="700">${num(prices[i])}</text>`:''}`}).join('')}<text x="65" y="242" fill="#6c829c" font-size="13">${date(start)}</text><text x="845" y="242" text-anchor="end" fill="#6c829c" font-size="13">${date(end)}</text></svg><div class="stdash-stage-buttons" aria-label="Chọn giai đoạn">${rows.map((s,i)=>`<button type="button" data-dashboard-stage="${i}" aria-pressed="${i===index}">${date(s.start_date)}</button>`).join('')}</div></div>`;
}
function stageTable(m,index){return `<section class="stdash-surface"><div class="stdash-panel-head"><div><h3>Đối chiếu từng giai đoạn mass</h3><p>Plan lũy kế tính từ khởi điểm mass; các cột giai đoạn theo bộ lọc ngày.</p></div></div><div class="stdash-table-scroll"><table class="stdash-table"><thead><tr><th>Thời gian áp dụng</th><th>Đơn giá<small>đ/EA · các mã trong Model</small></th><th>Plan đoạn<small>EA</small></th><th>Plan lũy kế<small>EA · từ mass</small></th><th>Thành tiền<small>đ</small></th><th>GAP so giá mass<small>đ</small></th><th>GAP so lần trước<small>đ</small></th></tr></thead><tbody>${m.stages.map((s,i)=>`<tr class="${i===index?'stdash-stage-selected':''}"><td><button type="button" class="stdash-stage-date" data-dashboard-stage="${i}">${date(s.start_date)} – ${date(s.end_date)}</button><small>${days(s.start_date,s.end_date)} ngày</small></td><td title="${esc(priceLabel(s))}">${s.prices.length>2?num(s.prices[0])+' – '+num(s.prices.at(-1)):priceLabel(s)}</td><td>${num(s.qty)}</td><td class="stdash-cumulative">${num(s.cumulativeQty)}</td><td>${num(s.value)}</td><td class="${tone(s.baseGap)}">${num(s.baseGap)}${s.baseUnknownQty?' *':''}</td><td class="${tone(s.gap)}">${num(s.gap)}${s.unknownQty?' *':''}</td></tr>`).join('')}</tbody></table></div></section>`}
function parentCodes(m){const grouped=new Map();for(const p of m.details){const c=grouped.get(p.parent_code)||{code:p.parent_code,below:0,development:0,mass:0,gap:0,latest:p,unknown:0};if(p.net_price<1000)c.below+=p.plan_qty;else if(p.net_price===1000)c.development+=p.plan_qty;else c.mass+=p.plan_qty;if(p.gap_value!=null)c.gap+=p.gap_value;else if(p.net_price>1000)c.unknown+=p.plan_qty;if(p.start_date>c.latest.start_date)c.latest=p;grouped.set(p.parent_code,c)}return `<details class="stdash-parent-codes"><summary>Parent Code &amp; Plan trước mass · ${grouped.size} mã</summary><div class="stdash-table-scroll"><table class="stdash-table"><thead><tr><th>Parent Code</th><th>Giá cuối kỳ<small>đ/EA</small></th><th>Plan &lt;1.000 đ<small>EA</small></th><th>Plan =1.000 đ<small>EA</small></th><th>Plan mass<small>EA</small></th><th>GAP so lần trước<small>đ · tổng trong kỳ</small></th></tr></thead><tbody>${[...grouped.values()].map(c=>`<tr><td><button type="button" class="stdash-model-link" data-dashboard-code="${esc(c.code)}">${esc(c.code)}</button>${c.code===m.representativeCode?'<small>Mã đại diện biểu đồ</small>':''}</td><td>${num(c.latest.net_price)}</td><td>${num(c.below)}</td><td>${num(c.development)}</td><td>${num(c.mass)}</td><td class="${tone(c.gap)}">${num(c.gap)}${c.unknown?' *':''}</td></tr>`).join('')}</tbody></table></div></details>`}
export function createStDashboard({document:doc=globalThis.document,onCode=()=>{}}={}){
 const $=id=>doc.getElementById(id);let models=[],current=null,stageIndex=0;
 const dialog=()=> $('stDashboardDialog');
 function bind(root){root.querySelectorAll('[data-dashboard-model]').forEach(b=>b.onclick=e=>{e.stopPropagation();openModel(Number(b.dataset.dashboardModel))});root.querySelectorAll('[data-dashboard-segment]').forEach(b=>b.onclick=()=>{const [mi,si]=b.dataset.dashboardSegment.split(':').map(Number),m=models[mi],s=m.massSegments[si];openModel(mi,m.stages.findIndex(p=>p.start_date<=s.end_date&&p.end_date>=s.end_date))});}
 function renderModal(){
  if(!current)return;const m=current,body=$('stDashboardDialogContent');$('stDashboardDialogTitle').textContent=m.model_name;
  body.innerHTML=`<div class="stdash-money-cards">${stDashboardCards([m],{modelDetail:true})}</div><div class="stdash-model-workspace"><section class="stdash-surface"><div class="stdash-panel-head"><div><h3>Hành trình giá · ${esc(m.model_name)}</h3><p>Giá biểu đồ: mã đại diện. Plan và GAP: tổng theo từng Parent Code.</p></div></div>${stageChart(m,stageIndex)}</section><aside class="stdash-surface stdash-inspector">${stageInspector(m,stageIndex)}</aside></div>${stageTable(m,stageIndex)}${parentCodes(m)}${m.baseUnknownQty||m.unknownQty?'<p class="stdash-data-note">* Một phần Plan chưa đủ dữ liệu để tính GAP. Phần chưa xác định không được quy thành 0.</p>':''}`;
  body.querySelectorAll('[data-dashboard-stage]').forEach(b=>b.onclick=()=>{stageIndex=Number(b.dataset.dashboardStage);renderModal()});
  body.querySelectorAll('[data-dashboard-code]').forEach(b=>b.onclick=()=>{const code=b.dataset.dashboardCode,panel=$('stDashboardCodePanel');panel.hidden=false;panel.open=true;onCode(code,m.model_name);panel.scrollIntoView({behavior:'smooth',block:'start'})});
 }
 function openModel(index,stage=null){current=models[index];if(!current)return;stageIndex=stage==null?Math.max(0,current.stages.length-1):Math.max(0,stage);const codePanel=$('stDashboardCodePanel');if(codePanel){codePanel.open=false;codePanel.hidden=true}renderModal();const d=dialog();if(!d.open)d.showModal();d.querySelector('[data-dashboard-close]').focus();}
 let context;
 function updateMetrics(metrics,key){
  if(context)renderBusiness(doc,models,context,metrics,key,openModel,onCode);
 }
 function render({periods,daily,filters,coverageText='',model='all',metrics=[],key=String,period='month'}){
  if(dialog()?.open)dialog().close();current=null;models=buildStDashboardModels(periods,daily,filters).filter(m=>model==='all'||m.model_name===model);
  $('stDashboardTotals').innerHTML=stDashboardCards(models);
  $('stErpModelTimeline').innerHTML=timelineHtml(models,filters.to);$('stErpModelSummary').innerHTML=models.length?summaryHtml(models):'<p class="stdash-empty">Không có Model trong bộ lọc.</p>';
  const coverage=$('stDashboardCoverage');coverage.textContent=coverageText;coverage.hidden=!coverageText;coverage.classList.toggle('incomplete',/chưa|Còn/.test(coverageText));
  context={daily,filters,period};updateMetrics(metrics,key);
  bind($('stErpModelTimeline'));bind($('stErpModelSummary'));
  const d=dialog();d.querySelector('[data-dashboard-close]').onclick=()=>d.close();d.onclick=e=>{if(e.target===d)d.close()};
 }
 return {render,openModel,updateMetrics};
}

export function displayUph(value){
 return value>0?num(value):'—';
}
export function scenarioUph(input,original,edited=false){
 return !edited&&original>0&&Number(input)===Math.round(original)?original:Number(input);
}
export function businessRows(models,metrics,key=String){
 const lob=new Map(metrics.map(m=>[key(m.model_name),m]));
 return models.map((m,i)=>{
  const l=lob.get(key(m.model_name)),mp=Number(l?.direct_mp)||0,uph=Number(l?.uph)||0;
  const qty=m.massQty,value=m.massValue,price=qty?value/qty:null;
  const hours=mp>0&&uph>0&&qty>0?qty*mp/uph:0;
  return {m,i,mp,uph,qty,value,price,hours,rate:hours?value/hours:null};
 }).sort((a,b)=>b.value-a.value);
}
function renderBusiness(doc,models,{daily,filters,period},metrics,key,openModel,onCode){
 const [home,rank,sim,voc]=['home','rank','sim','voc'].map(k=>doc.getElementById('biz-'+k));
 if(!home?.ownerDocument)return;
 const rows=businessRows(models,metrics,key),sum=f=>rows.reduce((n,r)=>n+f(r),0);
 const total=sum(r=>r.value),hours=sum(r=>r.hours),unknown=sum(r=>r.m.baseUnknownQty);
 const percent=n=>total?(100*n/total).toLocaleString('vi-VN',{maximumFractionDigits:1})+'%':'—';
 const card=(l,v,h)=>`<article><span>${l}</span><strong>${v}</strong><small>${h}</small><button type="button" aria-haspopup="dialog" aria-label="Giải thích ${l}">ⓘ</button></article>`;
 const cards=card('Doanh thu kế hoạch',cash(total),num(sum(r=>r.qty))+' EA · Giá > 1.000 đ')+
 card('Chênh lệch so giá gốc',signed(sum(r=>r.m.baseGap)),unknown?num(unknown)+' EA chưa xác định GAP':'So với giá sản xuất hàng loạt đầu tiên')+
 card('Doanh thu/người/giờ',hours?cash(sum(r=>r.hours?r.value:0)/hours):'—',rows.filter(r=>r.hours).length+'/'+rows.length+' model có Plan và đủ LOB')+
 card('Model đóng góp cao nhất',total?esc(rows[0].m.model_name):'—',total?percent(rows[0].value)+' doanh thu · '+cash(rows[0].value):'Chưa có kế hoạch');
 const byDay=period==='month'&&filters.from&&filters.from.slice(0,7)===filters.to.slice(0,7);
 const codes=new Set(models.flatMap(m=>m.source.map(p=>p.parent_code))),series=new Map();
 for(const d of daily){
  const t=d.rd_date;
  if(!codes.has(d.parent_code)||t<filters.from||t>filters.to||!(+d.net_price>1000))continue;
  const label=byDay?t:period==='year'?t.slice(0,4):period==='quarter'?t.slice(0,4)+' Q'+Math.ceil(+t.slice(5,7)/3):t.slice(0,7);
  series.set(label,(series.get(label)||0)+d.net_price*d.plan_qty);
 }
 const data=[...series].sort(([a],[b])=>a.localeCompare(b)),peak=Math.max(1,...series.values());
 const labelFor=t=>byDay?t.slice(8)+'/'+t.slice(5,7):t.length===7?t.slice(5)+'/'+t.slice(2,4):t;
 const millions=v=>v>0&&v<100000?'<0,1':(v/1e6).toLocaleString('vi-VN',{maximumFractionDigits:1});
 const chart=data.length?`<div class="st-columns" tabindex="0" aria-label="Doanh thu theo kỳ, triệu đồng">${data.map(([t,v])=>`<div title="${esc(t)} · ${cash(v)}"><div><i class="${v===peak?'peak':''}" style="height:${Math.max(0,100*v/peak)}%"><b>${esc(millions(v))}</b></i></div><span>${esc(labelFor(t))}</span></div>`).join('')}</div>`:'Chưa có dữ liệu trong kỳ.';
 const movement=rows.filter(r=>r.m.baseGap!==0);
 const gapSummary=[['Tăng',1],['Giảm',-1]].map(([label,sign])=>{
  const group=movement.filter(r=>sign*r.m.baseGap>0);
  return `<div><span>${label} · ${group.length} model</span><b class="${sign>0?'positive':'negative'}">${signed(group.reduce((s,r)=>s+r.m.baseGap,0))}</b></div>`;
 }).join('');
 const top=[...movement].sort((a,b)=>Math.abs(b.m.baseGap)-Math.abs(a.m.baseGap)).slice(0,6);
 const bars=top.map(({m,i})=>`<button type="button" class="biz-bar" data-open="${i}"><span>${esc(m.model_name)}</span><i><b style="width:${100*Math.abs(m.baseGap)/Math.max(1,Math.abs(top[0].m.baseGap))}%;background:${m.baseGap<0?'#dc4963':'#099b82'}"></b></i><strong class="${tone(m.baseGap)}">${signed(m.baseGap)}</strong></button>`).join('');
 const table=(head,body)=>`<div class="stdash-table-scroll"><table class="stdash-table"><thead><tr>${head.map(h=>'<th>'+h+'</th>').join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
 const line=a=>'<tr>'+a.map(v=>'<td>'+v+'</td>').join('')+'</tr>';
 const btn=(i,v)=>`<button type="button" data-open="${i}">${esc(v)} ↗</button>`;
 function performance(list){
  return '<article class="biz-list"><div class="biz-list-head"><h3>Hiệu quả từng model · '+list.length+'</h3><select aria-label="Sắp xếp model"><option value="value">Doanh thu cao nhất</option><option value="rate">DT/người/giờ cao nhất</option><option value="loss">GAP thấp nhất</option><option value="gain">GAP cao nhất</option><option value="name">Tên model A–Z</option></select></div><p>Chọn model để xem hành trình giá. UPH là số sản phẩm mỗi giờ. Bảng hiển thị số tròn, giờ công tính theo định mức gốc.</p>'+(!list.length?'<p>Không có dữ liệu. Hãy thử xóa lọc hoặc đổi kỳ.</p>':'')+
  table(['Model','Kế hoạch (EA)','Giá TB/EA','Doanh thu kế hoạch','Tỷ trọng','Người SX + QC','UPH (SP/giờ)','DT/người/giờ','So giá gốc'],list.map(({m,i,qty,price,value,mp,uph,rate})=>line([btn(i,m.model_name),num(qty),price==null?'—':cash(price),cash(value),`<span class="biz-share">${percent(value)}<i style="width:${total?Math.max(0,Math.min(100,value*100/total)):0}%"></i></span>`,mp||'—',displayUph(uph),rate==null?'—':cash(rate),`<b class="${tone(m.baseGap)}">${signed(m.baseGap)}${m.baseUnknownQty?' *':''}</b>`])).join(''))+(unknown?'<p>* Chỉ cộng phần GAP đã xác định.</p>':'')+'</article>';
 }
 home.innerHTML=`<div class="biz-cards">${cards}</div><div class="biz-pair"><article class="biz-trend"><h3>Doanh thu kế hoạch</h3><p>Triệu đồng · ${byDay?'Theo ngày':period==='quarter'?'Theo quý':period==='year'?'Theo năm':'Theo tháng'} · Chỉ hiển thị kỳ có dữ liệu</p>${chart}<details><summary>Xem số tiền từng kỳ</summary>${table(["Kỳ","Doanh thu kế hoạch"],data.map(([t,v])=>line([esc(t),cash(v)])).join(""))}</details></article><article><h3>Chênh lệch so giá gốc</h3><div class="st-net">${gapSummary}</div><p>Các model biến động nhiều nhất theo số tiền · Chọn để xem chi tiết</p>${bars||'Chưa ghi nhận chênh lệch.'}</article></div>${performance(rows)}`;
 const popup=doc.createElement('dialog');
 popup.className='biz-explain';popup.setAttribute('aria-labelledby','bizTitle');
 home.append(popup);
 popup.onclick=e=>{if(e.target===popup)popup.close()};
 const periodText=date(filters.from)+' – '+date(filters.to);
 const headings=['Doanh thu theo kế hoạch','Tăng, giảm so với giá Mass đầu tiên','Doanh thu trên mỗi giờ công','Tỷ trọng doanh thu theo model'];
 const explanations=[
  'Nếu sản xuất đủ kế hoạch, giá trị gia công là bao nhiêu? Cộng sản lượng kế hoạch × đơn giá áp dụng của từng mã, từng ngày. Chỉ tính đơn giá trên 1.000 đ/sản phẩm. Đây là giá trị dự kiến, chưa trừ chi phí.',
  'Mass là giai đoạn sản xuất hàng loạt. Giá Mass gốc là đơn giá đầu tiên trên 1.000 đ của từng mã trong lịch sử ERP. GAP cho biết với cùng sản lượng kế hoạch, doanh thu tăng hay giảm bao nhiêu nếu so với việc giữ nguyên giá gốc.',
  'Một người tạo ra bao nhiêu doanh thu trong một giờ theo định mức? Lấy tổng doanh thu kế hoạch của các model đủ dữ liệu chia cho tổng giờ công chuẩn. Giờ công = sản lượng kế hoạch × số người sản xuất và QC ÷ sản lượng mỗi giờ. Dùng định mức LOB đã công bố. Đây không phải tiền lương.',
  'Model nào đóng góp nhiều nhất? Tỷ trọng = doanh thu kế hoạch của model ÷ tổng doanh thu kế hoạch trong bộ lọc × 100%. Tỷ trọng càng cao, tổng doanh thu càng phụ thuộc vào model đó.'
 ];
 home.querySelectorAll('.biz-cards button').forEach((button,k)=>button.onclick=()=>{
  const list=[...rows];
  if(k===1)list.sort((a,b)=>Math.abs(b.m.baseGap)-Math.abs(a.m.baseGap));
  if(k===2)list.sort((a,b)=>(b.rate??-1)-(a.rate??-1));
  const headers=[['Model','Sản lượng','Giá bình quân','Doanh thu'],['Model','Tăng','Giảm','Chênh lệch ròng','Chưa tính (EA)'],['Model','Người','UPH (SP/giờ)','Giờ công','Đồng/giờ công'],['Model','Doanh thu','Tỷ trọng']][k];
  const detail=list.map(({m,i,qty,value,price,mp,uph,hours,rate})=>line([btn(i,m.model_name),...[
   [num(qty),price==null?'—':cash(price),cash(value)],
   [signed(m.baseUp),signed(m.baseDown),m.baseUnknownQty&&m.baseUnknownQty===qty?'—':signed(m.baseGap),num(m.baseUnknownQty)],
   [mp||'—',displayUph(uph),hours?num(hours):'—',rate==null?'—':cash(rate)],
   [cash(value),percent(value)]
  ][k]])).join('');
  let extra='';
  if(k===1){
   const map=new Map(models.flatMap(m=>m.source.map(p=>[p.parent_code,m])));
   const example=daily.find(d=>{
    const m=map.get(d.parent_code);
    if(!m||d.rd_date<filters.from||d.rd_date>filters.to||!(d.net_price>1000&&d.plan_qty>0))return false;
    return m.source.some(p=>p.parent_code===d.parent_code&&p.start_date<=d.rd_date&&p.end_date>=d.rd_date&&!p.mixed&&+p.net_price===+d.net_price&&p.mass_base_price>1000&&+p.net_price!==+p.mass_base_price);
   });
   extra='<div class="biz-math"><b>GAP = (Giá áp dụng − Giá Mass gốc) × Sản lượng kế hoạch</b><p>Cộng theo từng mã và từng ngày. Khác với tab Phân tích GAP, ở đây mốc so sánh luôn là giá Mass gốc.</p>';
   if(example){
    const d=example,m=map.get(d.parent_code),base=m.source.find(p=>p.parent_code===d.parent_code&&p.mass_base_price>1000).mass_base_price;
    extra+=`<p>Ví dụ ngày ${date(d.rd_date)} · ${esc(m.model_name)} · ${esc(d.parent_code)}</p>(${cash(d.net_price)} − ${cash(base)}) × ${num(d.plan_qty)} sản phẩm = <b>${signed((d.net_price-base)*d.plan_qty)}</b>`;
   }
   extra+=`</div><p>Tổng tăng <b class="positive">${signed(sum(r=>r.m.baseUp))}</b> · Tổng giảm <b class="negative">${signed(sum(r=>r.m.baseDown))}</b></p>`;
   if(unknown)extra+='<p class="biz-warn">'+num(unknown)+' sản phẩm chưa tính vào GAP vì chưa xác định được giá gốc hoặc chưa đối chiếu được một mức giá duy nhất. Xem cột cuối để kiểm tra theo model.</p>';
  }
  popup.innerHTML=`<div><header><h3 id="bizTitle">${headings[k]}</h3><button type="button" aria-label="Đóng giải thích">Đóng ×</button></header><p>${periodText} · ${rows.length} model</p><strong class="biz-total">${esc(button.closest('article').querySelector('strong').textContent)+(k===3&&total?' · '+percent(rows[0].value):'')}</strong><p>${explanations[k]}</p>${extra}<p>Chọn model để xem lịch sử giá và từng mã.</p>${table(headers,detail)}</div>`;
  popup.querySelector('header button').onclick=()=>popup.close();
  popup.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>{popup.close();openModel(+b.dataset.open)});
  popup.showModal();popup.scrollTop=0;
 });
 rank.innerHTML=performance([...rows].sort((a,b)=>(b.rate??-1)-(a.rate??-1)));
 for(const panel of [home,rank]){
  const selector=panel.querySelector('.biz-list select'),body=panel.querySelector('.biz-list tbody');
  selector.value=panel===rank?'rate':'value';
  const headings=[...panel.querySelectorAll('th')].map(h=>h.textContent);
  const items=[...body.rows].map(tr=>{
   [...tr.cells].forEach((cell,i)=>cell.dataset.label=headings[i]);
   return {tr,row:rows.find(r=>r.i===Number(tr.querySelector('button').dataset.open))};
  });
  selector.onchange=()=>{
   const by=selector.value;
   items.sort(({row:a},{row:b})=>by==='name'?a.m.model_name.localeCompare(b.m.model_name,'vi',{numeric:true}):by==='loss'?a.m.baseGap-b.m.baseGap:by==='gain'?b.m.baseGap-a.m.baseGap:(b[by]??-1)-(a[by]??-1));
   body.append(...items.map(x=>x.tr));
  };
 }
 voc.innerHTML='<article><h3>VOC theo Parent Code</h3><p>Chọn mã để xem hoặc ghi lý do tại từng mốc giá theo quyền hiện có.</p>'+table(['Model','Parent Code','Ngày áp dụng','Đơn giá'],rows.map(({m,i})=>{
  const latest=new Map();
  for(const p of m.source)if(p.start_date<=filters.to&&p.end_date>=filters.from&&(!latest.has(p.parent_code)||latest.get(p.parent_code).start_date<p.start_date))latest.set(p.parent_code,p);
  return [...latest.values()].map(p=>line([esc(m.model_name),`<button type="button" data-open="${i}" data-code="${esc(p.parent_code)}">${esc(p.parent_code)} ↗</button>`,date(p.start_date),cash(p.net_price)])).join('');
 }).join(''))+'</article>';
 for(const el of [home,rank,voc])el.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>{
  openModel(+b.dataset.open);
  if(b.dataset.code){
   const panel=doc.getElementById('stDashboardCodePanel');
   panel.hidden=false;panel.open=true;onCode(b.dataset.code,models[+b.dataset.open].model_name);panel.scrollIntoView();
  }
 });
 const valid=rows.filter(r=>r.price>0);
 sim.innerHTML='<article><h3>Nếu thay đổi giá hoặc nhân lực, kết quả sẽ ra sao?</h3><p>Chọn model rồi nhập thử phương án mới. UPH gốc hiển thị số tròn, phép tính giữ định mức gốc khi chưa nhập lại UPH. Biểu đồ so sánh với kế hoạch trong kỳ '+periodText+'. Số liệu thử không lưu vào ERP.</p>'+(valid.length?'<label>Model<select aria-label="Model tính thử">'+valid.map(r=>`<option>${esc(r.m.model_name)}</option>`).join('')+'</select></label><div class="biz-form"></div><div class="biz-result"></div>':'Chưa có kế hoạch sản xuất hàng loạt trong kỳ.')+'</article>';
 if(!valid.length)return;
 const select=sim.querySelector('select'),form=sim.querySelector('.biz-form'),result=sim.querySelector('.biz-result');
 function reset(){
  const r=valid[select.selectedIndex],base=[r.price,r.mp,r.uph,r.qty];
  form.innerHTML=['Đơn giá (đ/sản phẩm)','Số người SX + QC','UPH (sản phẩm/giờ)','Sản lượng kế hoạch','Chi phí đ/người/giờ'].map((l,i)=>`<label>${l}<input type="number" min="0" step="any" placeholder="${i===4?'Không bắt buộc':'Nhập số'}" value="${i===0?Number(r.price.toFixed(2)):i===2&&r.uph>0?Math.round(r.uph):base[i]||''}"><small>${i===4?'Áp dụng cho cả hai':'Gốc: '+(base[i]?i===2?displayUph(r.uph):base[i].toLocaleString('vi-VN',{maximumFractionDigits:2}):'Chưa có')}</small></label>`).join('')+'<button type="button">Đặt lại</button>';
  form.querySelector('button').onclick=reset;
  let uphEdited=false;form.oninput=event=>{
   const fields=[...form.querySelectorAll('input')];
   if(event?.target===fields[2])uphEdited=true;
   const [p,m,u,q,c]=fields.map((e,i)=>i===0&&e.value===e.defaultValue?r.price:i===2?scenarioUph(e.value,r.uph,uphEdited):+e.value);
   if(fields.some(e=>e.validity.badInput)||!(p>0&&m>0&&u>0&&q>0&&c>=0&&Number.isInteger(q)&&Number.isFinite(p*q+p*u/m+q*m/u*(c||1)))){result.textContent='Nhập đơn giá, nhân lực, năng suất và sản lượng dương. Sản lượng phải là số nguyên. Chi phí có thể để trống.';return}
   const oldCost=r.hours?r.hours*c:null,newCost=q*m/u*c,revenue=p===r.price&&q===r.qty?r.value:p*q;
   const items=[['Doanh thu kế hoạch',r.value,revenue],['Doanh thu mỗi người trong 1 giờ',r.rate,p*u/m]];
   if(c)items.push(['Chi phí nhân công',oldCost,newCost,true],['Doanh thu còn lại sau nhân công',oldCost==null?null:r.value-oldCost,revenue-newCost]);
   const describe=(a,b,cost=false)=>{
    if(a==null)return 'Thiếu định mức gốc';
    const d=Math.round(b)-Math.round(a);
    return d?`<b class="${tone(cost?-d:d)}">${d>0?'Tăng':'Giảm'} ${cash(Math.abs(d))}</b>`:'Không đổi';
   };
   const graphs=items.map(([label,a,b,cost])=>{
    const min=Math.min(0,a??0,b),max=Math.max(0,a??0,b),span=max-min||1,zero=-100*min/span;
    const bar=(name,v)=>`<div class="biz-compare"><span>${name}</span><i><em style="left:${zero}%"></em>${v==null?'':`<b style="left:${100*(Math.min(0,v)-min)/span}%;width:${100*Math.abs(v)/span}%"></b>`}</i><strong>${v==null?'—':cash(v)}</strong></div>`;
    return `<section><h4>${label}</h4>${bar('Kế hoạch gốc',a)}${bar('Phương án mới',b)}<div>${describe(a,b,cost)}</div></section>`;
   }).join('');
   result.innerHTML=`<div class="biz-math" aria-live="polite"><b>${esc(r.m.model_name)}</b> · Doanh thu: ${describe(r.value,revenue)} · Doanh thu mỗi giờ công: ${describe(r.rate,p*u/m)}${c?' · Sau nhân công: '+describe(oldCost==null?null:r.value-oldCost,revenue-newCost):''}</div><div class="biz-graphs">${graphs}</div><p>Giá gốc là giá bình quân theo sản lượng, hiển thị tối đa 2 số lẻ. Doanh thu = đơn giá × sản lượng. Giảm người hoặc tăng năng suất khi giữ nguyên giá và sản lượng chỉ thay đổi số giờ công cần dùng.</p><p>${c?'Chi phí nhân công = sản lượng ÷ sản phẩm mỗi giờ × số người × chi phí mỗi giờ công. Phần còn lại chưa trừ chi phí máy, khấu hao và chi phí chung.':'Nhập chi phí một giờ công để xem thêm chi phí nhân công và phần doanh thu còn lại.'}</p>`;
  };form.oninput();
 }
 select.onchange=reset;reset();
}
