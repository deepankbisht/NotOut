-- Run as the migration owner. Provision cricket_operator as a dedicated login first.
BEGIN;
GRANT USAGE ON SCHEMA cricket TO cricket_operator;
GRANT SELECT, DELETE ON cricket.reports TO cricket_operator;
-- SELECT FOR UPDATE requires UPDATE on at least one column.
GRANT UPDATE (created) ON cricket.reports TO cricket_operator;
GRANT SELECT (day, team_name, browser, version), DELETE ON cricket.runs TO cricket_operator;
GRANT SELECT (day, team_name, browser), DELETE ON cricket.previous TO cricket_operator;
COMMIT;
