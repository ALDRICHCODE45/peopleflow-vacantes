// Package columninterview is the one rule for who lacks the interview of the column where they are (column-questions-v1 §3.2,
// I7). The calendar and the board share it, so that neither asks for one that the other already has.
package columninterview

// Entered is when somebody (`p`, a row of process_participations) came to the column where they are.
const Entered = `(SELECT max(h.created_at) FROM participation_stage_history h
 WHERE h.participation_id=p.id AND h.stage_id=p.stage_id AND h.event_kind IN ('intake','move','recovery'))`

// OfThisColumn is whether an interview (`i`) counts for that column: it was scheduled there, or it was before and takes
// place there. One that somebody had in a column before does not.
const OfThisColumn = `GREATEST(i.created_at,i.starts_at)>=` + Entered

// Due answers with whom it is and since when, for `p`, and nothing when the column has none, they already have it, they are
// out or the vacancy is over. One nobody came to, or left for another day, still has to be put. A column of before, that only
// says it is for the interview with the client, is with the client (I3).
const Due = `LATERAL (SELECT COALESCE(col.own->>'with','client') AS whom,` + Entered + ` AS since
 FROM (SELECT s.settings #> ARRAY['columns',p.stage_id::text,'interview'] AS own,s.settings #>> ARRAY['columns',p.stage_id::text,'purpose'] AS purpose
  FROM job_draft_process_settings s WHERE s.draft_id=p.process_id) col
 WHERE p.discarded_at IS NULL AND (jsonb_typeof(col.own)='object' OR col.own IS NULL AND col.purpose='client_interview')
 AND EXISTS (SELECT 1 FROM vacancy_processes v WHERE v.id=p.process_id AND v.process_status<>'finished' AND v.status<>'closed')
 AND NOT EXISTS (SELECT 1 FROM interviews i WHERE i.participation_id=p.id AND i.status='scheduled'
  AND COALESCE(i.outcome,'') NOT IN ('no_show','to_reschedule') AND ` + OfThisColumn + `))`
