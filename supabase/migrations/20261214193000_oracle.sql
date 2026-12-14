-- Private metadata only. Deleting a project never deletes personal_tasks.
create table if not exists public.prodesk_oracle (
 telegram_user_id bigint primary key,
 revision bigint not null default 0,
 projects jsonb not null default '[]'::jsonb check (jsonb_typeof(projects)='array')
);
alter table public.prodesk_oracle enable row level security;
revoke all on public.prodesk_oracle from anon, authenticated, public;
grant select,insert,update on public.prodesk_oracle to service_role;
