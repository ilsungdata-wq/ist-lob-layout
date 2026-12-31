// Isolated integration check using @electric-sql/pglite 0.6.4. Run from the repository root.
// No network, environment variables, or production credentials are used.
import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs';import assert from 'node:assert/strict';
const db=new PGlite(),read=name=>fs.readFileSync('supabase/migrations/'+fs.readdirSync('supabase/migrations').find(x=>x.endsWith(name+'.sql')),'utf8');
try{
const init=read('backend_foundation'),roles=read('permissions_revisions_management');
await db.exec(`create role anon;create role authenticated;create schema auth;
create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$select '00000000-0000-4000-8000-000000000001'::uuid$$;
`+init.slice(init.indexOf('create type public.app_role'),init.indexOf('create or replace function public.create_model('))+
roles.slice(roles.indexOf('alter table public.models'),roles.indexOf('create or replace function public.create_model('))+
roles.slice(roles.indexOf('create or replace function public.save_layout_revision('),roles.indexOf('create or replace function public.restore_layout_revision(')));
await db.exec(read('equipment_snapshot_update'));
const u='00000000-0000-4000-8000-000000000001',m='00000000-0000-4000-8000-000000000002',v='00000000-0000-4000-8000-000000000003',get=async q=>(await db.query(q)).rows[0];
const live={manualProcessOrder:true,unrelated:'approved',processes:[{id:'a',name:'CLEANING',jigs:[],time:80},{id:'b',name:'CLEANING',jigs:[{id:'fixed',name:'Older',spec:'Approved',privateMeta:'public'},{id:'gone',name:'remove'}]}]};
const draft=structuredClone(live);draft.unrelated='secret';draft.processes[0].time=71;draft.processes[0].name='secret station';draft.processes[1].jigs[0].spec='secret-spec';draft.processes[1].jigs[0].privateMeta='secret';
draft.processes[1].jigs.push({id:'private',name:'secret jig'});draft.processes.unshift({id:'private-station',name:'Private step',jigs:[]});
await db.exec(`insert into auth.users(id,email) values ('${u}','operator@example.test'); insert into public.models(id,model_code) values ('${m}','TEST');
insert into public.layout_versions(id,version_number,model_id,status,revision,published_revision,published_at,layout_data,published_snapshot) values ('${v}','1','${m}','PUBLISHED',7,5,now(),'${JSON.stringify(draft)}','${JSON.stringify(live)}');
update public.models set current_published_version_id='${v}' where id='${m}'; insert into public.capability_grants(user_id,capability) values ('${u}','equipment.view'),('${u}','jig.edit');`);
const save=async (rev,patch,role='authenticated')=>{await db.exec('set role '+role);try{return (await db.query('select public.save_equipment_revision($1,$2,$3) r',[v,rev,JSON.stringify(patch)])).rows[0].r}finally{await db.exec('reset role')}};
const ver=()=>get("select * from public.layout_versions");
const patch=[{id:'b',name:'CLEANING 12',time:880,jigs:[{...draft.processes[2].jigs[0],name:'Fixed now'},{id:'private',name:'secret jig'},{id:'new',name:'Tool',nonJigData:'secret'}]}];
await assert.rejects(save(7,patch,'anon'),/permission denied/);
await assert.rejects(save(7,patch),/lob_edit_required/);
await db.exec(`insert into public.capability_grants(user_id,capability) values ('${u}','lob.edit')`);
await assert.rejects(save(6,patch),/revision_conflict/);
await assert.rejects(save(7,[...patch,...patch]),/invalid_station_changes/);
await assert.rejects(save(7,[...patch,{id:'unmatched',name:'Invalid'}]),/unknown_or_duplicate_station/);
await assert.rejects(save(7,[{id:'a',jigs:[{id:'q'},{id:'q'}]}]),/invalid_jig_identity/);
assert.equal((await ver()).revision,7);
const one=await save(7,patch);assert.equal(one.equipment_sync,'live');assert.equal(one.revision,8);
const a=await ver();assert.equal(a.published_revision,5);assert.equal(a.layout_data.processes[2].jigs[0].spec,'secret-spec');
assert.deepEqual(a.published_snapshot,{...live,processes:[live.processes[0],{id:'b',name:'CLEANING 12',jigs:[{...live.processes[1].jigs[0],name:'Fixed now'},{id:'new',name:'Tool'}]}]});
assert.ok(!JSON.stringify(a.published_snapshot).includes('secret'));
assert.equal((await get('select count(*) as n from public.version_revisions')).n,1);
console.log('OK current snapshot by ID, private version/row/field isolation, allowed changes, duplicate names, audit, conflict and scope');
await assert.rejects(save(7,patch),/revision_conflict/);
assert.equal((await save(8,[{id:'private-station',name:'secret name'}])).equipment_sync,'partial');
assert.deepEqual((await ver()).published_snapshot,a.published_snapshot);
await db.exec("update public.capability_grants set is_active=false where capability='jig.edit'");
await assert.rejects(save(9,[{id:'a',name:'Updating',jigs:[{id:'new',name:'X'}]}]),/jig_edit_required/);
assert.equal((await save(9,[{id:'a',name:'Updated'}])).equipment_sync,'live');
assert.equal((await ver()).published_snapshot.processes[0].name,'Updated');
await db.exec("update public.capability_grants set is_active=true; update public.layout_versions set layout_data=published_snapshot,published_revision=revision");
assert.equal((await save(10,[{id:'a',jigNotApplicable:true}])).published_revision,11);
assert.ok((await ver()).published_snapshot.processes[0].jigNotApplicable);
let next=await save(11,[{id:'a',jigs:[{id:'p',name:'first',spec:'1.25',photoAsset:{path:'image.png'}}]}]);assert.equal(next.published_revision,12);
let state=await ver();assert.equal(state.published_snapshot.processes[0].jigNotApplicable,undefined);
await db.exec("update public.models set current_published_version_id=null");
assert.equal((await save(12,[{id:'a',name:'inactive version'}])).equipment_sync,'draft');
assert.deepEqual((await ver()).published_snapshot,state.published_snapshot);
await db.exec("update public.layout_versions set status='DRAFT',published_snapshot=null,published_revision=null");
assert.equal((await save(13,[{id:'a',name:'draft version'}])).equipment_sync,'draft');assert.equal((await ver()).published_snapshot,null);
await db.exec("update public.layout_versions set status='ARCHIVED'");await assert.rejects(save(14,patch),/archived/);
await db.exec("update public.layout_versions set status='DRAFT';update public.profiles set is_active=false");await assert.rejects(save(14,patch),/capability_required/);
console.log('OK anonymous access blocked, disabled user, revoked role, noncurrent versions, draft, archive, N/A, photo, public revision');
} catch(e){console.error(e.message,e.position,e.where,e.stack?.slice(0,650));process.exitCode=1} finally{await db.close()}
