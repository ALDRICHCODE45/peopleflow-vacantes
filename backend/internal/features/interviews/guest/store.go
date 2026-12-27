package guest

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	auditport "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/repositories"
	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/interviews/application"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/interviews/infrastructure/postgres"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const tokenBytes = 32

// States of an interview for whoever is invited. Being taken out of it is a cancellation for them.
const (
	stateOpen      = "open"
	stateCancelled = "cancelled"
	statePast      = "past"
)

// Person is somebody else who comes: a name, never an address.
type Person struct {
	Kind string `json:"kind"`
	Name string `json:"name"`
}

// Said is their own answer.
type Said struct {
	Response    string     `json:"response"`
	RespondedAt *time.Time `json:"responded_at"`
	Days        []string   `json:"days"`
	Part        *string    `json:"part"`
	Note        *string    `json:"note"`
	Leaves      bool       `json:"leaves_process"`
}

// View is what this guest may see. Candidate is only their first name for whoever comes from outside (S3.1).
type View struct {
	State     string    `json:"state"`
	CanAnswer bool      `json:"can_answer"`
	Guest     Person    `json:"guest"`
	Agency    string    `json:"agency"`
	Recruiter string    `json:"recruiter"`
	Vacancy   string    `json:"vacancy"`
	Client    *string   `json:"client"`
	Candidate string    `json:"candidate"`
	StartsAt  time.Time `json:"starts_at"`
	Minutes   int       `json:"duration_minutes"`
	Mode      string    `json:"mode"`
	Place     *string   `json:"place"`
	Message   *string   `json:"message"`
	// CancelMessage is what the recruiter wrote when cancelling.
	CancelMessage *string   `json:"cancel_message"`
	Sequence      int       `json:"sequence"`
	Answer        Said      `json:"answer"`
	Others        []Person  `json:"others"`
	Now           time.Time `json:"now"`

	// Facts for the calendar file, which the page never gets.
	ID             uuid.UUID `json:"-"`
	Revision       int       `json:"-"`
	Email          string    `json:"-"`
	RecruiterEmail string    `json:"-"`
}

// Mine is an interview in the portal of a client's contact, beside the candidate they were sent (S3).
type Mine struct {
	ID uuid.UUID `json:"id"`
	// The last send of this person that the contact received, if it is still theirs to see.
	SubmissionID *uuid.UUID `json:"submission_id"`
	BatchID      *uuid.UUID `json:"batch_id"`
	View
}

type Store struct {
	pool  *pgxpool.Pool
	audit auditport.AuditEventRepository
}

func NewStore(pool *pgxpool.Pool, events auditport.AuditEventRepository) *Store {
	return &Store{pool: pool, audit: events}
}

// hashToken refuses anything that cannot be a token before it reaches the database.
func hashToken(secret string) ([]byte, bool) {
	if raw, err := base64.RawURLEncoding.DecodeString(secret); err != nil || len(raw) != tokenBytes {
		return nil, false
	}
	sum := sha256.Sum256([]byte(secret))
	return sum[:], true
}

// Look is the interview behind a link. Looking never answers: mail filters open links on their own (E7).
func (s *Store) Look(ctx context.Context, token string, now time.Time) (View, error) {
	hash, ok := hashToken(token)
	if !ok {
		return View{}, ErrUnknown
	}
	found, err := look(ctx, s.pool, byLink(hash), now)
	return found.View, err
}

// maxMine is far more interviews to come than one person has.
const maxMine = 50

// OfContact are the interviews to come, or going on, where a contact of the client is invited: the nearest first. One that was
// just scheduled waits as its invitation does, while the recruiter can still take it back.
func (s *Store) OfContact(ctx context.Context, contact uuid.UUID, now time.Time) ([]Mine, error) {
	all, err := read(ctx, s.pool, key{where: `g.contact_id=$1 AND g.removed_at IS NULL AND i.status='scheduled' AND i.outcome IS NULL AND i.starts_at+make_interval(mins=>i.duration_minutes)>$2 AND g.created_at<=$2::timestamptz-interval '60 seconds'`, value: contact}, now)
	if err != nil {
		return nil, err
	}
	out := make([]Mine, 0, len(all))
	for _, one := range all {
		out = append(out, one.mine())
	}
	return out, nil
}

type querier interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
}

// key is how somebody reaches an interview: the link of their email, or the session of the client's portal. $1 is its
// value, $2 is now, and more is what follows.
type key struct {
	where string
	value any
	more  []any
	// hold locks the interview for whoever is about to answer; it takes value and more.
	hold string
}

func byLink(hash []byte) key {
	return key{where: `g.id=(SELECT l.guest_id FROM interview_links l WHERE l.token_sha256=$1)`, value: hash,
		hold: `SELECT 1 FROM interviews i JOIN interview_guests g ON g.interview_id=i.id JOIN interview_links l ON l.guest_id=g.id WHERE l.token_sha256=$1 FOR UPDATE OF i`}
}

func byContact(contact, interview uuid.UUID) key {
	return key{where: `i.id=$1 AND g.contact_id=$3 AND g.removed_at IS NULL`, value: interview, more: []any{contact},
		hold: `SELECT 1 FROM interviews i JOIN interview_guests g ON g.interview_id=i.id WHERE i.id=$1 AND g.contact_id=$2 FOR UPDATE OF i`}
}

// found is one interview for one guest.
type found struct {
	who
	View
	submission, batch *uuid.UUID
}

func (f found) mine() Mine {
	return Mine{ID: f.View.ID, SubmissionID: f.submission, BatchID: f.batch, View: f.View}
}

// who is what the write needs and the page does not.
type who struct {
	guest, company, vacancy, participation uuid.UUID
	contact, user                          *uuid.UUID
}

func look(ctx context.Context, db querier, by key, now time.Time) (found, error) {
	all, err := read(ctx, db, by, now)
	if err == nil && len(all) == 0 {
		err = ErrUnknown
	}
	if err != nil {
		return found{}, err
	}
	return all[0], nil
}

// read finds the interviews of a key. Each works until a day after it, wherever it moves, while the person can still be
// written to.
func read(ctx context.Context, db querier, by key, now time.Time) ([]found, error) {
	rows, err := db.Query(ctx, `SELECT g.id,i.company_id,i.vacancy_id,i.participation_id,g.contact_id,g.user_id,i.id,i.status,g.removed_at IS NOT NULL,g.kind,
 CASE g.kind WHEN 'candidate' THEN `+postgres.CandidateNameSQL+` WHEN 'contact' THEN gc.full_name WHEN 'member' THEN gu.full_name ELSE g.name END,
 COALESCE(CASE g.kind WHEN 'candidate' THEN `+postgres.CandidateEmailSQL+` WHEN 'contact' THEN gc.email WHEN 'member' THEN gu.email ELSE g.email END,''),
 co.name,COALESCE(sc.full_name,''),COALESCE(sc.email,''),COALESCE(convert_from(d.fields,'UTF8')::jsonb->'fields'->>'title',''),CASE WHEN rq.kind='client' THEN rq.name END,`+postgres.CandidateNameSQL+`,
 i.starts_at,i.duration_minutes,i.mode,i.place,i.message,i.cancel_message,i.sequence,1+floor(extract(epoch FROM $2::timestamptz-i.created_at))::int,
 g.response,g.responded_at,COALESCE(to_jsonb(g.can_days),'[]'::jsonb),g.can_part,g.note,g.leaves_process,
 (SELECT COALESCE(jsonb_agg(jsonb_build_object('kind',x.kind,'name',CASE x.kind WHEN 'candidate' THEN `+postgres.CandidateNameSQL+` WHEN 'contact' THEN xc.full_name WHEN 'member' THEN xu.full_name ELSE x.name END)
   ORDER BY array_position(ARRAY['candidate','contact','member','other'],x.kind),x.created_at,x.id),'[]'::jsonb)
  FROM interview_guests x LEFT JOIN client_contacts xc ON xc.id=x.contact_id LEFT JOIN users xu ON xu.id=x.user_id WHERE x.interview_id=i.id AND x.id<>g.id AND x.removed_at IS NULL),sent.id,sent.batch_id
 FROM interview_guests g JOIN interviews i ON i.id=g.interview_id JOIN job_drafts d ON d.id=i.vacancy_id
 JOIN companies co ON co.id=i.company_id AND co.deleted_at IS NULL AND co.status='active' JOIN process_participations p ON p.id=i.participation_id
 LEFT JOIN job_draft_requesters rq ON rq.id=d.requester_id AND rq.company_id=d.company_id
 LEFT JOIN users u ON u.id=p.candidate_id LEFT JOIN company_candidates cc ON cc.id=p.company_candidate_id AND cc.company_id=i.company_id
 LEFT JOIN company_candidate_corrections o ON o.company_id=i.company_id AND o.user_id=p.candidate_id
 LEFT JOIN client_contacts gc ON gc.id=g.contact_id LEFT JOIN users gu ON gu.id=g.user_id
 LEFT JOIN users sc ON sc.id=i.scheduled_by AND EXISTS (SELECT 1 FROM company_members cm WHERE cm.company_id=i.company_id AND cm.user_id=sc.id)
 LEFT JOIN LATERAL (SELECT s.id,s.batch_id FROM client_submissions s JOIN client_batches b ON b.id=s.batch_id JOIN client_batch_recipients r ON r.batch_id=s.batch_id AND r.contact_id=g.contact_id
  WHERE s.participation_id=i.participation_id AND s.status<>'withdrawn' ORDER BY b.sent_at DESC,s.id LIMIT 1) sent ON true
 WHERE `+by.where+` AND i.starts_at+make_interval(mins=>i.duration_minutes)+interval '24 hours'>$2 AND gc.disabled_at IS NULL
 AND (g.kind<>'member' OR EXISTS (SELECT 1 FROM company_members cm WHERE cm.company_id=i.company_id AND cm.user_id=g.user_id))
 ORDER BY i.starts_at,i.id LIMIT `+fmt.Sprint(maxMine), append([]any{by.value, now}, by.more...)...)
	if err != nil {
		return nil, fmt.Errorf("read interview of a guest: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (found, error) { return scan(row, now) })
	if err != nil {
		return nil, fmt.Errorf("read interview of a guest: %w", err)
	}
	return out, nil
}

func scan(row pgx.CollectableRow, now time.Time) (found, error) {
	var f found
	w, v := &f.who, &f.View
	var status string
	var removed bool
	var others, days []byte
	err := row.Scan(
		&w.guest, &w.company, &w.vacancy, &w.participation, &w.contact, &w.user, &v.ID, &status, &removed, &v.Guest.Kind, &v.Guest.Name, &v.Email,
		&v.Agency, &v.Recruiter, &v.RecruiterEmail, &v.Vacancy, &v.Client, &v.Candidate, &v.StartsAt, &v.Minutes, &v.Mode, &v.Place, &v.Message, &v.CancelMessage, &v.Sequence, &v.Revision,
		&v.Answer.Response, &v.Answer.RespondedAt, &days, &v.Answer.Part, &v.Answer.Note, &v.Answer.Leaves, &others, &f.submission, &f.batch)
	if err != nil {
		return f, err
	}
	if err := errors.Join(json.Unmarshal(days, &v.Answer.Days), json.Unmarshal(others, &v.Others)); err != nil {
		return f, err
	}
	v.StartsAt, v.Now, v.State = v.StartsAt.UTC(), now.UTC(), stateOpen
	if v.Answer.RespondedAt != nil {
		at := v.Answer.RespondedAt.UTC()
		v.Answer.RespondedAt = &at
	}
	if v.Guest.Kind == app.KindOther {
		v.Candidate = firstName(v.Candidate)
		for i := range v.Others {
			if v.Others[i].Kind == app.KindCandidate {
				v.Others[i].Name = v.Candidate
			}
		}
	}
	switch {
	case status == app.StatusCancelled || removed:
		// Whoever no longer comes needs to know that, not where or with whom.
		v.State, v.Place, v.Message, v.Others = stateCancelled, nil, nil, []Person{}
	case !now.Before(v.StartsAt.Add(time.Duration(v.Minutes) * time.Minute)):
		v.State = statePast
	}
	v.CanAnswer = v.State == stateOpen && now.Before(v.StartsAt)
	return f, nil
}

func firstName(name string) string {
	first, _, _ := strings.Cut(strings.TrimSpace(name), " ")
	return first
}

// Answer keeps what the guest said, and answers with the interview as it ends up. Saying the same again changes nothing.
func (s *Store) Answer(ctx context.Context, token string, in Answer, now time.Time) (View, error) {
	hash, ok := hashToken(token)
	if !ok {
		return View{}, ErrUnknown
	}
	after, err := s.answer(ctx, byLink(hash), in, now)
	return after.View, err
}

// AnswerAs is the same answer from the portal of the client, where the contact is already known.
func (s *Store) AnswerAs(ctx context.Context, contact, interview uuid.UUID, in Answer, now time.Time) (Mine, error) {
	after, err := s.answer(ctx, byContact(contact, interview), in, now)
	return after.mine(), err
}

func (s *Store) answer(ctx context.Context, key key, in Answer, now time.Time) (found, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return found{}, fmt.Errorf("answer interview: %w", err)
	}
	defer tx.Rollback(context.WithoutCancel(ctx))
	// The recruiter holds this row to move it: one of the two waits, and the second sees what the first did.
	if _, err := tx.Exec(ctx, key.hold, append([]any{key.value}, key.more...)...); err != nil {
		return found{}, fmt.Errorf("hold interview: %w", err)
	}
	before, err := look(ctx, tx, key, now)
	if err != nil {
		return found{}, err
	}
	switch {
	case !before.CanAnswer:
		return found{}, app.ErrClosed
	case in.Sequence != before.Sequence:
		return found{}, &app.Changed{}
	case in.Leaves && before.Guest.Kind != app.KindCandidate:
		return found{}, &app.Invalid{Fields: []app.Field{{Field: "leaves_process", Code: "invalid"}}}
	}
	changed, err := tx.Exec(ctx, `UPDATE interview_guests SET response=$2,responded_at=$3,can_days=$4,can_part=$5,note=$6,leaves_process=$7
 WHERE id=$1 AND (response,COALESCE(can_days,'{}'),can_part,note,leaves_process) IS DISTINCT FROM ($2,COALESCE($4::date[],'{}'),$5,$6,$7)`,
		before.guest, in.Response, now, in.Days, in.Part, in.Note, in.Leaves)
	if err != nil {
		return found{}, fmt.Errorf("answer interview: %w", err)
	}
	if changed.RowsAffected() == 0 {
		return before, nil
	}
	// A recruiter who is editing right now is told that somebody answered, instead of writing over it.
	if _, err := tx.Exec(ctx, `UPDATE interviews SET version=version+1,updated_at=$2 WHERE id=$1`, before.View.ID, now); err != nil {
		return found{}, fmt.Errorf("number interview: %w", err)
	}
	event := audit.AuditEvent{ID: uuid.New(), ActorType: audit.ActorTypeSystem, EventType: audit.EventInterviewAnswered, EntityType: audit.EntityInterview, EntityID: before.View.ID, CompanyID: &before.company, VacancyID: &before.vacancy,
		Metadata: map[string]string{"vacancy_id": before.vacancy.String(), "participation_id": before.participation.String(), "interview_id": before.View.ID.String(), "guest_kind": before.Guest.Kind, "response": in.Response}}
	switch {
	case before.contact != nil:
		event.ActorType, event.ActorID = audit.ActorTypeClientContact, before.contact
	case before.user != nil:
		event.ActorType, event.ActorID = audit.ActorTypeUser, before.user
	}
	if err := s.audit.Append(ctx, tx, event); err != nil {
		return found{}, fmt.Errorf("audit answer: %w", err)
	}
	after, err := look(ctx, tx, key, now)
	if err != nil {
		return found{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return found{}, fmt.Errorf("answer interview: %w", err)
	}
	return after, nil
}
