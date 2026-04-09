-- Existing table detected: public.incidents
-- Current key columns already present:
-- id uuid primary key
-- incident_number text unique
-- priority, affected_system, reported_by, assigned_to, description,
-- root_cause, resolution, status, response_time, entire_json,
-- created_at, updated_at, checklist_state, last_reminded_at, sla_status,
-- escalation_triggered
--
-- This migration only adds the missing columns needed by the current app
-- and creates the pgvector-backed RAG store.

create extension if not exists vector;
create extension if not exists pgcrypto;

alter table public.incidents
  add column if not exists reminder_at timestamptz,
  add column if not exists reminder_note text,
  add column if not exists gate_state jsonb default '{}'::jsonb,
  add column if not exists rag_content text,
  add column if not exists embedding_synced_at timestamptz;

update public.incidents
set
  gate_state = coalesce(gate_state, '{}'::jsonb),
  rag_content = coalesce(rag_content, description),
  updated_at = coalesce(updated_at, now())
where
  gate_state is null
  or updated_at is null;

create index if not exists idx_incidents_status on public.incidents (status);
create index if not exists idx_incidents_priority on public.incidents (priority);
create index if not exists idx_incidents_assigned_to on public.incidents (assigned_to);
create index if not exists idx_incidents_reminder_at on public.incidents (reminder_at);
create index if not exists idx_incidents_embedding_synced_at on public.incidents (embedding_synced_at);

-- Separate vector table for incident RAG memory.
-- This matches the current app code and keeps embeddings out of the main table.
create table if not exists public.incident_knowledge (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.incidents(id) on delete cascade,
  incident_number text not null,
  title text not null,
  content text not null,
  content_type text not null default 'incident_resolution_memory',
  metadata jsonb not null default '{}'::jsonb,
  embedding vector(1024) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (incident_id)
);

create index if not exists idx_incident_knowledge_incident_id
  on public.incident_knowledge (incident_id);

create index if not exists idx_incident_knowledge_incident_number
  on public.incident_knowledge (incident_number);

create index if not exists idx_incident_knowledge_embedding
  on public.incident_knowledge
  using ivfflat (embedding vector_cosine_ops)
  with (lists = 100);

create or replace function public.update_updated_at_column()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists incidents_set_updated_at on public.incidents;
create trigger incidents_set_updated_at
before update on public.incidents
for each row
execute function public.update_updated_at_column();

drop trigger if exists incident_knowledge_set_updated_at on public.incident_knowledge;
create trigger incident_knowledge_set_updated_at
before update on public.incident_knowledge
for each row
execute function public.update_updated_at_column();

create or replace function public.upsert_incident_knowledge(
  p_incident_id uuid,
  p_incident_number text,
  p_title text,
  p_content text,
  p_content_type text,
  p_metadata jsonb,
  p_embedding_text text
)
returns void
language plpgsql
security definer
as $$
begin
  insert into public.incident_knowledge (
    incident_id,
    incident_number,
    title,
    content,
    content_type,
    metadata,
    embedding
  )
  values (
    p_incident_id,
    p_incident_number,
    p_title,
    p_content,
    p_content_type,
    coalesce(p_metadata, '{}'::jsonb),
    p_embedding_text::vector
  )
  on conflict (incident_id) do update
  set
    incident_number = excluded.incident_number,
    title = excluded.title,
    content = excluded.content,
    content_type = excluded.content_type,
    metadata = excluded.metadata,
    embedding = excluded.embedding,
    updated_at = now();

  update public.incidents
  set
    rag_content = p_content,
    embedding_synced_at = now()
  where id = p_incident_id;
end;
$$;

create or replace function public.match_incident_knowledge(
  query_embedding_text text,
  match_count int default 5
)
returns table (
  id uuid,
  incident_number text,
  description text,
  priority text,
  status text,
  assigned_to text,
  affected_system text,
  resolution text,
  root_cause text,
  created_at timestamptz,
  similarity double precision
)
language sql
stable
as $$
  select
    i.id,
    i.incident_number,
    i.description,
    i.priority,
    i.status,
    i.assigned_to,
    i.affected_system,
    i.resolution,
    i.root_cause,
    i.created_at,
    1 - (k.embedding <=> query_embedding_text::vector) as similarity
  from public.incident_knowledge k
  join public.incidents i on i.id = k.incident_id
  order by k.embedding <=> query_embedding_text::vector
  limit greatest(match_count, 1);
$$;

alter table public.incidents enable row level security;
alter table public.incident_knowledge enable row level security;

drop policy if exists "demo_read_incidents" on public.incidents;
create policy "demo_read_incidents"
on public.incidents
for select
to anon, authenticated
using (true);

drop policy if exists "demo_read_incident_knowledge" on public.incident_knowledge;
create policy "demo_read_incident_knowledge"
on public.incident_knowledge
for select
to anon, authenticated
using (true);
