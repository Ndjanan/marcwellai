-- MARC-WELL AI · contenu du site et de l'assistant, géré depuis le tableau de bord. Migration ADDITIVE.
-- Rien de ce contenu n'est écrit dans le code : identité, services, solutions, démos, réalisations, compétences, témoignages.

-- 1) Réglages du site et de l'identité (une ligne par entreprise).
create table if not exists public.site_settings (
  business_id      uuid primary key references public.businesses(id) on delete cascade,
  brand_name       text not null default 'MARC-WELL AI',
  owner_name       text not null default 'Marc-Well',
  headline         text,                 -- grand titre de l'accueil
  tagline          text,                 -- phrase d'accroche courte
  hero_text        text,                 -- paragraphe sous le titre
  bio              text,                 -- présentation (À propos + assistant)
  photo_url        text,
  whatsapp_number  text,                 -- 237XXXXXXXXX, chiffres seulement
  phone_display    text,
  email            text,
  city             text,
  address          text,
  hours            text,
  socials          jsonb not null default '[]'::jsonb,   -- [{ "label": "LinkedIn", "url": "https://…" }]
  site_description text,                 -- description pour Google
  cta_title        text,
  cta_text         text,
  assistant_greeting text,               -- phrase d'accueil de l'assistant (facultatif)
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint site_whatsapp_digits check (whatsapp_number is null or whatsapp_number ~ '^[0-9]{8,15}$'),
  constraint site_socials_array check (jsonb_typeof(socials) = 'array' and jsonb_array_length(socials) <= 12),
  constraint site_photo_https check (photo_url is null or photo_url ~ '^https://'),
  constraint site_lengths check (
    length(brand_name) <= 80 and length(owner_name) <= 80 and coalesce(length(headline), 0) <= 200 and coalesce(length(tagline), 0) <= 300
    and coalesce(length(hero_text), 0) <= 1000 and coalesce(length(bio), 0) <= 4000 and coalesce(length(email), 0) <= 200
    and coalesce(length(hours), 0) <= 300 and coalesce(length(site_description), 0) <= 300 and coalesce(length(assistant_greeting), 0) <= 300
  )
);
select public.attach_updated_at('public.site_settings'::regclass);

-- 2) Contenus : une seule table, plusieurs sortes (service, solution, démo, réalisation, compétence, témoignage).
create table if not exists public.portfolio_items (
  id            uuid primary key default gen_random_uuid(),
  business_id   uuid not null references public.businesses(id) on delete cascade,
  kind          text not null check (kind in ('service', 'solution', 'demo', 'project', 'skill', 'testimonial')),
  title         text not null,            -- nom (ou auteur pour un témoignage)
  subtitle      text,                     -- phrase courte
  description   text,                     -- texte long (ou texte du témoignage)
  category      text,                     -- secteur / groupe de compétences / fonction de l'auteur
  price_label   text,                     -- ex. « 15 000 FCFA », « Sur devis » : affiché tel quel, jamais calculé
  status        text check (status is null or status in ('live', 'beta', 'dev', 'prototype', 'archived')),
  client_name   text,
  audience      text,
  features      jsonb not null default '[]'::jsonb,   -- liste « inclus »
  limits        jsonb not null default '[]'::jsonb,   -- liste « limites »
  problem       text,
  solution      text,
  result        text,
  delay         text,
  url           text,                     -- site ou produit
  demo_url      text,                     -- lien de démo
  image_url     text,
  parent_id     uuid references public.portfolio_items(id) on delete set null,   -- une démo appartient à une solution
  keywords      text[] not null default '{}',                                    -- aide l'assistant à choisir (secteurs, synonymes)
  sort_order    integer not null default 100,
  is_published  boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint portfolio_lists check (jsonb_typeof(features) = 'array' and jsonb_typeof(limits) = 'array' and jsonb_array_length(features) <= 30 and jsonb_array_length(limits) <= 30),
  constraint portfolio_https check ((url is null or url ~ '^https://') and (demo_url is null or demo_url ~ '^https://') and (image_url is null or image_url ~ '^https://')),
  constraint portfolio_lengths check (
    length(title) between 1 and 160 and coalesce(length(subtitle), 0) <= 300 and coalesce(length(description), 0) <= 4000
    and coalesce(length(category), 0) <= 120 and coalesce(length(price_label), 0) <= 120 and coalesce(length(client_name), 0) <= 160
    and coalesce(length(audience), 0) <= 300 and coalesce(length(problem), 0) <= 1000 and coalesce(length(solution), 0) <= 1000
    and coalesce(length(result), 0) <= 1000 and coalesce(length(delay), 0) <= 200 and coalesce(array_length(keywords, 1), 0) <= 30
  )
);
select public.attach_updated_at('public.portfolio_items'::regclass);
create index if not exists portfolio_items_business_kind_idx on public.portfolio_items (business_id, kind, sort_order);

alter table public.site_settings enable row level security;
alter table public.portfolio_items enable row level security;
drop policy if exists site_settings_select_member on public.site_settings;
create policy site_settings_select_member on public.site_settings for select to authenticated using (business_id in (select unnest(public.my_business_ids())));
drop policy if exists portfolio_items_select_member on public.portfolio_items;
create policy portfolio_items_select_member on public.portfolio_items for select to authenticated using (business_id in (select unnest(public.my_business_ids())));
grant select on public.site_settings, public.portfolio_items to authenticated;
grant all on public.site_settings, public.portfolio_items to service_role;

-- 3) Prospects : l'offre choisie devient un texte libre (le nom du service), et un champ « délai souhaité ».
alter table public.leads drop constraint if exists leads_offer_check;
alter table public.leads add column if not exists timeline text;
alter table public.leads drop constraint if exists leads_offer_length;
alter table public.leads add constraint leads_offer_length check (length(offer) <= 160 and coalesce(length(timeline), 0) <= 160);
