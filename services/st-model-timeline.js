// Aggregate price-change windows by Model. Quantities always come from ERP days,
// never by prorating a period total across another Parent Code's change dates.
const DAY=86400000, stamp=d=>Date.parse(d+'T00:00:00Z'), iso=t=>new Date(t).toISOString().slice(0,10);
const name=p=>p.model_name||'Chưa đối chiếu Model';
const known=p=>!p.mixed&&!p.old_mixed&&p.net_price!=null;
export function buildModelTimeline(periods,daily,{from='',to}={}){
 if(!to||!periods.length)return [];
 const groups=new Map();
 for(const p of periods){const n=name(p);if(!groups.has(n))groups.set(n,[]);groups.get(n).push(p)}
 return [...groups].sort(([a],[b])=>a.localeCompare(b)).flatMap(([model,source])=>{
  const first=source.map(p=>p.start_date).sort()[0],start=from&&from>first?from:first;
  if(start>to)return [];
  const byCode=new Map();
  for(const p of source){if(!byCode.has(p.parent_code))byCode.set(p.parent_code,[]);byCode.get(p.parent_code).push(p)}
  const bounds=new Set([start,iso(stamp(to)+DAY)]);
  for(const p of source){if(p.start_date>start&&p.start_date<=to)bounds.add(p.start_date);const after=iso(stamp(p.end_date)+DAY);if(after>start&&after<=to)bounds.add(after)}
  const dates=[...bounds].sort(),segments=dates.slice(0,-1).map((date,i)=>({model_name:model,start_date:date,end_date:iso(stamp(dates[i+1])-DAY),qty:0,value:0,up:0,down:0,gap:0,unknownQty:0,unknownCount:0,details:[]}));
  const buckets=new Map(segments.map(s=>[s,new Map()]));
  for(const d of daily){if(d.rd_date<start||d.rd_date>to||!byCode.has(d.parent_code))continue;
   const s=segments.find(s=>s.start_date<=d.rd_date&&s.end_date>=d.rd_date);
   if(!s)continue;
   const p=byCode.get(d.parent_code).find(p=>p.start_date<=d.rd_date&&p.end_date>=d.rd_date&&Number(p.net_price)===Number(d.net_price));
   const qty=Number(d.plan_qty),price=Number(d.net_price);s.qty+=qty;s.value+=price*qty;
   if(!p){s.unknownQty+=qty;s.unknownCount++;continue}
   const certain=known(p),gap=certain?(p.old_price==null?0:(price-Number(p.old_price))*qty):null;
   if(gap==null){s.unknownQty+=qty;s.unknownCount++}else{s.gap+=gap;s.up+=Math.max(0,gap);s.down+=Math.min(0,gap)}
   const map=buckets.get(s),key=p.parent_code+'|'+p.start_date+'|'+p.net_price;
   let row=map.get(key);
   if(!row){row={...p,model_name:model,source_start_date:p.start_date,start_date:p.start_date>start?p.start_date:start,end_date:p.end_date<to?p.end_date:to,plan_qty:0,plan_days:0,gap_value:certain?0:null,_dates:new Set()};map.set(key,row)}
   row.plan_qty+=qty;row._dates.add(d.rd_date);row.plan_days=row._dates.size;if(gap!=null)row.gap_value+=gap;
  }
  const priceAt=date=>{let sum=0,count=0,uncertain=false;for(const rows of byCode.values()){
   const active=rows.filter(p=>p.start_date<=date&&p.end_date>=date);
   if(!active.length)continue;
   if(active.length!==1||active[0].mixed||active[0].net_price==null){uncertain=true;continue}
   sum+=Number(active[0].net_price);count++;
  }return {price:!uncertain&&count?sum/count:null,count,uncertain}};
  for(const s of segments){const current=priceAt(s.end_date);s.currentPrice=current.price;s.priceUnknown=current.uncertain;s.codeCount=current.count;
   // Detail intervals follow the clicked Model window; keep the source date for VOC.
   const detail=buckets.get(s);
   for(const p of source){if(p.start_date>s.end_date||p.end_date<s.start_date)continue;const key=p.parent_code+'|'+p.start_date+'|'+p.net_price;if(!detail.has(key))detail.set(key,{...p,model_name:model,source_start_date:p.start_date,plan_qty:0,plan_days:0,gap_value:known(p)?0:null})}
   s.details=[...detail.values()].map(({_dates,...p})=>({...p,start_date:s.start_date>p.start_date?s.start_date:p.start_date,end_date:s.end_date<p.end_date?s.end_date:p.end_date}));
  }
  // One row per original Parent Code price period in the full Model detail table.
  const full=new Map();for(const s of segments)for(const p of s.details){const key=p.parent_code+'|'+p.source_start_date+'|'+p.net_price;const old=full.get(key);if(!old)full.set(key,{...p});else{if(p.start_date<old.start_date)old.start_date=p.start_date;if(p.end_date>old.end_date)old.end_date=p.end_date;old.plan_qty+=p.plan_qty;old.plan_days+=p.plan_days;if(old.gap_value!=null&&p.gap_value!=null)old.gap_value+=p.gap_value;else old.gap_value=null}}
  // Preserve zero-Plan periods so their actual price-change dates remain inspectable.
  for(const p of source){if(p.start_date>to||p.end_date<start)continue;const key=p.parent_code+'|'+p.start_date+'|'+p.net_price;if(!full.has(key))full.set(key,{...p,model_name:model,source_start_date:p.start_date,start_date:p.start_date>start?p.start_date:start,end_date:p.end_date<to?p.end_date:to,plan_qty:0,plan_days:0,gap_value:known(p)?0:null})}
  const last=priceAt(to),total=segments.reduce((a,s)=>{for(const k of ['qty','value','up','down','gap','unknownQty','unknownCount'])a[k]+=s[k];return a},{qty:0,value:0,up:0,down:0,gap:0,unknownQty:0,unknownCount:0});
  return [{model_name:model,start_date:start,end_date:to,segments,details:[...full.values()].sort((a,b)=>a.parent_code.localeCompare(b.parent_code)||a.start_date.localeCompare(b.start_date)),currentPrice:last.price,priceUnknown:last.uncertain,codeCount:last.count,...total}];
 });
}
