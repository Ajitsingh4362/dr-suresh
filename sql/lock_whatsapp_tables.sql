-- Locks the three WhatsApp tables (the same as step 3 of whatsapp_scheduler.sql).
-- Run once in Supabase Dashboard -> SQL Editor. It changes no data.
--
-- whatsapp_auth holds the clinic's live WhatsApp login, and the logs hold
-- patients' numbers and messages. The website's public key is visible to
-- everyone, so without this anyone could read them. The website never reads
-- these tables. The WhatsApp service does, with the service_role key, which is
-- not affected; Render must have SUPABASE_SERVICE_ROLE_KEY set before this is
-- run (https://dr-suresh-whatsapp.onrender.com/push/key then doesn't answer
-- with "SUPABASE_SERVICE_ROLE_KEY is not set").

alter table whatsapp_auth enable row level security;
alter table whatsapp_message_log enable row level security;
alter table whatsapp_notification_log enable row level security;
revoke all on whatsapp_auth, whatsapp_message_log, whatsapp_notification_log from anon, authenticated;

-- Should show "locked" three times
select relname as table_name,
       case when relrowsecurity and not has_table_privilege('anon', oid, 'select') then 'locked' else 'OPEN' end as status
  from pg_class
 where oid in ('whatsapp_auth'::regclass, 'whatsapp_message_log'::regclass, 'whatsapp_notification_log'::regclass);
