-- =====================================================================
-- 017 — Article videos
-- Allows optional video attachment alongside images for articles and colours.
-- =====================================================================

alter table article_images add column if not exists video_url text;

-- Update create_article_full to store video_url if provided in images
create or replace function create_article_full(p jsonb) returns uuid
language plpgsql as $$
declare
  a jsonb := p -> 'article';
  aid uuid; cid uuid; vid uuid; bid uuid;
  col jsonb; img jsonb; sz text;
  ci integer := 0; si integer; qty integer;
  want_public boolean := coalesce((p -> 'article' ->> 'is_public')::boolean, false);
  acode text := upper(trim(a ->> 'code'));
begin
  if not is_admin() then raise exception 'Not allowed'; end if;
  if jsonb_typeof(p -> 'sizes') is distinct from 'array' or jsonb_array_length(p -> 'sizes') = 0 then
    raise exception 'Choose at least one size';
  end if;
  if jsonb_typeof(p -> 'colors') is distinct from 'array' or jsonb_array_length(p -> 'colors') = 0 then
    raise exception 'Add at least one colour';
  end if;

  insert into articles (code, name, category, garment, style, brand_id, fabric, pattern, description,
                        moq, lot_size, hsn_code, is_public, is_featured)
  values (acode, a ->> 'name', (a ->> 'category')::article_category, a ->> 'garment', a ->> 'style',
          (a ->> 'brand_id')::uuid, a ->> 'fabric', a ->> 'pattern', a ->> 'description',
          coalesce((a ->> 'moq')::integer, 50), nullif(a ->> 'lot_size', '')::integer, a ->> 'hsn_code',
          false, coalesce((a ->> 'is_featured')::boolean, false))
  returning id into aid;

  if p ? 'batch' and jsonb_typeof(p -> 'batch') = 'object' then
    insert into batches (code, produced_on, notes)
    values (p -> 'batch' ->> 'code',
            coalesce((p -> 'batch' ->> 'produced_on')::date, current_date),
            p -> 'batch' ->> 'notes')
    returning id into bid;
  end if;

  for col in select * from jsonb_array_elements(p -> 'colors') loop
    insert into article_colors (article_id, name, code, hex, sort_order)
    values (aid, trim(col ->> 'name'), upper(trim(col ->> 'code')), col ->> 'hex', ci)
    returning id into cid;
    ci := ci + 1;

    for img in select * from jsonb_array_elements(coalesce(col -> 'images', '[]'::jsonb)) loop
      insert into article_images (article_id, color_id, thumb_url, medium_url, url, blur_data_url, width, height, sort_order, video_url)
      values (aid, cid, img ->> 'thumb_url', img ->> 'medium_url', img ->> 'url', img ->> 'blur_data_url',
              nullif(img ->> 'width', '')::integer, nullif(img ->> 'height', '')::integer,
              coalesce((select max(sort_order) + 1 from article_images where color_id = cid), 0),
              img ->> 'video_url');
    end loop;

    si := 0;
    for sz in select jsonb_array_elements_text(p -> 'sizes') loop
      insert into variants (article_id, color_id, size, size_order, sku)
      values (aid, cid, upper(trim(sz)), size_rank(sz, si), upper(acode || '-' || (col ->> 'code') || '-' || trim(sz)))
      returning id into vid;
      si := si + 1;

      qty := coalesce(nullif(col -> 'stock' ->> upper(trim(sz)), '')::integer, 0);
      if qty < 0 then raise exception 'Stock cannot be negative'; end if;
      if qty > 0 then
        insert into stock_movements (variant_id, qty_change, reason, batch_id, created_by, note)
        values (vid, qty, case when bid is null then 'opening'::movement_reason else 'production'::movement_reason end,
                bid, auth.uid(), case when bid is null then 'Opening stock' end);
      end if;
    end loop;
  end loop;

  for img in select * from jsonb_array_elements(coalesce(p -> 'images', '[]'::jsonb)) loop
    insert into article_images (article_id, color_id, thumb_url, medium_url, url, blur_data_url, width, height, sort_order, video_url)
    values (aid, null, img ->> 'thumb_url', img ->> 'medium_url', img ->> 'url', img ->> 'blur_data_url',
            nullif(img ->> 'width', '')::integer, nullif(img ->> 'height', '')::integer,
            coalesce((select max(sort_order) + 1 from article_images where article_id = aid and color_id is null), 0),
            img ->> 'video_url');
  end loop;

  if want_public then
    update articles set is_public = true where id = aid;   -- the publish rules run here
  end if;
  return aid;
end $$;
revoke execute on function create_article_full(jsonb) from public, anon;

-- Update add_colour to store video_url if provided in images
create or replace function add_colour(p jsonb) returns uuid
language plpgsql as $$
declare
  aid uuid := (p ->> 'article_id')::uuid;
  cid uuid; vid uuid; ci integer; q integer;
  acode text;
  img jsonb; sz record;
begin
  if not is_admin() then raise exception 'Not allowed'; end if;
  select code into acode from articles where id = aid;
  if acode is null then raise exception 'Article not found'; end if;
  select coalesce(max(sort_order) + 1, 0) into ci from article_colors where article_id = aid;
  insert into article_colors (article_id, name, code, hex, sort_order)
  values (aid, trim(p ->> 'name'), upper(trim(p ->> 'code')), p ->> 'hex', ci) returning id into cid;

  for img in select * from jsonb_array_elements(coalesce(p -> 'images', '[]'::jsonb)) loop
    insert into article_images (article_id, color_id, thumb_url, medium_url, url, blur_data_url, width, height, sort_order, video_url)
    values (aid, cid, img ->> 'thumb_url', img ->> 'medium_url', img ->> 'url', img ->> 'blur_data_url',
            nullif(img ->> 'width', '')::integer, nullif(img ->> 'height', '')::integer,
            coalesce((select max(sort_order) + 1 from article_images where color_id = cid), 0),
            img ->> 'video_url');
  end loop;

  -- One variant per size the article already has.
  for sz in select distinct size, min(size_order) as size_order from variants where article_id = aid group by size loop
    insert into variants (article_id, color_id, size, size_order, sku)
    values (aid, cid, sz.size, sz.size_order, upper(acode || '-' || trim(p ->> 'code') || '-' || sz.size)) returning id into vid;
    q := coalesce(nullif(p -> 'stock' ->> sz.size, '')::integer, 0);
    if q < 0 then raise exception 'Stock cannot be negative'; end if;
    if q > 0 then
      insert into stock_movements (variant_id, qty_change, reason, created_by, note)
      values (vid, q, 'opening', auth.uid(), 'Opening stock of added colour');
    end if;
  end loop;
  return cid;
end $$;
revoke execute on function add_colour(jsonb) from public, anon;

-- Update set_colour_photos to store video_url if provided in images
create or replace function set_colour_photos(p_color_id uuid, p_images jsonb) returns integer
language plpgsql as $$
declare aid uuid; img jsonb; i integer := 0; old record;
begin
  if not is_admin() then raise exception 'Not allowed'; end if;
  select article_id into aid from article_colors where id = p_color_id;
  if aid is null then raise exception 'Colour not found'; end if;
  if jsonb_typeof(p_images) is distinct from 'array' or jsonb_array_length(p_images) = 0 then
    raise exception 'Add at least one photo';
  end if;
  for old in select url from article_images where color_id = p_color_id loop
    update image_uploads set attached_at = null, created_at = now() where position(folder in old.url) > 0;
  end loop;
  delete from article_images where color_id = p_color_id;
  for img in select * from jsonb_array_elements(p_images) loop
    insert into article_images (article_id, color_id, thumb_url, medium_url, url, blur_data_url, width, height, sort_order, video_url)
    values (aid, p_color_id, img ->> 'thumb_url', img ->> 'medium_url', img ->> 'url', img ->> 'blur_data_url',
            nullif(img ->> 'width', '')::integer, nullif(img ->> 'height', '')::integer, i,
            img ->> 'video_url');
    i := i + 1;
  end loop;
  return i;
end $$;
revoke execute on function set_colour_photos(uuid, jsonb) from public, anon;

-- Recreate public_catalog view to expose video_url as 'video' in image objects
create or replace view public_catalog as
select
  a.id, a.code, a.name, a.category, a.garment, a.style, b.name as brand,
  a.fabric, a.pattern, a.description, a.moq, a.lot_size, a.is_featured, a.created_at,
  -- sizes that still have stock (any colour)
  (select coalesce(jsonb_agg(sz.size order by sz.ord), '[]'::jsonb)
     from (select v.size, min(v.size_order) as ord
             from variants v
            where v.article_id = a.id and v.is_active and v.stock > 0
            group by v.size) sz) as sizes,
  -- colours that still have stock, each with its own photos and in-stock sizes
  (select coalesce(jsonb_agg(jsonb_build_object(
            'id', c.id, 'name', c.name, 'hex', c.hex,
            'sizes', (select coalesce(jsonb_agg(v.size order by v.size_order), '[]'::jsonb)
                        from variants v where v.color_id = c.id and v.is_active and v.stock > 0),
            'images', (select coalesce(jsonb_agg(jsonb_build_object(
                          'thumb', i.thumb_url, 'medium', i.medium_url, 'large', i.url,
                          'blur', i.blur_data_url, 'w', i.width, 'h', i.height,
                          'video', i.video_url) order by i.sort_order), '[]'::jsonb)
                         from article_images i where i.color_id = c.id)
          ) order by c.sort_order), '[]'::jsonb)
     from article_colors c
    where c.article_id = a.id
      and exists (select 1 from variants v where v.color_id = c.id and v.is_active and v.stock > 0)) as colors,
  -- general (not colour-specific) photos
  (select coalesce(jsonb_agg(jsonb_build_object(
            'thumb', i.thumb_url, 'medium', i.medium_url, 'large', i.url,
            'blur', i.blur_data_url, 'w', i.width, 'h', i.height,
            'video', i.video_url) order by i.sort_order), '[]'::jsonb)
     from article_images i where i.article_id = a.id and i.color_id is null) as images,
  case
    when (select coalesce(sum(v.stock), 0) from variants v where v.article_id = a.id and v.is_active) < a.moq
      then 'low_stock' else 'in_stock'
  end as availability
from articles a
join brands b on b.id = a.brand_id
where a.is_public and a.is_active and b.is_public
  -- out-of-stock articles are not shown at all
  and (select coalesce(sum(v.stock), 0) from variants v where v.article_id = a.id and v.is_active) > 0;

grant select on public_catalog to anon, authenticated;

