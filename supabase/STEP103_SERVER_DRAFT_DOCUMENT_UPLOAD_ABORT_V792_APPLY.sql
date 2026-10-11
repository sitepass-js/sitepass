-- SitePass OFFICIAL STEP103 v792
-- Draft canonical document upload ABORT only.
-- Production execution requires explicit deployment approval.

begin;

do $guard$
begin
  if to_regprocedure(
       'public.sitepass_abort_equipment_document_upload_v1(uuid)'
     ) is not null
  then
    raise exception 'STEP103_ABORT_FUNCTION_ALREADY_EXISTS';
  end if;
end
$guard$;

create function public.sitepass_abort_equipment_document_upload_v1(
  p_version_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth, storage, pg_temp
as $function$
declare
  v_equipment_id uuid;
  v_document_id uuid;
  v_current_version_id uuid;

  v_file_count integer := 0;
  v_non_pending_count integer := 0;
  v_storage_count integer := 0;

  v_external_ref_count bigint := 0;
  v_deleted_document boolean := false;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED'
      using errcode='42501';
  end if;

  if p_version_id is null then
    raise exception 'VERSION_ID_REQUIRED'
      using errcode='22023';
  end if;

  select
    e.equipment_id,
    d.document_id,
    d.current_version_id
  into
    v_equipment_id,
    v_document_id,
    v_current_version_id
  from public.sitepass_equipment_document_versions v
  join public.sitepass_equipment_documents d
    on d.document_id = v.document_id
  join public.sitepass_equipment_items e
    on e.equipment_id = d.equipment_id
  where v.version_id = p_version_id
    and public.sitepass_is_equipment_owner(e.equipment_id)
    and e.lifecycle_status = 'draft'
    and coalesce(e.is_deleted,false) = false
  for update of v,d,e;

  if not found then
    if not exists (
      select 1
      from public.sitepass_equipment_document_versions v
      where v.version_id = p_version_id
    )
    then
      return jsonb_build_object(
        'ok',true,
        'version_id',p_version_id,
        'idempotent',true,
        'already_absent',true,
        'business_current_changed',false
      );
    end if;

    raise exception 'DRAFT_UPLOAD_VERSION_NOT_FOUND_OR_FORBIDDEN'
      using errcode='42501';
  end if;

  if v_current_version_id is not null then
    raise exception 'ABORT_REQUIRES_NO_CURRENT_VERSION'
      using errcode='22023';
  end if;

  perform 1
  from public.sitepass_equipment_document_files f
  where f.version_id = p_version_id
  order by f.file_id
  for update;

  select
    count(*)::integer,
    count(*) filter(
      where verification_status <> 'pending'
    )::integer
  into
    v_file_count,
    v_non_pending_count
  from public.sitepass_equipment_document_files
  where version_id = p_version_id;

  if v_file_count < 1 then
    raise exception 'NO_PENDING_FILES_TO_ABORT'
      using errcode='22023';
  end if;

  if v_non_pending_count > 0 then
    raise exception 'ABORT_ONLY_PENDING_FILES'
      using errcode='22023';
  end if;

  select count(*)::integer
  into v_storage_count
  from storage.objects o
  join public.sitepass_equipment_document_files f
    on f.storage_bucket = o.bucket_id
   and f.storage_path = o.name
  where f.version_id = p_version_id;

  if v_storage_count > 0 then
    raise exception 'STORAGE_OBJECTS_MUST_BE_REMOVED_FIRST'
      using errcode='22023';
  end if;

  select
    (
      (
        select count(*)
        from public.sitepass_equipment_document_file_migrations m
        join public.sitepass_equipment_document_files f
          on f.file_id = m.file_id
        where f.version_id = p_version_id
      )
      +
      (
        select count(*)
        from public.sitepass_recipient_share_events_v2 ev
        join public.sitepass_equipment_document_files f
          on f.file_id = ev.file_id
        where f.version_id = p_version_id
      )
      +
      (
        select count(*)
        from public.sitepass_recipient_share_documents_v2 sd
        where sd.version_id = p_version_id
      )
    )::bigint
  into v_external_ref_count;

  if v_external_ref_count > 0 then
    raise exception 'PENDING_VERSION_HAS_EXTERNAL_REFERENCES'
      using errcode='23503';
  end if;

  delete from public.sitepass_equipment_document_files
  where version_id = p_version_id;

  delete from public.sitepass_equipment_document_versions
  where version_id = p_version_id
    and document_id = v_document_id;

  if
    not exists (
      select 1
      from public.sitepass_equipment_document_versions v
      where v.document_id = v_document_id
    )

    and not exists (
      select 1
      from public.sitepass_member_link_chat_messages m
      where m.document_id = v_document_id
    )

    and not exists (
      select 1
      from public.sitepass_member_notifications_v2 n
      where n.document_id = v_document_id
    )

    and not exists (
      select 1
      from public.sitepass_recipient_share_documents_v2 sd
      where sd.document_id = v_document_id
    )

    and not exists (
      select 1
      from public.sitepass_recipient_share_events_v2 ev
      where ev.document_id = v_document_id
    )
  then
    delete from public.sitepass_equipment_documents
    where document_id = v_document_id
      and current_version_id is null;

    v_deleted_document := found;
  end if;

  return jsonb_build_object(
    'ok',true,
    'equipment_id',v_equipment_id,
    'document_id',v_document_id,
    'version_id',p_version_id,
    'idempotent',false,
    'deleted_file_rows',v_file_count,
    'deleted_version_row',true,
    'deleted_empty_document_row',v_deleted_document,
    'business_current_changed',false
  );
end;
$function$;

revoke all
on function public.sitepass_abort_equipment_document_upload_v1(uuid)
from public;

revoke all
on function public.sitepass_abort_equipment_document_upload_v1(uuid)
from anon;

revoke all
on function public.sitepass_abort_equipment_document_upload_v1(uuid)
from service_role;

grant execute
on function public.sitepass_abort_equipment_document_upload_v1(uuid)
to authenticated;

commit;