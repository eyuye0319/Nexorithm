-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('PENDING_REVIEW', 'APPROVED', 'REJECTED', 'ARCHIVED');
-- AlterTable
ALTER TABLE "support_centers" ADD COLUMN     "last_verified_at" TIMESTAMP(3),
ADD COLUMN     "verification_note" TEXT;

-- AlterTable
ALTER TABLE "knowledge_articles" ADD COLUMN     "review_note" TEXT,
ADD COLUMN     "review_status" "ReviewStatus" NOT NULL DEFAULT 'APPROVED',
ADD COLUMN     "reviewed_at" TIMESTAMP(3),
ADD COLUMN     "reviewed_by_id" UUID,
ADD COLUMN     "source" TEXT;

-- CreateTable
CREATE TABLE "legal_documents" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "document_type" TEXT NOT NULL,
    "proclamation_number" TEXT,
    "issuing_authority" TEXT,
    "publication_date" DATE,
    "source_url" TEXT,
    "source_note" TEXT,
    "language" "Language" NOT NULL DEFAULT 'en',
    "review_status" "ReviewStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMP(3),
    "review_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "legal_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "legal_articles" (
    "id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "article_number" TEXT NOT NULL,
    "article_title" TEXT,
    "original_text" TEXT NOT NULL,
    "simplified_explanation" TEXT,
    "topics" TEXT[],
    "language" "Language" NOT NULL DEFAULT 'en',
    "source_url" TEXT,
    "review_status" "ReviewStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMP(3),
    "review_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "legal_articles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "psychological_resources" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "author" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "resource_type" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "suitable_audience" TEXT NOT NULL,
    "language" "Language" NOT NULL DEFAULT 'en',
    "publisher" TEXT,
    "publication_year" INTEGER,
    "source_url" TEXT,
    "access_url" TEXT,
    "content_warning" TEXT,
    "official_translations" TEXT[],
    "review_status" "ReviewStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMP(3),
    "review_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "psychological_resources_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "legal_documents_slug_key" ON "legal_documents"("slug");

-- CreateIndex
CREATE INDEX "legal_documents_review_status_idx" ON "legal_documents"("review_status");

-- CreateIndex
CREATE INDEX "legal_articles_review_status_idx" ON "legal_articles"("review_status");

-- CreateIndex
CREATE UNIQUE INDEX "legal_articles_document_id_article_number_language_key" ON "legal_articles"("document_id", "article_number", "language");

-- CreateIndex
CREATE INDEX "psychological_resources_review_status_topic_idx" ON "psychological_resources"("review_status", "topic");

-- CreateIndex
CREATE UNIQUE INDEX "psychological_resources_title_language_key" ON "psychological_resources"("title", "language");

-- CreateIndex
CREATE INDEX "knowledge_articles_review_status_idx" ON "knowledge_articles"("review_status");

-- AddForeignKey
ALTER TABLE "legal_articles" ADD CONSTRAINT "legal_articles_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "legal_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ── Kelela: hand-written additions ─────────────────────────────────────────────

-- Full-text search over legal articles (English text). Expression index so no extra column is
-- needed; legalRetrieval.js uses exactly this expression. pgvector can be added later as an
-- additional `embedding` column + index without touching this one.
CREATE INDEX "legal_articles_fts_idx" ON "legal_articles" USING GIN (
  to_tsvector('english', coalesce("article_title", '') || ' ' || "original_text" || ' ' || coalesce("simplified_explanation", ''))
);
CREATE INDEX "legal_articles_topics_idx" ON "legal_articles" USING GIN ("topics");

-- Existing knowledge rows stay approved; keep the legacy flag consistent with the new status.
UPDATE "knowledge_articles" SET "review_status" = CASE WHEN "is_verified" THEN 'APPROVED'::"ReviewStatus" ELSE 'PENDING_REVIEW'::"ReviewStatus" END;
