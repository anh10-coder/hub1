-- HUB v2 — Schema 2: exam (Online Exam Rooms, Attempts & Submissions)
-- Rule: ZERO foreign keys referencing `content` or `progress` schemas.
-- External IDs (subject_id, question_id, student_id) are stored as plain TEXT.

CREATE SCHEMA IF NOT EXISTS exam;

CREATE TABLE IF NOT EXISTS exam.rooms (
    id                 TEXT PRIMARY KEY,
    code               TEXT NOT NULL UNIQUE,
    title              TEXT NOT NULL,
    subject_id         TEXT NOT NULL,
    duration_minutes   INTEGER NOT NULL CHECK (duration_minutes BETWEEN 1 AND 300),
    status             TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('draft', 'open', 'closed')),
    starts_at          TIMESTAMPTZ,
    ends_at            TIMESTAMPTZ,
    matrix             JSONB NOT NULL DEFAULT '{}'::jsonb,
    question_ids       JSONB NOT NULL DEFAULT '[]'::jsonb,
    questions_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
    shuffle_questions  BOOLEAN NOT NULL DEFAULT TRUE,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);

CREATE TABLE IF NOT EXISTS exam.attempts (
    id               TEXT PRIMARY KEY,
    room_id          TEXT NOT NULL REFERENCES exam.rooms(id) ON DELETE CASCADE,
    student_id       TEXT NOT NULL,
    student_name     TEXT NOT NULL DEFAULT '',
    status           TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'graded')),
    started_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    server_ends_at   TIMESTAMPTZ NOT NULL,
    submitted_at     TIMESTAMPTZ,
    score            NUMERIC(6, 2) CHECK (score IS NULL OR score >= 0),
    max_score        NUMERIC(6, 2) NOT NULL DEFAULT 0 CHECK (max_score >= 0),
    tab_switch_count INTEGER NOT NULL DEFAULT 0 CHECK (tab_switch_count >= 0),
    shuffle_map      JSONB NOT NULL DEFAULT '{}'::jsonb,
    graded_details   JSONB NOT NULL DEFAULT '[]'::jsonb,
    UNIQUE (room_id, student_id)
);

CREATE TABLE IF NOT EXISTS exam.submissions (
    id            TEXT PRIMARY KEY,
    attempt_id    TEXT NOT NULL UNIQUE REFERENCES exam.attempts(id) ON DELETE CASCADE,
    room_id       TEXT NOT NULL REFERENCES exam.rooms(id) ON DELETE CASCADE,
    student_id    TEXT NOT NULL,
    answers       JSONB NOT NULL DEFAULT '[]'::jsonb,
    submitted_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_exam_rooms_subject_status
    ON exam.rooms (subject_id, status);

CREATE INDEX IF NOT EXISTS idx_exam_attempts_room_student
    ON exam.attempts (room_id, student_id);

CREATE INDEX IF NOT EXISTS idx_exam_attempts_room_graded
    ON exam.attempts (room_id, status)
    WHERE status = 'graded';

CREATE INDEX IF NOT EXISTS idx_exam_submissions_room_id
    ON exam.submissions (room_id);
