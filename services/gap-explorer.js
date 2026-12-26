// Keep the report's two aggregations separate. A model can have both rising
// and falling periods, whereas the original-price report groups by net model.
const fmt = new Intl.NumberFormat('vi-VN',{maximumFractionDigits:0});
const cash = v => (v>0?'+':'')+fmt.format(v)+' đ';
const escape = v => String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tr = (vi,en) => globalThis.ISTI18n?.language==='en'?en:vi;
export function gapBreakdown(models, basis='previous') {
 const original=basis==='base';
 const rows=models.map((m,index)=>{
  const net=Number((original?m.baseGap:m.gap)??0);
  return {index,name:m.model_name,net,
   up:original?Math.max(0,net):Number(m.up||0),
   down:original?Math.min(0,net):Number(m.down||0),
   unknown:Number((original?m.baseUnknownQty:m.unknownQty)||0),
   quantity:Number(m.massQty||0)};
 });
 const sum=key=>rows.reduce((total,r)=>total+r[key],0);
 const order=key=>rows.filter(r=>key==='net'||r[key]!==0)
   .sort((a,b)=>Math.abs(b[key])-Math.abs(a[key])||a.index-b.index);
 return {up:sum('up'),down:sum('down'),net:sum('net'),unknown:sum('unknown'),
  quantity:sum('quantity'),groups:{up:order('up'),down:order('down'),net:order('net'),unknown:order('unknown')}};
}
const labels=()=>({up:tr('GAP tăng','Gains'),down:tr('GAP giảm','Losses'),net:tr('GAP ròng','Net GAP'),unknown:tr('Chưa xác định GAP','Unresolved GAP')});
const basisName=b=>b==='base'?tr('So với giá gốc','Original price'):tr('So với giá liền trước','Previous price');
const explanation=b=>b==='base'
 ?tr('So với đơn giá sản xuất hàng loạt đầu tiên của từng mã. Phân nhóm tăng, giảm theo GAP ròng của mỗi model.','Compared with the first mass-production price of each code. Gains and losses use the net for each model.')
 :tr('Chênh lệch giá từng lần × kế hoạch giai đoạn. Một model có thể có cả kỳ tăng và kỳ giảm.','Each price change × the planned quantity for that period. A model may appear in both lists.');
const unresolved=r=>r.unknown>0&&r.quantity<=r.unknown;
function ranking(data,key){
 const list=data.groups[key].slice(0,5);
 const title=key==='up'?tr('Top 5 tăng','Top 5 gains'):tr('Top 5 giảm','Top 5 losses');
 const items=list.map(r=>`<button type="button" data-gap-model="${r.index}">
   <span>${escape(r.name)}</span><strong>${cash(r[key])}</strong>
   <i style="width:${100*Math.abs(r[key]/list[0][key])}%"></i></button>`).join('');
 return `<section class="gap-rank gap-${key}"><h4>${title}</h4>${items||`<p>${tr('Không phát sinh','No changes')}</p>`}</section>`;
}
function showList(dialog,data,key,basis,openModel){
 const names=labels(), rows=data.groups[key], total=key==='unknown'?fmt.format(data.unknown)+' EA':key==='net'&&unresolved(data)?'—':cash(data[key]);
 const headers=['Model',names.up,names.down,names.net,names.unknown+' (EA)'];
 const html=rows.map(r=>`<tr><th scope="row"><button type="button" data-gap-model="${r.index}">${escape(r.name)} ↗</button></th>
  ${['up','down','net'].map(k=>`<td class="gap-${k}" data-pick="${k===key}">${unresolved(r)?'—':cash(r[k])}</td>`).join('')}
  <td data-pick="${key==='unknown'}">${fmt.format(r.unknown)}</td></tr>`).join('');
 dialog.innerHTML=`<header><div><small>${basisName(basis)}</small><h3 id="gapListTitle">${names[key]} · ${total}</h3></div>
  <button type="button" data-gap-close>${tr('Đóng','Close')} ×</button></header>
  <p>${explanation(basis)} ${tr('Chỉ cộng phần đã đối chiếu. Chọn model để xem từng giai đoạn.','Only matched quantities are included. Choose a model to inspect its price periods.')}</p>
  ${rows.length?`<div class="gap-table"><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${html}</tbody></table></div>`:`<p>${tr('Không có model phù hợp trong kỳ.','No matching models in this period.')}</p>`}`;
 dialog.querySelector('[data-gap-close]').onclick=()=>dialog.close();
 dialog.querySelectorAll('[data-gap-model]').forEach(b=>b.onclick=()=>{dialog.close();openModel(Number(b.dataset.gapModel))});
 dialog.onclick=e=>{
  const r=dialog.getBoundingClientRect();
  if(e.target===dialog&&(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right))dialog.close();
 };
 dialog.showModal();dialog.scrollTop=0;
}
export function mountGapExplorer(doc,models,openModel,preference){
 const home=doc.getElementById('biz-home'),strip=home?.querySelector('.gap-explorer');
 if(!strip||!home.ownerDocument)return;
 const ranks=home.querySelector('.gap-ranks'),dialog=doc.getElementById('gapList');
 const fixed=doc.getElementById('stDashboardTotals');
 fixed.querySelectorAll('[data-gap-detail]').forEach(b=>b.onclick=()=>showList(dialog,gapBreakdown(models),b.dataset.gapDetail,'previous',openModel));
 const render=()=>{
  const basis=preference.basis, data=gapBreakdown(models,basis), names=labels();
  if(!models.length){strip.textContent=tr('Không có dữ liệu trong kỳ.','No data in this period.');ranks.innerHTML='';return}
  const card=key=>`<button type="button" class="gap-tile gap-${key}" data-gap-detail="${key}" aria-haspopup="dialog">
   <span>${names[key]} <em>↗</em></span><strong>${unresolved(data)||!data.quantity?'—':cash(data[key])}</strong>
   <small>${key==='net'?basisName(basis):data.groups[key].length+' model'}</small></button>`;
  strip.innerHTML=`<div class="gap-controls"><div role="group" aria-label="${tr('Mốc so sánh GAP','GAP reference price')}">
   ${['previous','base'].map(b=>`<button type="button" data-basis="${b}" aria-pressed="${basis===b}">${basisName(b)}</button>`).join('')}</div>
   ${data.unknown?`<button type="button" class="gap-warning" data-gap-detail="unknown" aria-haspopup="dialog">⚠ ${fmt.format(data.unknown)} EA · ${names.unknown} ↗</button>`:''}</div>
   <div class="gap-tiles" aria-live="polite">${card('net')}${card('up')}${card('down')}</div>`;
  ranks.innerHTML=`<h3>${tr('Biến động theo model','Model changes')}</h3><p>${explanation(basis)}</p><div>${ranking(data,'up')}${ranking(data,'down')}</div>`;
  strip.querySelectorAll('[data-basis]').forEach(b=>b.onclick=()=>{
   preference.basis=b.dataset.basis;render();strip.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
  });
  strip.querySelectorAll('[data-gap-detail]').forEach(b=>b.onclick=()=>showList(dialog,data,b.dataset.gapDetail,basis,openModel));
  ranks.querySelectorAll('[data-gap-model]').forEach(b=>b.onclick=()=>openModel(Number(b.dataset.gapModel)));
 };
 render();
}
