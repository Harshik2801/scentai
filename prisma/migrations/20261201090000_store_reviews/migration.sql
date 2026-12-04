-- Reviews of the shop's service (one per user).
CREATE TABLE "StoreReview" (
    "id" TEXT NOT NULL,
    "authorId" TEXT,
    "authorName" TEXT,
    "rating" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoreReview_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StoreReview_authorId_key" ON "StoreReview"("authorId");
CREATE INDEX "StoreReview_createdAt_idx" ON "StoreReview"("createdAt");

ALTER TABLE "StoreReview" ADD CONSTRAINT "StoreReview_authorId_fkey"
  FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;