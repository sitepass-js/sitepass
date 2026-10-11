-- SitePass OFFICIAL STEP103 v792 ROLLBACK
-- Removes only STEP103 draft-upload abort RPC.
-- Idempotent: safe when the STEP103 RPC is already absent.

begin;

drop function
if exists public.sitepass_abort_equipment_document_upload_v1(uuid);

commit;