-- Public gallery of AI-generated 3D explanations. Written only by the `explain`
-- Edge Function (service role); anyone can read.
create table public.explanations (
  id uuid primary key default gen_random_uuid(),
  question text not null check (char_length(question) between 3 and 200),
  q_norm text not null unique,
  title text not null,
  scene jsonb not null,
  lang text not null default 'es',
  views integer not null default 1,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index explanations_created_at_idx on public.explanations (created_at desc);

alter table public.explanations enable row level security;

create policy "explanations are public to read"
  on public.explanations for select
  to anon, authenticated
  using (true);

-- No insert/update/delete policies: only the service role (Edge Functions) writes.

create or replace function public.bump_views(p_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.explanations set views = views + 1 where id = p_id;
$$;
revoke all on function public.bump_views(uuid) from public, anon, authenticated;

-- Live gallery
alter publication supabase_realtime add table public.explanations;

-- Narration audio, public to play, written only by the `speak` function.
insert into storage.buckets (id, name, public)
values ('voice', 'voice', true)
on conflict (id) do nothing;
