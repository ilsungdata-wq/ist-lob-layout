// S/T presentation only: preserve numeric source values and all exported rows.
let writerPromise;
async function styledWriter(){
 if(globalThis.ISTStyledXlsx)return globalThis.ISTStyledXlsx;
 if(!writerPromise)writerPromise=new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.src=new URL('../vendor/xlsx-style-1.2.0.js',import.meta.url).href;
  const fail=()=>{clearTimeout(timer);script.remove();writerPromise=null;reject(Error('Không tải được định dạng Excel. Vui lòng thử lại.'))};
  const timer=setTimeout(fail,30000);script.onerror=fail;script.onload=()=>{clearTimeout(timer);if(globalThis.ISTStyledXlsx)resolve(globalThis.ISTStyledXlsx);else fail()};document.head.append(script);
 });return writerPromise;
}
export function styleStWorkbook(wb,xlsx,{date='',models=[],from='',to=''}={}){
 const titles={'Hanh trinh mass':'HÀNH TRÌNH GIÁ MASS THEO MODEL','Tong hop Model':'TỔNG HỢP S/T THEO MODEL','Chi tiet Parent Code':'CHI TIẾT PARENT CODE','Lich su gia ERP':'ĐỐI CHIẾU GIÁ, PLAN VÀ GAP','Lich su ST':'LỊCH SỬ S/T','Ghi chu':'PHẠM VI VÀ QUY TẮC BÁO CÁO'};
 const names=[...wb.SheetNames];if(names.includes('Hanh trinh mass'))wb.SheetNames=['Hanh trinh mass',...names.filter(n=>n!=='Hanh trinh mass')];
 for(const name of wb.SheetNames){
  const old=wb.Sheets[name],data=xlsx.utils.sheet_to_json(old,{header:1,raw:true,defval:null}),header=data[0]||['Thông tin'],n=header.length,last=xlsx.utils.encode_col(n-1);
  const notes=name==='Hanh trinh mass'?'Plan = sản lượng kế hoạch. GAP lần đổi so với giá trước; lũy kế không cộng lại giữa các dòng.':'Nguồn: Next ERP · Số liệu theo bộ lọc Model đã chọn.';
  const body=[[],[titles[name]||name],['IL-SUNGTECH | '+(models.length?models.join(' · '):'Tất cả Model đã chọn')+' | '+(from||'Từ đầu dữ liệu')+' → '+(to||date)], [notes],[],...data];
  const sheet=xlsx.utils.aoa_to_sheet(body),range=xlsx.utils.decode_range(sheet['!ref']||'A1:A6');
  sheet['!merges']=[1,2,3].map(r=>({s:{r,c:0},e:{r,c:n-1}}));sheet['!rows']=[{hpt:8},{hpt:26},{hpt:25},{hpt:26},{hpt:8},{hpt:42},...data.slice(1).map(()=>({hpt:23}))];
  sheet['!cols']=header.map((h,c)=>({wch:/Model|Parent Code/.test(h)?22:/ngày|Ngày/.test(h)?14:/GAP|Thành tiền|Giá trị/.test(h)?22:/Plan|lũy kế/.test(h)?20:/Giá|Price|giá/.test(h)?19:/Lý do|Link|Danh sách/.test(h)?32:Math.max(12,Math.min(22,String(h).length+2))}));
  for(let r=0;r<=range.e.r;r++)for(let c=0;c<n;c++){
   const addr=xlsx.utils.encode_cell({r,c}),cell=sheet[addr]||(sheet[addr]={t:'s',v:''});
   const isDate=cell.t==='s'&&/^\d{4}-\d{2}-\d{2}$/.test(cell.v);if(isDate){cell.v=(Date.parse(cell.v)-Date.UTC(1899,11,30))/86400000;cell.t='n'}
   cell.s={font:{name:'Arial',sz:10,color:{rgb:'173B66'}},alignment:{vertical:'center',horizontal:cell.t==='n'?'right':'left',wrapText:cell.t!=='n'},fill:{fgColor:{rgb:r>=6&&r%2===0?'F2F6FB':'FFFFFF'}},border:{bottom:{style:'hair',color:{rgb:'E1E8F0'}}}};
   if(cell.t==='n'){cell.z=isDate?'dd/mm/yyyy':/GAP/.test(header[c])?'+#,##0;[Red](#,##0);"–"':'#,##0.###;[Red](#,##0.###);"–"';if(/GAP/.test(header[c]))cell.s.font.color={rgb:cell.v<0?'C24050':cell.v>0?'078263':'6F8196'}}
   if(r===1)cell.s={font:{name:'Arial',sz:16,bold:true,color:{rgb:'173B66'}},alignment:{vertical:'center'}};
   if(r===2||r===3)cell.s={font:{name:'Arial',sz:10,color:{rgb:'657D98'}},alignment:{wrapText:true,vertical:'center'}};
   if(r===5)cell.s={font:{name:'Arial',sz:10,bold:true,color:{rgb:'FFFFFF'}},fill:{fgColor:{rgb:'173E6B'}},alignment:{wrapText:true,vertical:'center',horizontal:c===0?'left':'center'}};
  }
  if(data.length>1&&name==='Hanh trinh mass'){
   const row=range.e.r+1,excelRow=row+1;sheet[xlsx.utils.encode_cell({r:row,c:0})]={t:'s',v:'TỔNG KỲ ĐÃ CHỌN',s:{font:{name:'Arial',sz:10,bold:true,color:{rgb:'173B66'}},fill:{fgColor:{rgb:'DCE9F8'}}}};
   for(let c=1;c<n;c++){const h=String(header[c]),sum=/^Plan giai đoạn|^Thành tiền|^GAP giai đoạn/.test(h),col=xlsx.utils.encode_col(c);sheet[col+excelRow]={t:sum?'n':'s',v:sum?data.slice(1).reduce((s,r)=>s+Number(r[c]||0),0):'',...(sum?{f:'SUM('+col+'7:'+col+row+')'}:{}),z:'#,##0;[Red](#,##0);"–"',s:{font:{name:'Arial',sz:10,bold:true,color:{rgb:'173B66'}},fill:{fgColor:{rgb:'DCE9F8'}},alignment:{horizontal:'right'}}};}sheet['!ref']='A1:'+last+excelRow;
  }
  sheet['!autofilter']={ref:'A6:'+last+(range.e.r+1)};sheet['!margins']={left:.25,right:.25,top:.4,bottom:.4,header:.2,footer:.2};wb.Sheets[name]=sheet;
 }
 wb.Props={...(wb.Props||{}),Title:'Báo cáo S/T · Hành trình mass',Company:'IL-SUNGTECH',Subject:'Đơn giá, Plan và GAP theo Model'};return wb;
}
export async function writeStWorkbook(wb,filename,context){const writer=await styledWriter();styleStWorkbook(wb,writer,context);writer.writeFile(wb,filename,{compression:true,cellStyles:true})}
