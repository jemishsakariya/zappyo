-- Runs once, when the PostgreSQL volume is created (docker-compose.yml).
-- Integration tests use their own database so they never touch development data (kyp/backend/testing.md).
CREATE DATABASE zappyo_test OWNER zappyo;
