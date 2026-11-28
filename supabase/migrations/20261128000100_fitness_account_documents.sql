-- Ernährungstagebuch/Tageswerte ("diary") und Trainingsprotokoll ("journal") je Konto,
-- damit Handy und PC denselben Verlauf sehen. Die Revision verhindert, dass ein Gerät
-- unbemerkt einen neueren Stand eines anderen Geräts überschreibt.
begin;

create table public.fitness_account_documents (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null,
  data jsonb not null,
  revision integer not null default 1,
  updated_at timestamptz not null default now(),
  primary key (owner_id, kind),
  constraint valid_document_kind check (kind in ('diary', 'journal')),
  constraint valid_document_data check (jsonb_typeof(data) = 'object'),
  constraint valid_document_size check (pg_column_size(data) <= 8388608)
);

create function public.fitness_account_document_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.owner_id := old.owner_id;
  new.kind := old.kind;
  new.revision := old.revision + 1;
  new.updated_at := now();
  return new;
end;
$$;

create trigger fitness_account_document_touch
before update on public.fitness_account_documents
for each row execute function public.fitness_account_document_touch();

revoke all on function public.fitness_account_document_touch() from public, anon, authenticated;

alter table public.fitness_account_documents enable row level security;
revoke all on public.fitness_account_documents from public, anon, authenticated;
grant select on public.fitness_account_documents to authenticated;
grant insert (kind, data), update (data) on public.fitness_account_documents to authenticated;

create policy fitness_document_read_own on public.fitness_account_documents
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy fitness_document_create_own on public.fitness_account_documents
  for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy fitness_document_update_own on public.fitness_account_documents
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

commit;
