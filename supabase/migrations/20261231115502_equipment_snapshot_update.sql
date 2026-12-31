-- A save in Equipment & Jigs can update fields on the current published version.
-- Other screens keep their existing save / Pushlist workflow.
create schema if not exists ist_internal;
revoke all on schema ist_internal from public, anon;
grant usage on schema ist_internal to authenticated;

-- Replay only edited fields. The old working copy and published copy can differ
-- on the very same jig. Never replace a published row with the working row.
create function ist_internal.jig_delta(p_base jsonb, p_next jsonb, p_target jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  allowed constant text[] := array['name','type','eqType','version','spec','setup','setupNote','photoData','photoAsset'];
  items jsonb;
  result jsonb := '[]';
  item jsonb; prev jsonb; edited jsonb; k text;
begin
  foreach items in array array[p_base,p_next,p_target] loop
    if jsonb_typeof(items) is distinct from 'array' or
       (select count(distinct nullif(btrim(j->>'id'),'')) from jsonb_array_elements(items) j) <> jsonb_array_length(items)
    then raise exception 'invalid_jig_identity' using errcode='22023'; end if;
  end loop;
  for item in select * from jsonb_array_elements(p_target) loop
    select j into prev from jsonb_array_elements(p_base) j where j->>'id'=item->>'id';
    select j into edited from jsonb_array_elements(p_next) j where j->>'id'=item->>'id';
    if prev is not null then
      if edited is null then continue; end if; -- explicit deletion
      foreach k in array allowed loop
        if (edited->k) is distinct from (prev->k) then
          item := case when edited ? k then jsonb_set(item,array[k],edited->k) else item-k end;
        end if;
      end loop;
    elsif edited is not null then
      raise exception 'conflicting_jig_identity' using errcode='22023';
    end if;
    result := result || jsonb_build_array(item);
  end loop;
  -- Only genuinely new jigs. An existing, unpublished jig stays in the draft.
  for edited in select j from jsonb_array_elements(p_next) j
    where not exists (select 1 from jsonb_array_elements(p_base) b where b->>'id'=j->>'id')
  loop
    select jsonb_object_agg(key,value) into item from jsonb_each(edited)
      where key = 'id' or key = any(allowed);
    result := result || jsonb_build_array(item);
  end loop;
  return result;
end $$;
revoke all on function ist_internal.jig_delta(jsonb,jsonb,jsonb) from public,anon,authenticated;

create function ist_internal.save_equipment_revision(p_version_id uuid, p_expected_revision integer, p_changes jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.layout_versions; saved public.layout_versions;
  working jsonb; shown jsonb; base jsonb; target jsonb; edited jsonb; jigs jsonb; old_jigs jsonb;
  change jsonb; sid text; di int; pi int; touched boolean; applied boolean := false;
  can_name boolean; can_jig boolean; mod_name text; renamed boolean := false;
  current_public boolean := false; skipped boolean := false; sync_state text := 'draft';
begin
  if auth.uid() is null then raise exception 'authentication_required' using errcode='42501'; end if;
  select * into v from public.layout_versions where id=p_version_id and deleted_at is null for update;
  if not found then raise exception 'version_not_found' using errcode='P0002'; end if;
  can_name := public.has_capability('lob.edit',v.model_id,v.id);
  mod_name := case when public.has_capability('equipment.edit',v.model_id,v.id) then 'EQUIPMENT' else 'JIG' end;
  can_jig := mod_name='EQUIPMENT' or public.has_capability('jig.edit',v.model_id,v.id);
  if (can_name or can_jig) is not true or public.can_view_model(v.model_id) is not true then raise exception 'capability_required' using errcode='42501'; end if;
  if v.status='ARCHIVED' then raise exception 'archived_version_is_immutable' using errcode='55000'; end if;
  if v.revision is distinct from p_expected_revision then raise exception 'revision_conflict' using errcode='40001'; end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes)=0 or
     (select count(distinct nullif(btrim(c->>'id'),'')) from jsonb_array_elements(p_changes) c)<>jsonb_array_length(p_changes)
  then raise exception 'invalid_station_changes' using errcode='22023'; end if;
  -- Serialize against a simultaneous Pushlist of another version of this model.
  select v.status='PUBLISHED' and m.current_published_version_id=v.id and v.published_snapshot is not null
    into current_public from public.models m
    where m.id=v.model_id and m.deleted_at is null and m.status='ACTIVE' for share;
  if not found then raise exception 'model_not_active' using errcode='55000'; end if;
  working := v.layout_data;
  if current_public then shown := v.published_snapshot; end if;
  for change in select * from jsonb_array_elements(p_changes) loop
    sid := change->>'id';
    select (min(n)-1)::integer into di from jsonb_array_elements(working->'processes') with ordinality as r(obj,n)
      where obj->>'id'=sid having count(*)=1;
    if di is null then raise exception 'unknown_or_duplicate_station' using errcode='22023'; end if;
    select (min(n)-1)::integer into pi from jsonb_array_elements(shown->'processes') with ordinality as r(obj,n)
      where obj->>'id'=sid having count(*)=1;
    base := working->'processes'->di;
    edited := base;
    target := shown->'processes'->pi;
    if change ? 'name' and change->'name' is distinct from base->'name' then
      if can_name is not true then raise exception 'lob_edit_required' using errcode='42501'; end if;
      if jsonb_typeof(change->'name') is distinct from 'string' or btrim(change->>'name')='' then
        raise exception 'station_name_required' using errcode='22023';
      end if;
      renamed := true;
      edited := jsonb_set(edited,'{name}',change->'name');
      target := jsonb_set(target,'{name}',change->'name');
    end if;
    old_jigs := coalesce(base->'jigs','[]'::jsonb);
    if change ? 'jigs' and change->'jigs' is distinct from old_jigs then
      if can_jig is not true then raise exception 'jig_edit_required' using errcode='42501'; end if;
      jigs := ist_internal.jig_delta(old_jigs,change->'jigs',old_jigs);
      edited := jsonb_set(edited,'{jigs}',jigs);
      if pi is not null then
        -- Existing private jigs cannot be copied just because one field was edited.
        if exists(select 1 from jsonb_array_elements(old_jigs) b
          join jsonb_array_elements(change->'jigs') a on a->>'id'=b->>'id'
          where a is distinct from b and not exists (
            select 1 from jsonb_array_elements(target->'jigs') t where t->>'id'=b->>'id'))
        then skipped := true; end if;
        jigs := ist_internal.jig_delta(old_jigs,change->'jigs',coalesce(target->'jigs','[]'::jsonb));
        target := jsonb_set(target,'{jigs}',jigs);
        if jsonb_array_length(jigs)>0 then target := target-'jigNotApplicable'; end if;
      end if;
      if jsonb_array_length(edited->'jigs')>0 then edited := edited-'jigNotApplicable'; end if;
    end if;
    if change ? 'jigNotApplicable' and (change->'jigNotApplicable'='true'::jsonb)
       is distinct from coalesce(base->'jigNotApplicable'='true'::jsonb,false) then
      if can_jig is not true then raise exception 'jig_edit_required' using errcode='42501'; end if;
      if change->'jigNotApplicable'='true'::jsonb then
        if jsonb_array_length(edited->'jigs')>0 then raise exception 'station_has_equipment' using errcode='22023'; end if;
        edited := edited || '{"jigNotApplicable":true}'::jsonb;
        if jsonb_array_length(coalesce(target->'jigs','[]'::jsonb))=0 then
          target := jsonb_set(target,'{jigNotApplicable}','true'::jsonb);
        else skipped := true; end if;
      else
        edited := edited-'jigNotApplicable'; target := target-'jigNotApplicable';
      end if;
    end if;
    touched := edited is distinct from base;
    if touched then
      working := jsonb_set(working,array['processes',di::text],edited);
      if pi is not null then
        shown := jsonb_set(shown,array['processes',pi::text],target);
      elsif current_public then skipped := true; end if;
      applied := true;
    end if;
  end loop;
  if not applied then raise exception 'no_equipment_changes' using errcode='22023'; end if;
  -- Unnumbered legacy layouts infer the row order from names on reload.
  if renamed and not exists (select 1 from jsonb_array_elements(working->'processes') r where r ? 'excelNo') then
    working := jsonb_set(working,'{manualProcessOrder}','true'::jsonb);
  end if;
  if renamed and current_public and shown->'processes' is distinct from v.published_snapshot->'processes'
     and not exists (select 1 from jsonb_array_elements(shown->'processes') r where r ? 'excelNo') then
    shown := jsonb_set(shown,'{manualProcessOrder}','true'::jsonb);
  end if;
  -- Keep the existing revision, audit and optimistic concurrency contract.
  select * into saved from public.save_layout_revision(v.id,p_expected_revision,working,
    case when renamed then 'LOB' else mod_name end,null);
  if current_public then
    if shown is distinct from v.published_snapshot then
      update public.layout_versions set published_snapshot=shown,
        published_revision=case when shown=saved.layout_data then saved.revision else v.published_revision end
        where id=v.id returning * into saved;
    end if;
    sync_state := case when skipped then 'partial' else 'live' end;
    perform public.write_audit('EQUIPMENT_SNAPSHOT_UPDATED','layout_version',v.id,v.model_id,v.id,
      jsonb_build_object('revision',saved.revision,'sync',sync_state,'stations',jsonb_array_length(p_changes)));
  end if;
  return jsonb_build_object('revision',saved.revision,'updated_at',saved.updated_at,'status',saved.status,
    'published_revision',saved.published_revision,'equipment_sync',sync_state);
end $$;
revoke all on function ist_internal.save_equipment_revision(uuid,integer,jsonb) from public,anon;
grant execute on function ist_internal.save_equipment_revision(uuid,integer,jsonb) to authenticated;

create function public.save_equipment_revision(p_version_id uuid,p_expected_revision integer,p_changes jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select ist_internal.save_equipment_revision(p_version_id,p_expected_revision,p_changes);
$$;
revoke all on function public.save_equipment_revision(uuid,integer,jsonb) from public,anon;
grant execute on function public.save_equipment_revision(uuid,integer,jsonb) to authenticated;
