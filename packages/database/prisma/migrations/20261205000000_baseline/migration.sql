-- Baseline (P1-BE-06). Trigram matching powers fuzzy search and "did you mean" suggestions
-- (kyp/backend/database-design.md section 12).
CREATE EXTENSION IF NOT EXISTS pg_trgm;
