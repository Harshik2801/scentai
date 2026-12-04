-- Shipping snapshot on orders. Existing rows (if any) get an empty string, then the default is dropped.
ALTER TABLE "Order"
  ADD COLUMN "shipName" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "shipLine1" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "shipCity" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "shipPostalCode" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "shipCountry" TEXT NOT NULL DEFAULT '';

ALTER TABLE "Order"
  ALTER COLUMN "shipName" DROP DEFAULT,
  ALTER COLUMN "shipLine1" DROP DEFAULT,
  ALTER COLUMN "shipCity" DROP DEFAULT,
  ALTER COLUMN "shipPostalCode" DROP DEFAULT,
  ALTER COLUMN "shipCountry" DROP DEFAULT;

-- One review per user per product (NULL authors never conflict in PostgreSQL).
CREATE UNIQUE INDEX "Review_productId_authorId_key" ON "Review"("productId", "authorId");
