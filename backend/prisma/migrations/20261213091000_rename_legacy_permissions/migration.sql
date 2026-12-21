-- Rewrites stored permission grants to the split names. Access is unchanged:
--   products.manage -> products.view, products.create, products.update,
--                      products.delete, categories.manage
--   orders.manage   -> orders.update
-- Only rows that still hold an old name are touched; running it again changes
-- nothing. No rows are deleted.

CREATE FUNCTION pg_temp.maad_split_permissions(input TEXT[]) RETURNS TEXT[]
LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE(array_agg(DISTINCT expanded ORDER BY expanded), '{}'::TEXT[])
  FROM unnest(input) AS stored(name)
  CROSS JOIN LATERAL unnest(
    CASE stored.name
      WHEN 'products.manage' THEN ARRAY[
        'products.view', 'products.create', 'products.update',
        'products.delete', 'categories.manage'
      ]
      WHEN 'orders.manage' THEN ARRAY['orders.update']
      ELSE ARRAY[stored.name]
    END
  ) AS expanded
$$;

UPDATE "User"
SET "permissions" = pg_temp.maad_split_permissions("permissions")
WHERE "permissions" && ARRAY['products.manage', 'orders.manage'];

UPDATE "AdminInvitation"
SET "permissions" = pg_temp.maad_split_permissions("permissions")
WHERE "permissions" && ARRAY['products.manage', 'orders.manage'];
