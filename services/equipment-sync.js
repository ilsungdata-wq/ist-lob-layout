// Keep a small, version-specific baseline. No layout, price, or LOB metrics
// are sent by the equipment editor. A rename must target its explicit row.
export function equipmentBaseline(doc) {
 return (doc.processes||[]).map(s=>({
  id:String(s.id), name:s.name, jigs:JSON.stringify(s.jigs||[]), excluded:s.jigNotApplicable===true
 }));
}
export function equipmentChanges(doc,renameId) {
 const baseline=doc._remote?.equipmentBaseline;
 if(!baseline)throw Error('Hãy tải lại phiên bản để đối chiếu dữ liệu Jig trước khi lưu.');
 const initial=new Map(baseline.map(item=>[item.id,item]));
 const changes=[];
 for(const row of doc.processes){
  const id=String(row.id),before=initial.get(id);
  if(!before||!row.id)throw Error('Danh sách công đoạn đã thay đổi. Hãy lưu LOB trước.');
  const patch={id};
  if(renameId!=null&&id===String(renameId)&&row.name!==before.name)patch.name=row.name;
  if(JSON.stringify(row.jigs||[])!==before.jigs)patch.jigs=row.jigs||[];
  if((row.jigNotApplicable===true)!==before.excluded)patch.jigNotApplicable=row.jigNotApplicable===true;
  if(Object.keys(patch).length>1)changes.push(patch);
 }
 return changes;
}

// Check a small timestamp first. A pending private revision need not advance
// the last full Pushlist number, so the timestamp also matters for viewers.
export function watchEquipment({current,ready,readStamp,readVersion,apply}){
 let pending=false;
 return async function check(){
  const doc=current(),remote=doc?._remote;
  if(pending||!remote?.versionId||remote.lazy||!ready())return;
  const valid=()=>current()===doc&&doc._remote===remote&&ready();
  pending=true;
  try{
   const stamp=await readStamp(remote);
   if(!valid()||!stamp||stamp.id!==remote.versionId||
     (stamp.updated_at===remote.updatedAt&&stamp.revision===remote.revision))return;
   const refreshed=await readVersion(doc);
   if(!valid()||refreshed?._remote?.versionId!==remote.versionId||
      refreshed._remote.revision<remote.revision)return;
   apply(doc,refreshed);
  }finally{pending=false}
 };
}
