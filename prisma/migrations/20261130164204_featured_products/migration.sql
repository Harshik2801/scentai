-- CreateEnum
CREATE TYPE "FeaturedTag" AS ENUM ('NEW_LAUNCH', 'BEST_SELLER');

-- CreateTable
CREATE TABLE "FeaturedProduct" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "tag" "FeaturedTag" NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "colorFrom" TEXT NOT NULL,
    "colorTo" TEXT NOT NULL,
    "glow" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeaturedProduct_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FeaturedProduct_productId_key" ON "FeaturedProduct"("productId");

-- CreateIndex
CREATE INDEX "FeaturedProduct_position_idx" ON "FeaturedProduct"("position");

-- AddForeignKey
ALTER TABLE "FeaturedProduct" ADD CONSTRAINT "FeaturedProduct_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
