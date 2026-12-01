-- Soft-delete the dev-only demo catalog that migration 00008_jobs_seed.sql
-- inserts in every environment (3 fake companies, 6 "legacy" jobs).
-- Run in deployed environments only (staging now; production right after its
-- first migrate). Dev and the integration tests keep relying on these rows.
-- Idempotent: re-running changes nothing. Reversible: rows are soft-deleted.
\echo '== before'
SELECT 'jobs' AS t, count(*) FILTER (WHERE deleted_at IS NULL) AS live FROM jobs
 WHERE id IN ('018f0000-0000-7000-8000-0000000000a1','018f0000-0000-7000-8000-0000000000a2',
              '018f0000-0000-7000-8000-0000000000a3','018f0000-0000-7000-8000-0000000000a4',
              '018f0000-0000-7000-8000-0000000000a5','018f0000-0000-7000-8000-0000000000a6')
UNION ALL
SELECT 'companies', count(*) FILTER (WHERE deleted_at IS NULL) FROM companies
 WHERE id IN ('018f0000-0000-7000-8000-000000000001','018f0000-0000-7000-8000-000000000002',
              '018f0000-0000-7000-8000-000000000003')
UNION ALL
SELECT 'saved_jobs', count(*) FROM saved_jobs
 WHERE legacy_job_id IN ('018f0000-0000-7000-8000-0000000000a1','018f0000-0000-7000-8000-0000000000a2',
                         '018f0000-0000-7000-8000-0000000000a3','018f0000-0000-7000-8000-0000000000a4',
                         '018f0000-0000-7000-8000-0000000000a5','018f0000-0000-7000-8000-0000000000a6');

UPDATE jobs SET deleted_at = now(), updated_at = now()
 WHERE id IN ('018f0000-0000-7000-8000-0000000000a1','018f0000-0000-7000-8000-0000000000a2',
              '018f0000-0000-7000-8000-0000000000a3','018f0000-0000-7000-8000-0000000000a4',
              '018f0000-0000-7000-8000-0000000000a5','018f0000-0000-7000-8000-0000000000a6')
   AND deleted_at IS NULL;

-- Saved lists join jobs without a deleted_at filter: drop saves of these rows.
DELETE FROM saved_jobs
 WHERE legacy_job_id IN ('018f0000-0000-7000-8000-0000000000a1','018f0000-0000-7000-8000-0000000000a2',
                         '018f0000-0000-7000-8000-0000000000a3','018f0000-0000-7000-8000-0000000000a4',
                         '018f0000-0000-7000-8000-0000000000a5','018f0000-0000-7000-8000-0000000000a6');

-- Companies only when nothing real hangs from them (no live jobs, no vacancies, no members).
UPDATE companies c SET deleted_at = now(), updated_at = now()
 WHERE c.id IN ('018f0000-0000-7000-8000-000000000001','018f0000-0000-7000-8000-000000000002',
                '018f0000-0000-7000-8000-000000000003')
   AND c.deleted_at IS NULL
   AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.company_id = c.id AND j.deleted_at IS NULL)
   AND NOT EXISTS (SELECT 1 FROM vacancy_processes v WHERE v.company_id = c.id)
   AND NOT EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = c.id);

\echo '== after'
SELECT 'jobs' AS t, count(*) FILTER (WHERE deleted_at IS NULL) AS live FROM jobs
 WHERE id::text LIKE '018f0000-0000-7000-8000-0000000000a%'
UNION ALL
SELECT 'companies', count(*) FILTER (WHERE deleted_at IS NULL) FROM companies
 WHERE id IN ('018f0000-0000-7000-8000-000000000001','018f0000-0000-7000-8000-000000000002',
              '018f0000-0000-7000-8000-000000000003');
