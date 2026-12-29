BEGIN;
CREATE COLLATION catalog_unicode (provider = icu, locale = 'und');
DROP INDEX departments_normalized;
CREATE UNIQUE INDEX departments_normalized ON departments(lower(trim(name) COLLATE catalog_unicode));
DROP INDEX categories_normalized;
CREATE UNIQUE INDEX categories_normalized ON categories(lower(trim(name) COLLATE catalog_unicode));
DROP INDEX priorities_normalized;
CREATE UNIQUE INDEX priorities_normalized ON priorities(lower(trim(name) COLLATE catalog_unicode));
COMMIT;
