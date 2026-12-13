-- HUB v2 — Schema 1: content (Catalog & Question Bank)
-- Rule: ZERO foreign keys referencing `exam` or `progress` schemas.

CREATE SCHEMA IF NOT EXISTS content;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

CREATE OR REPLACE FUNCTION content.fold_vietnamese(input TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
STRICT
AS $$
    SELECT lower(translate(
        input,
        'áàảãạăắằẳẵặâấầẩẫậđéèẻẽẹêếềểễệíìỉĩịóòỏõọôốồổỗộơớờởỡợúùủũụưứừửữựýỳỷỹỵÁÀẢÃẠĂẮẰẲẴẶÂẤẦẨẪẬĐÉÈẺẼẸÊẾỀỂỄỆÍÌỈĨỊÓÒỎÕỌÔỐỒỔỖỘƠỚỜỞỠỢÚÙỦŨỤƯỨỪỬỮỰÝỲỶỸỴ',
        'aaaaaaaaaaaaaaaaadeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyaaaaaaaaaaaaaaaaadeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyy'
    ));
$$;

CREATE TABLE IF NOT EXISTS content.subjects (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    subtitle    TEXT NOT NULL DEFAULT '',
    icon        TEXT NOT NULL DEFAULT '',
    accent      TEXT NOT NULL DEFAULT '#60a5fa',
    sort_order  INTEGER NOT NULL DEFAULT 0,
    is_active   BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS content.questions (
    id                TEXT PRIMARY KEY,
    subject_id        TEXT NOT NULL REFERENCES content.subjects(id) ON DELETE RESTRICT,
    question_type     TEXT NOT NULL CHECK (question_type IN ('part1_mcq', 'part2_tf4', 'part3_short')),
    chapter_tag       TEXT NOT NULL,
    prompt            TEXT NOT NULL,
    -- Public display payload (options / statements / unit), never answer keys
    public_payload    JSONB NOT NULL DEFAULT '{}'::jsonb,
    -- Server-only answer key (correct_index / correct_flags / accepted_answers / numeric_tolerance)
    answer_payload    JSONB NOT NULL,
    core_point        TEXT NOT NULL,
    explanation       TEXT NOT NULL DEFAULT '',
    -- Array of {bucket, asset_key} objects only
    media_assets      JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_published      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_content_questions_subject_chapter
    ON content.questions (subject_id, chapter_tag);

CREATE INDEX IF NOT EXISTS idx_content_questions_published_subject
    ON content.questions (subject_id, id)
    WHERE is_published = TRUE;

CREATE INDEX IF NOT EXISTS idx_content_questions_type
    ON content.questions (question_type);

CREATE INDEX IF NOT EXISTS idx_content_questions_search_trgm
    ON content.questions
    USING GIN (content.fold_vietnamese(prompt || ' ' || chapter_tag || ' ' || core_point) public.gin_trgm_ops)
    WHERE is_published = TRUE;
