-- Editable dropdown lists: genders and featured tags become tables an admin can extend.
-- Existing values are kept as-is (they become the slugs of the new rows).

-- Featured tags: enum -> text column + lookup table. The enum type must be dropped before
-- creating a table with the same name (a table also defines a type of that name).
ALTER TABLE "FeaturedProduct" ALTER COLUMN "tag" TYPE TEXT USING "tag"::text;
DROP TYPE "FeaturedTag";

CREATE TABLE "FeaturedTag" (
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    CONSTRAINT "FeaturedTag_pkey" PRIMARY KEY ("slug")
);
CREATE UNIQUE INDEX "FeaturedTag_name_key" ON "FeaturedTag"("name");
INSERT INTO "FeaturedTag" ("slug", "name") VALUES
    ('NEW_LAUNCH', 'New Launch'),
    ('BEST_SELLER', 'Best Seller');

ALTER TABLE "FeaturedProduct" ADD CONSTRAINT "FeaturedProduct_tag_fkey"
    FOREIGN KEY ("tag") REFERENCES "FeaturedTag"("slug") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Genders: lookup table for the existing text column.
CREATE TABLE "Gender" (
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    CONSTRAINT "Gender_pkey" PRIMARY KEY ("slug")
);
CREATE UNIQUE INDEX "Gender_name_key" ON "Gender"("name");
INSERT INTO "Gender" ("slug", "name") VALUES
    ('women', 'Women'),
    ('men', 'Men'),
    ('unisex', 'Unisex');
-- Any other value already stored on products is kept too, so the foreign key below can be added.
INSERT INTO "Gender" ("slug", "name")
    SELECT DISTINCT "gender", initcap("gender") FROM "Product"
    WHERE "gender" NOT IN (SELECT "slug" FROM "Gender")
    ON CONFLICT DO NOTHING;

ALTER TABLE "Product" ADD CONSTRAINT "Product_gender_fkey"
    FOREIGN KEY ("gender") REFERENCES "Gender"("slug") ON DELETE RESTRICT ON UPDATE CASCADE;