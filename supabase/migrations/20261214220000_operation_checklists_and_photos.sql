-- Extend existing operations; do not rewrite bookings or past work.
create function public.valid_stay_checklist_items(p_items jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare item jsonb; seen text[] := '{}';
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 30 then return false; end if;
  for item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(item) is distinct from 'object'
      or jsonb_typeof(item->'id') is distinct from 'string'
      or jsonb_typeof(item->'label') is distinct from 'string'
      or (item->>'id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or length(btrim(item->>'label')) not between 1 and 200
      or (item->>'id') = any(seen)
      or exists(select 1 from jsonb_object_keys(item) k where k not in ('id','label')) then return false; end if;
    seen := array_append(seen,item->>'id');
  end loop;
  return true;
end $$;

create table public.stay_operation_checklist_templates (
  property_id uuid primary key references public.properties(id) on delete cascade,
  items jsonb not null default '[]' check(public.valid_stay_checklist_items(items)),
  revision integer not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.stay_operation_checklist_templates enable row level security;
create policy "Owners read their operation checklist" on public.stay_operation_checklist_templates
  for select to authenticated using(public.owns_property(property_id));
revoke all on public.stay_operation_checklist_templates from public,anon,authenticated;
grant select on public.stay_operation_checklist_templates to authenticated;
grant all on public.stay_operation_checklist_templates to service_role;

create function public.save_stay_operation_checklist_template(p_property uuid,p_revision integer,p_items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare existing public.stay_operation_checklist_templates; normalized jsonb;
begin
  if auth.uid() is null or not public.owns_property(p_property) then raise exception 'Anläggningen saknas'; end if;
  if not public.valid_stay_checklist_items(p_items) then raise exception 'Välj högst 30 punkter med 1–200 tecken per punkt'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',value->>'id','label',btrim(value->>'label')) order by ord),'[]')
    into normalized from jsonb_array_elements(p_items) with ordinality as x(value,ord);
  -- The property row serializes first-time saves as well as later template edits.
  perform 1 from public.properties where id=p_property for update;
  select * into existing from public.stay_operation_checklist_templates where property_id=p_property for update;
  if coalesce(existing.revision,0) is distinct from p_revision then raise exception 'Checklistan har ändrats. Hämta senaste versionen och försök igen.'; end if;
  insert into public.stay_operation_checklist_templates(property_id,items) values(p_property,normalized)
    on conflict(property_id) do update set items=excluded.items,revision=stay_operation_checklist_templates.revision+1,updated_at=now()
    returning * into existing;
  return to_jsonb(existing);
end $$;
revoke all on function public.save_stay_operation_checklist_template(uuid,integer,jsonb) from public,anon;
grant execute on function public.save_stay_operation_checklist_template(uuid,integer,jsonb) to authenticated;

alter table public.stay_operations
  add column checklist jsonb not null default '[]' check(jsonb_typeof(checklist)='array' and jsonb_array_length(checklist)<=30),
  add column checklist_template_revision integer,
  add column issues jsonb not null default '[]' check(jsonb_typeof(issues)='array' and jsonb_array_length(issues)<=30);

create function public.snapshot_stay_cleaning_checklist() returns trigger
language plpgsql security definer set search_path = '' as $$
declare template public.stay_operation_checklist_templates;
begin
  if new.kind='cleaning' then
    select * into template from public.stay_operation_checklist_templates where property_id=new.property_id;
    if found then
      select coalesce(jsonb_agg(value||jsonb_build_object('checked',false) order by ord),'[]')
        into new.checklist from jsonb_array_elements(template.items) with ordinality as x(value,ord);
      new.checklist_template_revision := template.revision;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.snapshot_stay_cleaning_checklist() from public,anon,authenticated;
create trigger snapshot_stay_cleaning_checklist before insert on public.stay_operations
  for each row execute function public.snapshot_stay_cleaning_checklist();

-- Internal photographs must never use the public unit-images/addon-images buckets.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('operation-issue-photos','operation-issue-photos',false,6291456,array['image/jpeg','image/png','image/webp','image/avif'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create function public.can_access_operation_issue_photo(p_name text,p_write boolean) returns boolean
language sql stable security invoker set search_path = '' as $$
  select auth.uid() is not null
    and p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|avif)$'
    and exists(select 1 from public.stay_operations o join public.bookings b on b.id=o.booking_id
      where b.property_id=o.property_id and o.property_id::text=split_part(p_name,'/',1) and o.id::text=split_part(p_name,'/',2)
      and public.owns_property(o.property_id) and o.kind='cleaning'
      and (not p_write or (o.status<>'done' and b.status='confirmed'
        and (o.details->>'unit_id') is not distinct from b.unit_id::text
        and (o.details->>'checkout_date') is not distinct from b.checkout_date::text)));
$$;
revoke all on function public.can_access_operation_issue_photo(text,boolean) from public,anon;
grant execute on function public.can_access_operation_issue_photo(text,boolean) to authenticated;
-- Serialize orphan cleanup with the report RPC on the same operation row. A
-- lost response must not let cleanup delete a photo while its report commits.
create function public.can_remove_unattached_operation_photo(p_name text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare operation public.stay_operations;
begin
  if auth.uid() is null or not public.can_access_operation_issue_photo(p_name,false) then return false; end if;
  select * into operation from public.stay_operations
    where property_id::text=split_part(p_name,'/',1) and id::text=split_part(p_name,'/',2) for update;
  if not found or not public.owns_property(operation.property_id) then return false; end if;
  return not exists(select 1 from jsonb_array_elements(operation.issues) issue where issue->>'photo_path'=p_name);
end $$;
revoke all on function public.can_remove_unattached_operation_photo(text) from public,anon;
grant execute on function public.can_remove_unattached_operation_photo(text) to authenticated;
create policy "Owners read operation photos" on storage.objects for select to authenticated
  using(bucket_id='operation-issue-photos' and public.can_access_operation_issue_photo(name,false));
create policy "Owners upload operation photos" on storage.objects for insert to authenticated
  with check(bucket_id='operation-issue-photos' and public.can_access_operation_issue_photo(name,true));
create policy "Owners remove unattached operation photos" on storage.objects for delete to authenticated
  using(bucket_id='operation-issue-photos' and public.can_remove_unattached_operation_photo(name));
-- No UPDATE policy: uploaded originals cannot be overwritten.

create or replace function public.change_stay_operation(p_id uuid,p_revision integer,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare o public.stay_operations;b public.bookings;changed boolean;event jsonb;v_status text;today date;template public.stay_operation_checklist_templates;item jsonb;v_issue jsonb;v_id uuid;v_photo text;
begin
 if auth.uid() is null then raise exception 'Logga in'; end if;
 select * into o from public.stay_operations where id=p_id for update;
 if not found or not public.owns_property(o.property_id) then raise exception 'Uppgiften saknas'; end if;
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>8000 then raise exception 'Ogiltiga uppgifter'; end if;
 -- An acknowledged or retried issue is the same immutable log entry, not a second issue.
 if p_action='issue' then
  select value into v_issue from jsonb_array_elements(o.issues) where value->>'id'=p_data->>'issue_id';
  if found then
   if v_issue->>'description' is distinct from btrim(p_data->>'description') or v_issue->>'photo_path' is distinct from nullif(p_data->>'photo_path','') then raise exception 'Avvikelsen har redan sparats med andra uppgifter'; end if;
   return to_jsonb(o);
  end if;
 end if;
 if p_revision is distinct from o.revision then raise exception 'Uppgiften har ändrats. Läs senaste versionen och försök igen.'; end if;
 select * into b from public.bookings where id=o.booking_id for share;
 if not found or b.property_id is distinct from o.property_id then raise exception 'Bokningen tillhör inte uppgiftens anläggning'; end if;
 if b.status<>'confirmed' then raise exception 'Bokningen är avbokad. Historiken finns kvar.'; end if;
 changed:=(o.details->>'unit_id') is distinct from b.unit_id::text or (o.details->>'checkout_date') is distinct from b.checkout_date::text or (o.kind='addon' and (o.details->>'checkin_date') is distinct from b.checkin_date::text);
 if jsonb_array_length(o.history)>=500 then raise exception 'Historiken är full'; end if;
 today:=(now() at time zone 'Europe/Stockholm')::date;
 if p_action='reset' then
  if coalesce(length(trim(p_data->>'note')),0) not between 1 and 2000 then raise exception 'Beskriv varför uppgiften öppnas igen'; end if;
  event:=jsonb_build_object('label','Öppnad igen med aktuell bokning','note',trim(p_data->>'note'),'previous_basis',jsonb_build_object('unit_id',o.details->'unit_id','checkin_date',o.details->'checkin_date','checkout_date',o.details->'checkout_date'),'previous_status',o.status,'previous_checklist',o.checklist,'previous_checklist_template_revision',o.checklist_template_revision);
  o.details:=o.details||jsonb_build_object('unit_id',b.unit_id,'checkin_date',b.checkin_date,'checkout_date',b.checkout_date);
  if o.kind='cleaning' then o.due_date:=b.checkout_date;
  elsif o.details->>'fulfillment_type' in ('each_morning','departure') then
   if nullif(p_data->>'due_date','') is not null then o.due_date:=(p_data->>'due_date')::date; end if;
   if o.due_date<=b.checkin_date or o.due_date>b.checkout_date then
    raise exception 'Välj ett nytt leveransdatum efter ankomst och senast på avresedagen. Kontrollera köpet med gästen.';
   end if;
  else o.due_date:=b.checkin_date; end if;
  select coalesce(jsonb_agg((value-'checked_at'-'checked_by')||jsonb_build_object('checked',false) order by ord),'[]')
    into o.checklist from jsonb_array_elements(o.checklist) with ordinality as x(value,ord);
  o.status:='pending';
 elsif changed then raise exception 'Bokningens datum eller boende har ändrats. Anpassa uppgiften först.';
 elsif p_action='assign' then
  if o.status='done' then raise exception 'Öppna uppgiften igen före ändring'; end if;
  if coalesce(length(trim(p_data->>'assigned_to')),0)>200 then raise exception 'Namnet är för långt'; end if;
  o.assigned_to:=coalesce(trim(p_data->>'assigned_to'),'');
  if o.kind='addon' and nullif(p_data->>'due_date','') is not null then
   o.due_date:=(p_data->>'due_date')::date;
   if o.due_date<b.checkin_date or o.due_date>b.checkout_date or (o.details->>'fulfillment_type'='each_morning' and o.due_date=b.checkin_date) then raise exception 'Leveransdatum ska vara under vistelsen; morgonleverans sker efter ankomst'; end if;
  end if;
  event:=jsonb_build_object('label','Ansvarig och planering uppdaterad','assigned_to',o.assigned_to,'due_date',o.due_date);
 elsif p_action in ('attach_checklist','checklist','issue') then
  if o.kind<>'cleaning' then raise exception 'Åtgärden gäller bara städuppgifter'; end if;
  if o.status='done' then raise exception 'Öppna uppgiften igen före ändring'; end if;
  if p_action='attach_checklist' then
   if jsonb_array_length(o.checklist)>0 then raise exception 'Uppgiften har redan en checklista'; end if;
   select * into template from public.stay_operation_checklist_templates where property_id=o.property_id;
   if not found or jsonb_array_length(template.items)=0 then raise exception 'Spara först en checklista för anläggningen'; end if;
   select jsonb_agg(value||jsonb_build_object('checked',false) order by ord) into o.checklist from jsonb_array_elements(template.items) with ordinality as x(value,ord);
   o.checklist_template_revision:=template.revision;
   event:=jsonb_build_object('label','Anläggningens checklista kopplad','template_revision',template.revision);
  elsif p_action='checklist' then
   if jsonb_typeof(p_data->'checked') is distinct from 'boolean' then raise exception 'Välj om punkten är klar'; end if;
   select value into item from jsonb_array_elements(o.checklist) where value->>'id'=p_data->>'item_id';
   if not found then raise exception 'Checklistepunkten saknas'; end if;
   select jsonb_agg(case when value->>'id'=p_data->>'item_id' then value||jsonb_build_object('checked',p_data->'checked','checked_at',now(),'checked_by',auth.uid()) else value end order by ord)
     into o.checklist from jsonb_array_elements(o.checklist) with ordinality as x(value,ord);
   event:=jsonb_build_object('label',case when (p_data->>'checked')::boolean then 'Checklistepunkt klar' else 'Checklistepunkt återställd' end,'note',item->>'label','item_id',item->>'id');
  else
   if jsonb_typeof(p_data->'description') is distinct from 'string' or coalesce(length(btrim(p_data->>'description')),0) not between 1 and 2000 then raise exception 'Beskriv avvikelsen med 1–2000 tecken'; end if;
   if jsonb_array_length(o.issues)>=30 then raise exception 'Uppgiften har redan 30 avvikelser'; end if;
   v_id:=(p_data->>'issue_id')::uuid;
   if v_id is null then raise exception 'Avvikelsens id saknas'; end if;
   v_photo:=nullif(p_data->>'photo_path','');
   if v_photo is not null and (v_photo !~ ('^'||o.property_id::text||'/'||o.id::text||'/'||v_id::text||'\.(jpg|png|webp|avif)$')
     or not exists(select 1 from storage.objects where bucket_id='operation-issue-photos' and name=v_photo)) then raise exception 'Bilden tillhör inte den här avvikelsen'; end if;
   v_issue:=jsonb_build_object('id',v_id,'description',btrim(p_data->>'description'),'photo_path',v_photo,'created_at',now(),'created_by',auth.uid(),'unit_id',b.unit_id,'unit_name',(select name from public.units where id=b.unit_id),'checkin_date',b.checkin_date,'checkout_date',b.checkout_date);
   o.issues:=o.issues||jsonb_build_array(v_issue);
   event:=jsonb_build_object('label','Avvikelse dokumenterad','note',btrim(p_data->>'description'),'issue_id',v_id);
  end if;
 elsif p_action='status' then
  v_status:=p_data->>'status';
  if not ((o.status='pending' and v_status='in_progress') or (o.status='in_progress' and v_status='done')) then raise exception 'Statusändringen är inte tillåten'; end if;
  if v_status='done' and o.kind='cleaning' and b.checkout_date>today and b.stay_status<>'checked_out' then raise exception 'Bekräfta först gästens utcheckning'; end if;
  if coalesce(length(trim(p_data->>'note')),0) not between 1 and 2000 then raise exception 'Skriv en kort arbetsanteckning'; end if;
  if v_status='done' and o.kind='cleaning' and exists(select 1 from jsonb_array_elements(o.checklist) as checklist_row(value) where (checklist_row.value->>'checked')::boolean is distinct from true) then raise exception 'Gör klart checklistans punkter först'; end if;
  o.status:=v_status;event:=jsonb_build_object('label',case when v_status='in_progress' then 'Arbetet påbörjat' when o.kind='cleaning' then 'Städningen klar' else 'Tillvalet levererat' end,'note',trim(p_data->>'note'));
 else raise exception 'Okänd åtgärd'; end if;
 o.history:=o.history||jsonb_build_array(event||jsonb_build_object('at',now(),'actor_id',auth.uid(),'assigned_to',o.assigned_to));
 update public.stay_operations set details=o.details,due_date=o.due_date,status=o.status,assigned_to=o.assigned_to,history=o.history,checklist=o.checklist,checklist_template_revision=o.checklist_template_revision,issues=o.issues,revision=revision+1,updated_at=now() where id=p_id returning * into o;
 return to_jsonb(o);
end $$;
revoke all on function public.change_stay_operation(uuid,integer,text,jsonb) from public,anon;
grant execute on function public.change_stay_operation(uuid,integer,text,jsonb) to authenticated;
