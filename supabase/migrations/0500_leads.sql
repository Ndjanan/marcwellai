-- MARC-WELL AI · prospects (leads) — migration ADDITIVE.
-- Les prospects viennent du formulaire du site, de l'assistant du site et (plus tard) de WhatsApp.
-- Écriture : serveur uniquement (service role, via l'API). Lecture : membres de l'entreprise.

create table if not exists public.leads (
  id               uuid primary key default gen_random_uuid(),
  business_id      uuid not null references public.businesses(id) on delete cascade,
  session_id       text,                         -- session de l'assistant : un prospect = une ligne par session
  name             text,                         -- nom de la personne
  shop_name        text,                         -- nom du commerce
  activity         text,
  whatsapp         text,                         -- E.164 ; vide possible seulement pour un prospect de l'assistant
  need             text,
  offer            text not null default 'unknown'
                   check (offer in ('essentiel', 'assistant_site', 'suivi', 'audit', 'formation_equipe', 'unknown')),
  source           text not null default 'site_form' check (source in ('site_form', 'assistant', 'whatsapp', 'manual')),
  status           text not null default 'new'
                   check (status in ('new', 'demo_sent', 'appointment_set', 'quote_sent', 'client', 'lost')),
  sector           text,
  main_problem     text,
  messages_per_day text,
  availability     text,
  notes            text,
  demo_sent_at     timestamptz,
  appointment_requested_at timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint leads_whatsapp_e164 check (whatsapp is null or whatsapp ~ '^\+[1-9][0-9]{7,14}$'),
  constraint leads_whatsapp_required check (whatsapp is not null or source = 'assistant'),
  constraint leads_text_lengths check (
    coalesce(length(name), 0) <= 120 and coalesce(length(shop_name), 0) <= 160 and coalesce(length(activity), 0) <= 160
    and coalesce(length(need), 0) <= 1000 and coalesce(length(main_problem), 0) <= 500
    and coalesce(length(messages_per_day), 0) <= 80 and coalesce(length(availability), 0) <= 300
    and coalesce(length(notes), 0) <= 2000
  ),
  unique (business_id, session_id)
);
select public.attach_updated_at('public.leads'::regclass);
create index if not exists leads_business_created_idx on public.leads (business_id, created_at desc);
create index if not exists leads_business_status_idx on public.leads (business_id, status);

alter table public.leads enable row level security;
drop policy if exists leads_select_member on public.leads;
create policy leads_select_member on public.leads for select to authenticated
  using (business_id in (select unnest(public.my_business_ids())));
grant select on public.leads to authenticated;
grant all on public.leads to service_role;

-- Notification « nouveau prospect » (le propriétaire est alerté dans le tableau de bord).
alter table public.business_notifications drop constraint if exists business_notifications_kind_check;
alter table public.business_notifications add constraint business_notifications_kind_check
  check (kind in ('handover','new_order','order_paid','appointment_booked','appointment_cancelled','photo_no_match','customer_message','new_lead'));
