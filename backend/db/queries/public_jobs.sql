-- name: SearchPublicJobs :many
-- Explicit public allowlists. Legacy dimensions are deliberately NULL: an
-- employment_type is not a schedule or contract type. Rank is float8 on both
-- sides of the keyset comparison so cursor round-trips lose no precision.
WITH catalog AS NOT MATERIALIZED (
 -- NOT MATERIALIZED: ranked feeds both the page and the bounded total, and
 -- must stay inlined so the total never builds or buffers card bodies.
 SELECT j.id, 'legacy'::text AS source, j.published_at, j.location AS location_label,
        j.work_mode, NULL::text AS work_schedule, NULL::text AS contract_type,
        NULL::text AS professional_area, j.search_vector,
        CASE WHEN j.seniority='mid' THEN 'semi_senior' ELSE j.seniority END AS seniority,
        -- Sort tiers (public-jobs-sort-total S3): legacy salaries are public
        -- but have no pay period or basis, so they follow every projection unit.
        CASE WHEN j.salary_min IS NULL AND j.salary_max IS NULL THEN 1000 ELSE 100 END AS salary_group,
        COALESCE(j.salary_max,j.salary_min)::numeric AS salary_high,
        COALESCE(j.salary_min,j.salary_max)::numeric AS salary_low,
        jsonb_build_object(
          'id',j.id,'source','legacy','title',j.title,
          'company',jsonb_build_object('id',c.id,'name',c.name,'logo_url',c.logo_url),
          'location',NULL,'location_label',j.location,'remote_scope',NULL,'work_mode',j.work_mode,
          'work_schedule',NULL,'contract_type',NULL,'professional_area',NULL,
          'seniority',CASE WHEN j.seniority='mid' THEN 'semi_senior' ELSE j.seniority END,
          'requirements_profile',jsonb_build_object('languages','[]'::jsonb,'min_years_of_experience',NULL,'min_education_level',NULL,'accepts_in_progress_education',false),
          'legacy_employment_type',j.employment_type,
          'compensation',NULL,
          'legacy_salary',CASE WHEN j.salary_min IS NULL AND j.salary_max IS NULL THEN NULL
            ELSE jsonb_build_object('min',CASE WHEN j.salary_min IS NULL THEN NULL ELSE j.salary_min::text || '.00' END,
                                    'max',CASE WHEN j.salary_max IS NULL THEN NULL ELSE j.salary_max::text || '.00' END,
                                    'currency',j.salary_currency) END,
          'published_at',j.published_at,'description',NULL,
          'description_plain',j.description,
          'requirements',jsonb_build_object('required',NULL,'preferred',NULL),
          'benefits',jsonb_build_object('predefined','[]'::jsonb,'custom','[]'::jsonb),
          'skills','[]'::jsonb,'applicants',NULL,'screening_questions',NULL
        ) AS body
 FROM jobs j JOIN companies c ON c.id=j.company_id
 WHERE j.status='published' AND j.deleted_at IS NULL AND j.published_at IS NOT NULL
   AND c.status='active' AND c.deleted_at IS NULL
   AND (sqlc.narg('company_id')::uuid IS NULL OR j.company_id=sqlc.narg('company_id')::uuid)
   -- Legacy has no structured geography or declared remote scope.
   AND COALESCE(cardinality(sqlc.arg('states')::text[]),0)=0
   AND COALESCE(cardinality(sqlc.arg('municipalities')::text[]),0)=0
   AND (sqlc.arg('applicant_country')::text='' OR j.work_mode<>'remote')
   -- Legacy salaries have no pay period or gross/net basis (SAL-6).
   AND sqlc.arg('salary_currency')::text=''
   -- Legacy has no language requirements; years/education minima are absent.
   AND COALESCE(cardinality(sqlc.arg('languages')::text[]),0)=0
 UNION ALL
 SELECT p.id, 'vacancy'::text AS source, p.published_at, COALESCE(gm.name || ', ' || gs.name, gs.name, gc.name_es) AS location_label,
        p.work_mode,p.work_schedule,p.contract_type,p.professional_area,p.search_vector,p.seniority,
        -- Projection compensation is NULL whenever the salary is hidden or
        -- incomplete, so a hidden amount never reaches the sort key. Amounts
        -- compare only within identical units (SAL-6): MXN·monthly·gross is
        -- tier 0, every other unit combination its own fixed tier 1-20.
        CASE WHEN p.compensation IS NULL THEN 1000
             WHEN p.compensation->>'currency'='MXN' AND p.compensation->>'pay_period'='monthly' AND p.compensation->>'basis'='gross' THEN 0
             ELSE COALESCE(1 + (array_position(ARRAY['MXN','USD']::text[],p.compensation->>'currency')-1)*10
                             + (array_position(ARRAY['hourly','weekly','semimonthly','monthly','yearly']::text[],p.compensation->>'pay_period')-1)*2
                             + (array_position(ARRAY['gross','net']::text[],p.compensation->>'basis')-1),99) END AS salary_group,
        -- The same figures as the salary filters: hi=max|amount, lo=min|amount.
        COALESCE(p.compensation->>'max',p.compensation->>'amount')::numeric AS salary_high,
        COALESCE(p.compensation->>'min',p.compensation->>'amount')::numeric AS salary_low,
        jsonb_build_object(
          'id',p.id,'source','vacancy','title',p.title,
          'company',jsonb_build_object('id',c.id,'name',c.name,'logo_url',c.logo_url),
          'location',CASE WHEN gc.code IS NULL THEN NULL ELSE jsonb_build_object(
            'country',jsonb_build_object('id',gc.code,'name',gc.name_es),
            'state',CASE WHEN gs.code IS NULL THEN NULL ELSE jsonb_build_object('id',gs.code,'name',gs.name) END,
            'municipality',CASE WHEN gm.code IS NULL THEN NULL ELSE jsonb_build_object('id',gm.code,'name',gm.name) END,
            'postal_code',p.postal_code,'label',COALESCE(gm.name || ', ' || gs.name,gs.name,gc.name_es)) END,
          'location_label',COALESCE(gm.name || ', ' || gs.name,gs.name,gc.name_es),
          'remote_scope',CASE WHEN p.work_mode<>'remote' OR p.remote_scope_kind IS NULL THEN NULL
            WHEN p.remote_scope_kind='anywhere' THEN jsonb_build_object('kind','anywhere')
            ELSE jsonb_build_object('kind','countries','countries',
              (SELECT COALESCE(jsonb_agg(jsonb_build_object('id',rc.code,'name',rc.name_es) ORDER BY selected.ordinality),'[]'::jsonb)
               FROM unnest(p.remote_countries) WITH ORDINALITY selected(country,ordinality)
               JOIN geo_countries rc ON rc.code=selected.country)) END,
          'work_mode',p.work_mode,
          'work_schedule',p.work_schedule,'contract_type',p.contract_type,
          'professional_area',p.professional_area,'seniority',p.seniority,
          'requirements_profile',p.requirements_profile,
          'legacy_employment_type',NULL,'compensation',p.compensation,'legacy_salary',NULL,
          'published_at',p.published_at,'description',p.description,
          'description_plain',p.description_plain,
          'requirements',jsonb_build_object('required',p.required_requirements,'preferred',p.preferred_requirements),
          'benefits',p.benefits,'skills',p.skills,'screening_questions',p.screening_questions,
          'applicants',(SELECT CASE WHEN count(*) < 10 THEN 'under_10'
                                   WHEN count(*) < 25 THEN '10_plus'
                                   WHEN count(*) < 50 THEN '25_plus'
                                   ELSE '50_plus' END
                        -- A carried candidate (replacement-processes-v1 R3b) never applied: the ad
                        -- counts the applications an ordinary ad of the same process would have.
                        FROM process_participations participation
                        WHERE participation.process_id=p.id AND participation.carried_from_participation_id IS NULL)
        ) AS body
 FROM vacancy_public_projections p
 LEFT JOIN geo_countries gc ON gc.code=p.country_code
 LEFT JOIN geo_states gs ON gs.country_code=p.country_code AND gs.code=p.state_code
 LEFT JOIN geo_municipalities gm ON gm.country_code=p.country_code AND gm.code=p.municipality_code
 JOIN vacancy_processes v ON v.id=p.id AND v.company_id=p.company_id
 JOIN companies c ON c.id=p.company_id
 WHERE v.status='published' AND c.status='active' AND c.deleted_at IS NULL
   AND (sqlc.narg('company_id')::uuid IS NULL OR p.company_id=sqlc.narg('company_id')::uuid)
   -- Cast parameters, not indexed columns. Codes are validated before search.
   AND (COALESCE(cardinality(sqlc.arg('states')::text[]),0)=0 OR
        (p.country_code='MX' AND p.state_code=ANY(sqlc.arg('states')::text[]::char(2)[])))
   AND (COALESCE(cardinality(sqlc.arg('municipalities')::text[]),0)=0 OR
        (p.country_code='MX' AND p.municipality_code=ANY(sqlc.arg('municipalities')::text[]::char(5)[])))
   AND (sqlc.arg('applicant_country')::text='' OR p.work_mode<>'remote' OR
        p.remote_scope_kind='anywhere' OR
        (p.remote_scope_kind='countries' AND p.remote_countries @> ARRAY[sqlc.arg('applicant_country')::text::char(2)]))
   AND (COALESCE(cardinality(sqlc.arg('languages')::text[]),0)=0 OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(p.requirements_profile->'languages') AS required_language
        WHERE required_language->>'code'=ANY(sqlc.arg('languages')::text[])))
   -- "What I have": an absent minimum matches; equality is inclusive.
   -- NULLIF prevents casting the inactive empty parameter to numeric.
   AND (NULLIF(sqlc.arg('years_of_experience')::text,'')::numeric IS NULL OR
        p.requirements_profile->>'min_years_of_experience' IS NULL OR
        (p.requirements_profile->>'min_years_of_experience')::numeric <= NULLIF(sqlc.arg('years_of_experience')::text,'')::numeric)
   AND (sqlc.arg('education_level')::text='' OR
        p.requirements_profile->>'min_education_level' IS NULL OR
        array_position(ARRAY['secondary','high_school','technical','tsu','bachelor','specialty','master','phd']::text[], p.requirements_profile->>'min_education_level') <=
        array_position(ARRAY['secondary','high_school','technical','tsu','bachelor','specialty','master','phd']::text[], sqlc.arg('education_level')::text))
   -- SAL-5..SAL-8: compare only the published projection compensation, which
   -- is NULL when hidden or incomplete, in identical units. Offer [lo,hi]
   -- (fixed: lo=hi=amount) overlaps the requested bounds inclusively; an empty
   -- bound is open. Amounts are canonical two-decimal strings.
   AND (sqlc.arg('salary_currency')::text='' OR (
        p.compensation->>'currency'=sqlc.arg('salary_currency')::text
    AND p.compensation->>'pay_period'=sqlc.arg('salary_period')::text
    AND p.compensation->>'basis'=sqlc.arg('salary_basis')::text
    -- NULLIF, not OR, keeps an open bound from ever casting '' to numeric.
    AND (NULLIF(sqlc.arg('salary_min')::text,'')::numeric IS NULL OR
         COALESCE(p.compensation->>'max',p.compensation->>'amount')::numeric >= NULLIF(sqlc.arg('salary_min')::text,'')::numeric)
    AND (NULLIF(sqlc.arg('salary_max')::text,'')::numeric IS NULL OR
         COALESCE(p.compensation->>'min',p.compensation->>'amount')::numeric <= NULLIF(sqlc.arg('salary_max')::text,'')::numeric)))
), ranked AS NOT MATERIALIZED (
 SELECT catalog.*, ts_rank(search_vector,websearch_to_tsquery('spanish',sqlc.arg('q')::text))::float8 AS search_rank
 FROM catalog
 WHERE (sqlc.arg('q')::text='' OR search_vector @@ websearch_to_tsquery('spanish',sqlc.arg('q')::text))
   AND (COALESCE(cardinality(sqlc.arg('work_modes')::text[]),0)=0 OR work_mode=ANY(sqlc.arg('work_modes')::text[]))
   AND (sqlc.arg('work_schedule')::text='' OR work_schedule=sqlc.arg('work_schedule')::text)
   AND (sqlc.arg('contract_type')::text='' OR contract_type=sqlc.arg('contract_type')::text)
   AND (sqlc.arg('professional_area')::text='' OR professional_area=sqlc.arg('professional_area')::text)
   -- Same value as body->>'seniority' (legacy mid already maps to
   -- semi_senior), read from a column so the total never builds bodies.
   AND (COALESCE(cardinality(sqlc.arg('seniorities')::text[]),0)=0 OR seniority=ANY(sqlc.arg('seniorities')::text[]))
   AND (sqlc.narg('detail_id')::uuid IS NULL OR id=sqlc.narg('detail_id')::uuid)
), keyed AS (
 -- One all-descending keyset for every sort. recent: both sort keys are 0,
 -- leaving exactly the historical order. Salary sorts: tier ascending (hidden
 -- and absent salaries last, keyed 0), then the amount (desc: hi; asc: -lo),
 -- then the recent order as tie-break.
 SELECT body,search_rank,published_at,source,id,
        CASE WHEN sqlc.arg('sort_order')::text IN ('salary_desc','salary_asc') THEN salary_group ELSE 0 END AS sort_group,
        CASE sqlc.arg('sort_order')::text WHEN 'salary_desc' THEN COALESCE(salary_high,0)
                                          WHEN 'salary_asc' THEN -COALESCE(salary_low,0)
                                          ELSE 0 END::numeric AS sort_salary
 FROM ranked
), page AS (
 SELECT body,search_rank,published_at,source,id,sort_group,sort_salary FROM keyed
 WHERE (sqlc.narg('cursor_ts')::timestamptz IS NULL OR
        (-sort_group,sort_salary,search_rank,published_at,source COLLATE "C",id) <
        (-sqlc.arg('cursor_group')::int,COALESCE(NULLIF(sqlc.arg('cursor_salary')::text,''),'0')::numeric,sqlc.arg('cursor_rank')::float8,
         sqlc.narg('cursor_ts')::timestamptz,sqlc.arg('cursor_source')::text COLLATE "C",sqlc.arg('cursor_id')::uuid))
 ORDER BY sort_group ASC,sort_salary DESC,search_rank DESC,published_at DESC,source COLLATE "C" DESC,id DESC
 LIMIT sqlc.arg('page_limit')::int
 -- public-jobs-page-pagination: (page-1)*limit over the same total order;
 -- 0 for keyset/first-page requests, which therefore read as before.
 OFFSET sqlc.arg('page_offset')::int
), total AS (
 -- public-jobs-sort-total S4: the page's filters without sort or cursor,
 -- bounded at count_limit (cap+1) so counting stops early; 0 skips it.
 SELECT count(*)::int AS total_count FROM (SELECT 1 FROM ranked LIMIT sqlc.arg('count_limit')::int) bounded
)
SELECT page.body,COALESCE(page.search_rank,0)::float8 AS search_rank,COALESCE(page.sort_group,0)::int AS sort_group,
       COALESCE(page.sort_salary::text,'')::text AS sort_salary,total.total_count
FROM total LEFT JOIN page ON true
 -- The LEFT JOIN keeps one row (NULL body) when the page is empty, so the
 -- total survives an empty page or a cursor past the end.
ORDER BY page.sort_group ASC,page.sort_salary DESC,page.search_rank DESC,page.published_at DESC,page.source COLLATE "C" DESC,page.id DESC;
