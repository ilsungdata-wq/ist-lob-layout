// Aggregate price-change windows by Model. Quantities always come from ERP days,
// never by prorating a period total across another Parent Code's change dates.
const DAY=86400000, stamp=d=>Date.parse(d+'T00:00:00Z'), iso=t=>new Date(t).toISOString().slice(0,10);
const name=p=>p.model_name||'Chưa đối chiếu Model';
const known=p=>!p.mixed&&(p.phase==='mass-baseline'?p.mass_base_price!=null:p.phase==='mass'&&!p.mass_previous_unknown&&p.old_price>1000);
const phaseLabel=p=>p==='below-threshold'?'Giá <1.000 đ':p==='development'?'Giá =1.000 đ · Phát triển':p==='mass-baseline'?'Khởi điểm mass':p==='mass'?'Mass':p==='before-reference'?'Chưa có giá đại diện':'Cần đối chiếu';
export function applyMassRules(periods){
 const groups=new Map();for(const p of periods){if(!groups.has(p.parent_code))groups.set(p.parent_code,[]);groups.get(p.parent_code).push(p)}
 return [...groups.values()].flatMap(rows=>{
  const ordered=[...rows].sort((a,b)=>a.start_date.localeCompare(b.start_date)||Number(a.net_price)-Number(b.net_price));
  if(ordered.every(p=>p.mass_annotated))return ordered;
  const first=ordered.find(p=>Number(p.net_price)>1000),firstMass=first?ordered.filter(p=>p.start_date===first.start_date&&Number(p.net_price)>1000):[];
  const base=firstMass.length===1&&!firstMass[0].mixed?Number(firstMass[0].net_price):null;
  let previous=null,previousUnknown=false;
  return ordered.map(p=>{
   const price=Number(p.net_price),development=price===1000,baseline=price>1000&&p.start_date===first?.start_date;
   const phase=Number.isFinite(price)&&price>=0&&price<1000?'below-threshold':development?'development':price>1000?(baseline?'mass-baseline':'mass'):'review';
   const certain=price>1000&&!p.mixed&&(baseline?base!=null:previous!=null&&!previousUnknown);
   const old=price>1000?(baseline?null:previous):null;
   const gap=certain?(baseline?0:(price-old)*Number(p.plan_qty||0)):null;
   const result={...p,mass_annotated:true,phase,phase_label:phaseLabel(phase),erp_old_price:p.erp_old_price??p.old_price,old_price:old,mass_previous_unknown:price>1000&&!baseline&&previousUnknown,mass_start_date:first?.start_date||null,mass_base_price:base,gap_value:gap};
   if(price>1000){previous=price;previousUnknown=!!p.mixed||(baseline&&base==null)}
   return result;
  });
 });
}
export function chooseRepresentativeCode(periods,to){
 const codes=[...new Set(periods.filter(p=>p.start_date<=to).map(p=>p.parent_code))];
 const candidates=codes.map(code=>{const rows=periods.filter(p=>p.parent_code===code&&p.start_date<=to),current=rows.filter(p=>p.end_date>=to);const activeMass=current.length===1&&!current[0].mixed&&Number(current[0].net_price)>1000,hasMass=rows.some(p=>Number(p.net_price)>1000);return{code,rank:activeMass?0:hasMass?1:2,qty:rows.filter(p=>Number(p.net_price)>1000).reduce((n,p)=>n+Number(p.plan_qty||0),0)}});
 candidates.sort((a,b)=>a.rank-b.rank||b.qty-a.qty||a.code.localeCompare(b.code));return candidates[0]?.code||null;
}

export function buildModelTimeline(periods,daily,{from='',to}={}){
 if(!to||!periods.length)return [];
 periods=applyMassRules(periods);
 const groups=new Map();
 for(const p of periods){const n=name(p);if(!groups.has(n))groups.set(n,[]);groups.get(n).push(p)}
 return [...groups].sort(([a],[b])=>a.localeCompare(b)).flatMap(([model,source])=>{
  const first=source.map(p=>p.start_date).sort()[0],start=from&&from>first?from:first;
  if(start>to)return [];
  const byCode=new Map();
  for(const p of source){if(!byCode.has(p.parent_code))byCode.set(p.parent_code,[]);byCode.get(p.parent_code).push(p)}
  const representativeCode=chooseRepresentativeCode(source,to),reference=byCode.get(representativeCode)||[];
  const bounds=new Set([start,iso(stamp(to)+DAY)]);
  const firstDevelopment=source.filter(p=>p.phase==='development').map(p=>p.start_date).sort()[0];if(firstDevelopment>start&&firstDevelopment<=to)bounds.add(firstDevelopment);
  const firstModelMass=source.map(p=>p.mass_start_date).filter(Boolean).sort()[0];if(firstModelMass>start&&firstModelMass<=to)bounds.add(firstModelMass);
  for(const p of source.filter(p=>p.start_date<(reference[0]?.start_date||start))){if(p.start_date>start&&p.start_date<=to)bounds.add(p.start_date);const after=iso(stamp(p.end_date)+DAY);if(after>start&&after<=to)bounds.add(after)}
  for(const p of reference){if(p.start_date>start&&p.start_date<=to)bounds.add(p.start_date);const after=iso(stamp(p.end_date)+DAY);if(after>start&&after<=to)bounds.add(after)}
  const dates=[...bounds].sort(),segments=dates.slice(0,-1).map((date,i)=>({model_name:model,start_date:date,end_date:iso(stamp(dates[i+1])-DAY),qty:0,value:0,up:0,down:0,gap:0,unknownQty:0,unknownCount:0,belowThresholdQty:0,developmentQty:0,massQty:0,details:[]}));
  const buckets=new Map(segments.map(s=>[s,new Map()]));
  for(const d of daily){if(d.rd_date<start||d.rd_date>to||!byCode.has(d.parent_code))continue;
   const s=segments.find(s=>s.start_date<=d.rd_date&&s.end_date>=d.rd_date);
   if(!s)continue;
   const p=byCode.get(d.parent_code).find(p=>p.start_date<=d.rd_date&&p.end_date>=d.rd_date&&Number(p.net_price)===Number(d.net_price));
   const qty=Number(d.plan_qty),price=Number(d.net_price);s.qty+=qty;s.value+=price*qty;
   if(price<1000)s.belowThresholdQty+=qty;else if(price===1000)s.developmentQty+=qty;else s.massQty+=qty;
   if(!p){if(price>1000){s.unknownQty+=qty;s.unknownCount++}continue}
   const certain=known(p),gap=certain?(p.old_price==null?0:(price-Number(p.old_price))*qty):null;
   if(price<=1000){}else if(gap==null){s.unknownQty+=qty;s.unknownCount++}else{s.gap+=gap;s.up+=Math.max(0,gap);s.down+=Math.min(0,gap)}
   const map=buckets.get(s),key=p.parent_code+'|'+p.start_date+'|'+p.net_price;
   let row=map.get(key);
   if(!row){row={...p,model_name:model,source_start_date:p.start_date,start_date:p.start_date>start?p.start_date:start,end_date:p.end_date<to?p.end_date:to,plan_qty:0,plan_days:0,gap_value:certain?0:null,_dates:new Set()};map.set(key,row)}
   row.plan_qty+=qty;row._dates.add(d.rd_date);row.plan_days=row._dates.size;if(gap!=null)row.gap_value+=gap;
  }
  const priceAt=date=>{
   const active=reference.filter(p=>p.start_date<=date&&p.end_date>=date);
   if(active.length===1&&!active[0].mixed)return{price:Number(active[0].net_price),count:1,uncertain:false,phase:active[0].phase};
   const before=source.filter(p=>p.start_date<=date&&p.end_date>=date);
   if(!active.length&&before.length){const fallbackCode=chooseRepresentativeCode(before,date),fallback=before.filter(p=>p.parent_code===fallbackCode);if(fallback.length===1&&!fallback[0].mixed)return{price:Number(fallback[0].net_price),count:1,uncertain:false,phase:fallback[0].phase}}
   if(!active.length&&before.length&&before.every(p=>p.phase==='below-threshold'))return{price:new Set(before.map(p=>Number(p.net_price))).size===1?Number(before[0].net_price):null,count:0,uncertain:false,phase:'below-threshold'};
   if(!active.length&&before.length&&before.every(p=>p.phase==='development'))return{price:1000,count:0,uncertain:false,phase:'development'};
   return{price:null,count:0,uncertain:true,phase:!active.length?'before-reference':'review'};
  };
  for(const s of segments){const current=priceAt(s.end_date);s.currentPrice=current.price;s.priceUnknown=current.uncertain;s.codeCount=current.count;s.phase=current.phase;s.phase_label=phaseLabel(current.phase);s.representativeCode=representativeCode;
   // Detail intervals follow the clicked Model window; keep the source date for VOC.
   const detail=buckets.get(s);
   for(const p of source){if(p.start_date>s.end_date||p.end_date<s.start_date)continue;const key=p.parent_code+'|'+p.start_date+'|'+p.net_price;if(!detail.has(key))detail.set(key,{...p,model_name:model,source_start_date:p.start_date,plan_qty:0,plan_days:0,gap_value:known(p)?0:null})}
   s.details=[...detail.values()].map(({_dates,...p})=>({...p,start_date:s.start_date>p.start_date?s.start_date:p.start_date,end_date:s.end_date<p.end_date?s.end_date:p.end_date}));
  }
  // One row per original Parent Code price period in the full Model detail table.
  const full=new Map();for(const s of segments)for(const p of s.details){const key=p.parent_code+'|'+p.source_start_date+'|'+p.net_price;const old=full.get(key);if(!old)full.set(key,{...p});else{if(p.start_date<old.start_date)old.start_date=p.start_date;if(p.end_date>old.end_date)old.end_date=p.end_date;old.plan_qty+=p.plan_qty;old.plan_days+=p.plan_days;if(old.gap_value!=null&&p.gap_value!=null)old.gap_value+=p.gap_value;else old.gap_value=null}}
  // Preserve zero-Plan periods so their actual price-change dates remain inspectable.
  for(const p of source){if(p.start_date>to||p.end_date<start)continue;const key=p.parent_code+'|'+p.start_date+'|'+p.net_price;if(!full.has(key))full.set(key,{...p,model_name:model,source_start_date:p.start_date,start_date:p.start_date>start?p.start_date:start,end_date:p.end_date<to?p.end_date:to,plan_qty:0,plan_days:0,gap_value:known(p)?0:null})}
  const last=priceAt(to),total=segments.reduce((a,s)=>{for(const k of ['qty','value','up','down','gap','unknownQty','unknownCount','belowThresholdQty','developmentQty','massQty'])a[k]+=s[k];return a},{qty:0,value:0,up:0,down:0,gap:0,unknownQty:0,unknownCount:0,belowThresholdQty:0,developmentQty:0,massQty:0});
  return [{model_name:model,start_date:start,end_date:to,segments,details:[...full.values()].sort((a,b)=>a.parent_code.localeCompare(b.parent_code)||a.start_date.localeCompare(b.start_date)),currentPrice:last.price,priceUnknown:last.uncertain,phase:last.phase,representativeCode,codeCount:byCode.size,...total}];
 });
}

// Mass stages follow actual code price changes; quantities are exact ERP Plan days.
// Cumulative Plan starts at the Model's first mass date, even with a later date filter.
export function buildModelMassStages(periods,daily,{from='',to}={}){
 if(!to)return [];
 const source=applyMassRules(periods),models=[...new Set(source.map(name))].sort();
 return models.flatMap(model=>{
  const rows=source.filter(p=>name(p)===model),mass=rows.filter(p=>Number(p.net_price)>1000&&p.start_date<=to);
  if(!mass.length)return [];
  const massStart=mass.map(p=>p.start_date).sort()[0],bounds=new Set([massStart,iso(stamp(to)+DAY)]);
  for(const p of mass){
   const others=mass.filter(q=>q.parent_code!==p.parent_code&&q.start_date<p.start_date&&q.end_date>=p.start_date);
   if(p.start_date>massStart&&(p.old_price!=null&&Number(p.old_price)!==Number(p.net_price)||p.mixed||!others.some(q=>Number(q.net_price)===Number(p.net_price))))bounds.add(p.start_date);
  }
  const dates=[...bounds].sort(),stages=dates.slice(0,-1).map((start,i)=>({model_name:model,mass_start_date:massStart,start_date:start,end_date:iso(stamp(dates[i+1])-DAY),qty:0,value:0,gap:0,up:0,down:0,unknownQty:0,cumulativeQty:0,prices:[],details:[]}));
  let cumulative=0,cumulativeGap=0,cumulativeUnknown=0;
  for(const s of stages){
   const active=mass.filter(p=>p.start_date<=s.end_date&&p.end_date>=s.start_date);s.prices=[...new Set(active.map(p=>Number(p.net_price)))].sort((a,b)=>a-b);
   for(const d of daily){if(Number(d.net_price)<=1000||d.rd_date<s.start_date||d.rd_date>s.end_date||!rows.some(p=>p.parent_code===d.parent_code))continue;
    const qty=Number(d.plan_qty),price=Number(d.net_price),p=mass.find(p=>p.parent_code===d.parent_code&&Number(p.net_price)===price&&p.start_date<=d.rd_date&&p.end_date>=d.rd_date);
    s.qty+=qty;s.value+=price*qty;if(!p||!known(p)){s.unknownQty+=qty;continue}const gap=p.old_price==null?0:(price-Number(p.old_price))*qty;s.gap+=gap;s.up+=Math.max(0,gap);s.down+=Math.min(0,gap);
   }
   cumulative+=s.qty;cumulativeGap+=s.gap;cumulativeUnknown+=s.unknownQty;s.cumulativeQty=cumulative;s.cumulativeGap=cumulativeGap;s.cumulativeUnknownQty=cumulativeUnknown;
  }
  return stages.filter(s=>!from||s.end_date>=from).map(s=>{
   if(!from||from<=s.start_date)return s;
   // Clip only the visible stage values. The cumulative columns remain mass-to-date.
   const clipped=buildModelTimeline(rows,daily,{from,to:s.end_date})[0];const ds=daily.filter(d=>d.rd_date>=from&&d.rd_date<=s.end_date&&Number(d.net_price)>1000&&rows.some(p=>p.parent_code===d.parent_code));
   return{...s,start_date:from,qty:ds.reduce((n,d)=>n+Number(d.plan_qty),0),value:ds.reduce((n,d)=>n+Number(d.net_price)*Number(d.plan_qty),0),gap:clipped?.gap||0,up:clipped?.up||0,down:clipped?.down||0,unknownQty:clipped?.unknownQty||0};
  });
 });
}
