import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const source=stripTypeScriptTypes(fs.readFileSync(new URL('../supabase/functions/st-erp-preview/index.ts',import.meta.url),'utf8'));
function runtime({mapped=true,admin=true,model='S958 Block 3'}={}){
 let handler;const calls=[];
 const env={SUPABASE_URL:'https://db.test',SUPABASE_SERVICE_ROLE_KEY:'server-key',SUPABASE_ANON_KEY:'public-key',ERP_API_KEY:'erp-key',ERP_API_SECRET:'erp-secret'};
 const fetch=async(url,options={})=>{url=String(url);calls.push({url,options});
  if(url.endsWith('/rpc/is_admin'))return Response.json(admin);
  if(url.includes('/api/resource/Item%20Group'))return Response.json({data:[{name:model,parent_item_group:'Smartphone'}]});
  if(url.includes('/api/resource/Item?'))return Response.json({data:mapped?[{name:'GH96-24189C',item_group:model}]:[]});
  if(url.includes('/api/resource/Sales%20Order/'))return Response.json({data:{name:'SO1',custom_gmes_model:null,custom_gmes_raw_net_price:9746,items:[{fg_item:'GH96-24189C',fg_item_qty:400}]}});
  if(url.includes('/api/resource/Sales%20Order?'))return Response.json({data:[{name:'SO1'}]});
  if(url.endsWith('/rpc/st_erp_upsert_models')||url.endsWith('/rpc/st_erp_replace_day'))return Response.json(null);
  throw new Error('Unexpected request '+url);
 };
 vm.runInNewContext(source,{Deno:{env:{get:key=>env[key]},serve:fn=>handler=fn},fetch,Response,URL,URLSearchParams,AbortSignal,Map,Set});
 return{calls,run:()=>handler(new Request('https://fn.test',{method:'POST',headers:{Authorization:'Bearer user-token','Content-Type':'application/json'},body:JSON.stringify({date:'2026-12-03',save:true})}))};
}
test('sync uses Item Group Model even when the GMES order Model field is empty',async()=>{
 const r=runtime(),reply=await r.run();assert.equal(reply.status,200);
 const payload=JSON.parse(r.calls.find(c=>c.url.endsWith('/rpc/st_erp_upsert_models')).options.body);
 assert.deepEqual(payload.p_models,[{parent_code:'GH96-24189C',model_name:'S958 Block 3',model_type:'Smartphone'}]);
 const price=JSON.parse(r.calls.find(c=>c.url.endsWith('/rpc/st_erp_replace_day')).options.body);assert.equal(price.p_groups[0].plan_qty,400);assert.equal(price.p_groups[0].net_price,9746);
});
test('new mapping values are read afresh rather than reusing the legacy name',async()=>{
 const r=runtime({model:'S958'});assert.equal((await r.run()).status,200);const payload=JSON.parse(r.calls.find(c=>c.url.endsWith('/rpc/st_erp_upsert_models')).options.body);assert.equal(payload.p_models[0].model_name,'S958');
});
test('incomplete Model mapping stops before the day is marked as synchronized',async()=>{
 const r=runtime({mapped:false}),reply=await r.run();assert.equal(reply.status,422);assert.equal((await reply.json()).error,'erp_model_mapping_incomplete');assert.equal(r.calls.some(c=>c.url.endsWith('/rpc/st_erp_replace_day')),false);
});
test('unauthorized callers cannot fetch ERP mappings or change snapshots',async()=>{
 const r=runtime({admin:false});assert.equal((await r.run()).status,403);assert.equal(r.calls.length,1);
});
