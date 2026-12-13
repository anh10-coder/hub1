-- HUB v2 — Schema 3: progress (4-Subject Combo, Wrong Bank, Device Sync & Study History)
-- Rule: ZERO foreign keys referencing `content` or `exam` schemas.
-- External IDs (student_id, subject_id, question_id) are stored as plain TEXT.

CREATE SCHEMA IF NOT EXISTS progress;

CREATE TABLE IF NOT EXISTS progress.student_profiles (
    student_id     TEXT PRIMARY KEY,
    combo_subjects JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS progress.wrong_bank (
    id                  TEXT PRIMARY KEY,
    student_id          TEXT NOT NULL,
    subject_id          TEXT NOT NULL,
    question_id         TEXT NOT NULL,
    chapter_tag         TEXT NOT NULL,
    wrong_count         INTEGER NOT NULL DEFAULT 1 CHECK (wrong_count >= 1),
    consecutive_correct INTEGER NOT NULL DEFAULT 0 CHECK (consecutive_correct >= 0),
    mastered            BOOLEAN NOT NULL DEFAULT FALSE,
    last_wrong_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    next_review_at      TIMESTAMPTZ,
    UNIQUE (student_id, question_id)
);

CREATE TABLE IF NOT EXISTS progress.transfer_codes (
    code                  TEXT PRIMARY KEY,
    source_student_id     TEXT NOT NULL,
    expires_at            TIMESTAMPTZ NOT NULL,
    claimed_by_student_id TEXT,
    claimed_at            TIMESTAMPTZ,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS progress.study_events (
    id            TEXT PRIMARY KEY,
    student_id    TEXT NOT NULL,
    subject_id    TEXT NOT NULL,
    question_id   TEXT NOT NULL,
    chapter_tag   TEXT NOT NULL,
    is_correct    BOOLEAN NOT NULL,
    earned_score  NUMERIC(4, 2) NOT NULL DEFAULT 0 CHECK (earned_score >= 0),
    recorded_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS progress.rate_limits (
    bucket_key        TEXT PRIMARY KEY,
    hits              INTEGER NOT NULL DEFAULT 1 CHECK (hits >= 1),
    window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_progress_wrong_bank_student_subject
    ON progress.wrong_bank (student_id, subject_id, mastered);

CREATE INDEX IF NOT EXISTS idx_progress_study_events_student_subject
    ON progress.study_events (student_id, subject_id, recorded_at DESC);
