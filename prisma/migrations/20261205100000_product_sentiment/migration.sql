-- CreateTable
CREATE TABLE "ProductSentiment" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "positive" INTEGER NOT NULL,
    "negative" INTEGER NOT NULL,
    "mixed" INTEGER NOT NULL,
    "issues" JSONB NOT NULL,
    "reviewAnalyses" JSONB NOT NULL,
    "reviewCount" INTEGER NOT NULL,
    "analyzedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductSentiment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProductSentiment_productId_key" ON "ProductSentiment"("productId");

-- AddForeignKey
ALTER TABLE "ProductSentiment" ADD CONSTRAINT "ProductSentiment_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

