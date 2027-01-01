-- Run as the schema owner after migration. Create the two login roles separately.
-- Use dedicated roles with no inherited application privileges.
BEGIN;
GRANT USAGE ON SCHEMA cricket TO cricket_runtime, cricket_backup;
GRANT SELECT ON cricket.settings, cricket.runs, cricket.previous TO cricket_runtime, cricket_backup;
GRANT INSERT ON cricket.runs, cricket.reports TO cricket_runtime;
GRANT SELECT ON cricket.reports TO cricket_backup;
GRANT UPDATE (browser) ON cricket.runs, cricket.previous TO cricket_runtime;
GRANT UPDATE (team_name, name_pending) ON cricket.runs TO cricket_runtime;
GRANT USAGE ON SEQUENCE cricket.runs_id_seq TO cricket_runtime;
GRANT SELECT ON SEQUENCE cricket.runs_id_seq TO cricket_backup;
COMMIT;
