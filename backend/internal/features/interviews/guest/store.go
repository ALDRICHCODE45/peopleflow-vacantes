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
	_, view, err := look(ctx, s.pool, hash, now)
	return view, err
}

type querier interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}

// who is what the write needs and the page does not.
type who struct {
	guest, company, vacancy, participation uuid.UUID
	contact, user                          *uuid.UUID
}

// look reads by the hash of the link. It works until a day after the interview, wherever it moves, while the person can
// still be written to.
func look(ctx context.Context, db querier, hash []byte, now time.Time) (who, View, error) {
	var w who
	var v View
	var status string
	var removed bool
	var others, days []byte
	err := db.QueryRow(ctx, `SELECT g.id,i.company_id,i.vacancy_id,i.participation_id,g.contact_id,g.user_id,i.id,i.status,g.removed_at IS NOT NULL,g.kind,
 CASE g.kind WHEN 'candidate' THEN `+postgres.CandidateNameSQL+` WHEN 'contact' THEN gc.full_name WHEN 'member' THEN gu.full_name ELSE g.name END,
 COALESCE(CASE g.kind WHEN 'candidate' THEN `+postgres.CandidateEmailSQL+` WHEN 'contact' THEN gc.email WHEN 'member' THEN gu.email ELSE g.email END,''),
 co.name,COALESCE(sc.full_name,''),COALESCE(sc.email,''),COALESCE(convert_from(d.fields,'UTF8')::jsonb->'fields'->>'title',''),CASE WHEN rq.kind='client' THEN rq.name END,`+postgres.CandidateNameSQL+`,
 i.starts_at,i.duration_minutes,i.mode,i.place,i.message,i.cancel_message,i.sequence,1+floor(extract(epoch FROM $2::timestamptz-i.created_at))::int,
 g.response,g.responded_at,COALESCE(to_jsonb(g.can_days),'[]'::jsonb),g.can_part,g.note,g.leaves_process,
 (SELECT COALESCE(jsonb_agg(jsonb_build_object('kind',x.kind,'name',CASE x.kind WHEN 'candidate' THEN `+postgres.CandidateNameSQL+` WHEN 'contact' THEN xc.full_name WHEN 'member' THEN xu.full_name ELSE x.name END)
   ORDER BY array_position(ARRAY['candidate','contact','member','other'],x.kind),x.created_at,x.id),'[]'::jsonb)
  FROM interview_guests x LEFT JOIN client_contacts xc ON xc.id=x.contact_id LEFT JOIN users xu ON xu.id=x.user_id WHERE x.interview_id=i.id AND x.id<>g.id AND x.removed_at IS NULL)
 FROM interview_links l JOIN interview_guests g ON g.id=l.guest_id JOIN interviews i ON i.id=g.interview_id JOIN job_drafts d ON d.id=i.vacancy_id
 JOIN companies co ON co.id=i.company_id AND co.deleted_at IS NULL AND co.status='active' JOIN process_participations p ON p.id=i.participation_id
 LEFT JOIN job_draft_requesters rq ON rq.id=d.requester_id AND rq.company_id=d.company_id
 LEFT JOIN users u ON u.id=p.candidate_id LEFT JOIN company_candidates cc ON cc.id=p.company_candidate_id AND cc.company_id=i.company_id
 LEFT JOIN company_candidate_corrections o ON o.company_id=i.company_id AND o.user_id=p.candidate_id
 LEFT JOIN client_contacts gc ON gc.id=g.contact_id LEFT JOIN users gu ON gu.id=g.user_id
 LEFT JOIN users sc ON sc.id=i.scheduled_by AND EXISTS (SELECT 1 FROM company_members cm WHERE cm.company_id=i.company_id AND cm.user_id=sc.id)
 WHERE l.token_sha256=$1 AND i.starts_at+make_interval(mins=>i.duration_minutes)+interval '24 hours'>$2 AND gc.disabled_at IS NULL
 AND (g.kind<>'member' OR EXISTS (SELECT 1 FROM company_members cm WHERE cm.company_id=i.company_id AND cm.user_id=g.user_id))`, hash, now).Scan(
		&w.guest, &w.company, &w.vacancy, &w.participation, &w.contact, &w.user, &v.ID, &status, &removed, &v.Guest.Kind, &v.Guest.Name, &v.Email,
		&v.Agency, &v.Recruiter, &v.RecruiterEmail, &v.Vacancy, &v.Client, &v.Candidate, &v.StartsAt, &v.Minutes, &v.Mode, &v.Place, &v.Message, &v.CancelMessage, &v.Sequence, &v.Revision,
		&v.Answer.Response, &v.Answer.RespondedAt, &days, &v.Answer.Part, &v.Answer.Note, &v.Answer.Leaves, &others)
	if errors.Is(err, pgx.ErrNoRows) {
		return w, View{}, ErrUnknown
	}
	if err != nil {
		return w, View{}, fmt.Errorf("read interview by link: %w", err)
	}
	if err := errors.Join(json.Unmarshal(days, &v.Answer.Days), json.Unmarshal(others, &v.Others)); err != nil {
		return w, View{}, fmt.Errorf("read interview by link: %w", err)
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
	return w, v, nil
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
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return View{}, fmt.Errorf("answer interview: %w", err)
	}
	defer tx.Rollback(context.WithoutCancel(ctx))
	// The recruiter holds this row to move it: one of the two waits, and the second sees what the first did.
	if _, err := tx.Exec(ctx, `SELECT 1 FROM interviews i JOIN interview_guests g ON g.interview_id=i.id JOIN interview_links l ON l.guest_id=g.id WHERE l.token_sha256=$1 FOR UPDATE OF i`, hash); err != nil {
		return View{}, fmt.Errorf("hold interview: %w", err)
	}
	by, before, err := look(ctx, tx, hash, now)
	if err != nil {
		return View{}, err
	}
	switch {
	case !before.CanAnswer:
		return View{}, app.ErrClosed
	case in.Sequence != before.Sequence:
		return View{}, &app.Changed{}
	case in.Leaves && before.Guest.Kind != app.KindCandidate:
		return View{}, &app.Invalid{Fields: []app.Field{{Field: "leaves_process", Code: "invalid"}}}
	}
	changed, err := tx.Exec(ctx, `UPDATE interview_guests SET response=$2,responded_at=$3,can_days=$4,can_part=$5,note=$6,leaves_process=$7
 WHERE id=$1 AND (response,COALESCE(can_days,'{}'),can_part,note,leaves_process) IS DISTINCT FROM ($2,COALESCE($4::date[],'{}'),$5,$6,$7)`,
		by.guest, in.Response, now, in.Days, in.Part, in.Note, in.Leaves)
	if err != nil {
		return View{}, fmt.Errorf("answer interview: %w", err)
	}
	if changed.RowsAffected() == 0 {
		return before, nil
	}
	// A recruiter who is editing right now is told that somebody answered, instead of writing over it.
	if _, err := tx.Exec(ctx, `UPDATE interviews SET version=version+1,updated_at=$2 WHERE id=$1`, before.ID, now); err != nil {
		return View{}, fmt.Errorf("number interview: %w", err)
	}
	event := audit.AuditEvent{ID: uuid.New(), ActorType: audit.ActorTypeSystem, EventType: audit.EventInterviewAnswered, EntityType: audit.EntityInterview, EntityID: before.ID, CompanyID: &by.company, VacancyID: &by.vacancy,
		Metadata: map[string]string{"vacancy_id": by.vacancy.String(), "participation_id": by.participation.String(), "interview_id": before.ID.String(), "guest_kind": before.Guest.Kind, "response": in.Response}}
	switch {
	case by.contact != nil:
		event.ActorType, event.ActorID = audit.ActorTypeClientContact, by.contact
	case by.user != nil:
		event.ActorType, event.ActorID = audit.ActorTypeUser, by.user
	}
	if err := s.audit.Append(ctx, tx, event); err != nil {
		return View{}, fmt.Errorf("audit answer: %w", err)
	}
	_, after, err := look(ctx, tx, hash, now)
	if err != nil {
		return View{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return View{}, fmt.Errorf("answer interview: %w", err)
	}
	return after, nil
}
