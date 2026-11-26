-- =====================================================================
-- 018 — Brand-specific UIDs (Feature 1)
-- Gives each brand its own short uppercase code (2–4 chars, e.g. LS, RW),
-- tracks per-(brand, garment_type) counters atomically, updates
-- next_article_code() to issue collision-free brand-prefixed codes,
-- and updates match_bill_line() to recognise any brand code on bills.
-- =====================================================================

-- 1. Add brands.code and backfill existing brands cleanly
alter table brands add column if not exists code text;

do $$
declare
  r record;
  words text[];
  raw_letters text;
  base text;
  cand text;
  n integer;
begin
  -- Reserve 'LS' for Leaf Star if present and uncoded
  update brands
     set code = 'LS'
   where lower(trim(name)) = 'leaf star'
     and (code is null or trim(code) = '')
     and not exists (select 1 from brands b2 where upper(trim(b2.code)) = 'LS');

  for r in
    select id, name, code
      from brands
     order by created_at, id
  loop
    if r.code is not null and trim(r.code) <> '' then
      cand := upper(trim(r.code));
    elsif lower(trim(r.name)) = 'leaf star' and not exists (select 1 from brands b2 where upper(trim(b2.code)) = 'LS' and b2.id <> r.id) then
      cand := 'LS';
    else
      words := regexp_split_to_array(upper(regexp_replace(trim(r.name), '[^A-Za-z0-9]+', ' ', 'g')), '\s+');
      raw_letters := upper(regexp_replace(r.name, '[^A-Za-z0-9]', '', 'g'));
      if array_length(words, 1) >= 2 and words[1] <> '' and words[2] <> '' then
        base := left(
          (select string_agg(left(w, 1), '') from unnest(words) as w where w <> ''),
          4
        );
      else
        base := left(raw_letters, 3);
      end if;
      if length(base) < 2 then
        base := left(raw_letters || 'XX', 2);
      end if;
      if base !~ '^[A-Z]' then
        base := left('B' || base, 3);
      end if;

      cand := base;
      n := 2;
      while exists (select 1 from brands b2 where upper(trim(b2.code)) = cand and b2.id <> r.id) loop
        cand := left(base, 4 - length(n::text)) || n::text;
        n := n + 1;
      end loop;
    end if;

    update brands set code = cand where id = r.id;
  end loop;
end $$;

alter table brands alter column code set not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'brands_code_format') then
    alter table brands add constraint brands_code_format check (code ~ '^[A-Z][A-Z0-9]{1,3}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'brands_code_key') then
    alter table brands add constraint brands_code_key unique (code);
  end if;
end $$;

-- Auto-assign or normalise brands.code on insert/update
create or replace function assign_brand_code() returns trigger
language plpgsql as $$
declare
  words text[];
  raw_letters text;
  base text;
  cand text;
  n integer := 2;
begin
  if new.code is null or trim(new.code) = '' then
    if lower(trim(new.name)) = 'leaf star'
       and not exists (select 1 from brands b where b.code = 'LS' and b.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000')) then
      new.code := 'LS';
      return new;
    end if;

    words := regexp_split_to_array(upper(regexp_replace(trim(new.name), '[^A-Za-z0-9]+', ' ', 'g')), '\s+');
    raw_letters := upper(regexp_replace(new.name, '[^A-Za-z0-9]', '', 'g'));
    if array_length(words, 1) >= 2 and words[1] <> '' and words[2] <> '' then
      base := left(
        (select string_agg(left(w, 1), '') from unnest(words) as w where w <> ''),
        4
      );
    else
      base := left(raw_letters, 3);
    end if;
    if length(base) < 2 then
      base := left(raw_letters || 'XX', 2);
    end if;
    if base !~ '^[A-Z]' then
      base := left('B' || base, 3);
    end if;

    cand := base;
    while exists (select 1 from brands b where b.code = cand and b.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000')) loop
      cand := left(base, 4 - length(n::text)) || n::text;
      n := n + 1;
    end loop;
    new.code := cand;
  else
    new.code := upper(trim(new.code));
    if new.code !~ '^[A-Z][A-Z0-9]{1,3}$' then
      raise exception 'Brand code must be 2 to 4 letters or digits, starting with a letter';
    end if;
  end if;

  return new;
end $$;

drop trigger if exists trg_brands_code on brands;
create trigger trg_brands_code before insert or update on brands
  for each row execute function assign_brand_code();

-- 2. Atomic per-brand, per-garment-type UID counter table
create table if not exists brand_uid_counters (
  brand_id     uuid not null references brands(id) on delete cascade,
  garment_type text not null check (garment_type in ('SH', 'PN')),
  last_number  integer not null default 0 check (last_number >= 0),
  primary key (brand_id, garment_type)
);

alter table brand_uid_counters enable row level security;
drop policy if exists admin_all on brand_uid_counters;
create policy admin_all on brand_uid_counters for all using (is_admin()) with check (is_admin());
revoke all on brand_uid_counters from anon;

-- 3. Replace next_article_code with brand-aware atomic generator
drop function if exists next_article_code(text);

create or replace function next_article_code(p_type text, p_brand_id uuid default null) returns text
language plpgsql volatile as $$
declare
  t text := upper(trim(coalesce(p_type, '')));
  v_brand_id uuid := p_brand_id;
  v_prefix text;
  v_existing_max integer;
  v_next integer;
  v_candidate text;
begin
  if not is_admin() then raise exception 'Not allowed'; end if;
  if t not in ('SH', 'PN') then raise exception 'Unknown article type'; end if;

  if v_brand_id is null then
    select id, code into v_brand_id, v_prefix from brands where code = 'LS' limit 1;
    if v_brand_id is null then
      select id, code into v_brand_id, v_prefix from brands order by created_at, id limit 1;
    end if;
  else
    select id, code into v_brand_id, v_prefix from brands where id = v_brand_id;
  end if;

  if v_brand_id is null or v_prefix is null then
    raise exception 'Brand not found';
  end if;

  select coalesce(max((substring(code from ('^' || v_prefix || '-' || t || '-(\d{4,6})$')))::integer), 0)
    into v_existing_max
    from articles
   where code ~ ('^' || v_prefix || '-' || t || '-\d{4,6}$');

  insert into brand_uid_counters (brand_id, garment_type, last_number)
  values (v_brand_id, t, v_existing_max + 1)
  on conflict (brand_id, garment_type) do update
    set last_number = greatest(brand_uid_counters.last_number, v_existing_max) + 1
  returning last_number into v_next;

  loop
    v_candidate := v_prefix || '-' || t || '-' || lpad(v_next::text, 4, '0');
    exit when not exists (select 1 from articles where code = v_candidate);
    v_next := v_next + 1;
    update brand_uid_counters
       set last_number = v_next
     where brand_id = v_brand_id and garment_type = t;
  end loop;

  return v_candidate;
end $$;

revoke execute on function next_article_code(text, uuid) from public, anon;
grant execute on function next_article_code(text, uuid) to authenticated;

-- 4. Update match_bill_line to recognise any brand code (not only LS-)
create or replace function match_bill_line(p_raw text, p_name text, p_colour text, p_size text)
returns table (variant_id uuid, method text, confidence numeric)
language plpgsql stable as $$
declare
  v_text  text := upper(coalesce(p_raw, '') || ' ' || coalesce(p_name, ''));
  v_sku   text := substring(v_text from '[A-Z][A-Z0-9]{1,3}-[A-Z]{2}-[0-9]{4,6}-[A-Z]{3}-[A-Z]{1,3}');
  v_code  text := substring(v_text from '[A-Z][A-Z0-9]{1,3}-[A-Z]{2}-[0-9]{4,6}');
  v_size  text := upper(trim(coalesce(p_size, '')));
  v_key   text := norm_alias(coalesce(p_name, '') || ' ' || coalesce(p_colour, '') || ' ' || coalesce(p_size, ''));
  v_id    uuid;
  v_score numeric;
begin
  -- 1. the exact variant code printed on the bill
  if v_sku is not null then
    select v.id into v_id from variants v where v.sku = v_sku and v.is_active;
    if v_id is not null then return query select v_id, 'sku'::text, 1.000::numeric; return; end if;
  end if;

  -- 2. the article code, with colour and size read from the line
  if v_code is not null and v_size <> '' then
    select v.id into v_id
      from variants v join articles a on a.id = v.article_id join article_colors c on c.id = v.color_id
     where a.code = v_code and upper(v.size) = v_size and v.is_active
       and (coalesce(trim(p_colour), '') = '' or lower(c.name) = lower(trim(p_colour)) or similarity(lower(c.name), lower(p_colour)) > 0.6)
     order by similarity(lower(c.name), lower(coalesce(p_colour, ''))) desc limit 1;
    if v_id is not null then return query select v_id, 'sku'::text, 0.980::numeric; return; end if;
  end if;

  -- 3. a match the owner corrected before
  if v_key <> '' then
    select v.id into v_id
      from item_aliases al
      join variants v on v.article_id = al.article_id and v.is_active
       and (al.color_id is null or v.color_id = al.color_id)
       and upper(v.size) = upper(coalesce(al.size, v_size))
     where al.alias_norm = v_key limit 1;
    if v_id is not null then return query select v_id, 'alias'::text, 0.950::numeric; return; end if;
  end if;

  -- 4. the closest article + colour name, for the size on the line
  if v_size <> '' then
    select v.id, least(0.9, similarity(lower(a.name || ' ' || c.name), lower(coalesce(p_name, '') || ' ' || coalesce(p_colour, ''))))
      into v_id, v_score
      from variants v join articles a on a.id = v.article_id join article_colors c on c.id = v.color_id
     where v.is_active and a.is_active and upper(v.size) = v_size
     order by 2 desc limit 1;
    if v_id is not null and v_score >= 0.45 then
      return query select v_id, 'fuzzy'::text, round(v_score, 3);
      return;
    end if;
  end if;
end $$;

revoke execute on function match_bill_line(text, text, text, text) from public, anon;
grant execute on function match_bill_line(text, text, text, text) to authenticated;
