INSERT INTO "Sucursal" ("id", "nombre")
SELECT gen_random_uuid()::text, 'Santa Cruz 2'
WHERE NOT EXISTS (
  SELECT 1 FROM "Sucursal" WHERE lower(trim("nombre")) = 'santa cruz 2'
);
