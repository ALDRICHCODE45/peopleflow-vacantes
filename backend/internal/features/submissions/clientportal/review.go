package clientportal

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"time"

	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	submissions "github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/application"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var (
	// ErrNotFound is anything this contact did not receive.
	ErrNotFound        = errors.New("not received by this contact")
	ErrCannotDecide    = errors.New("contact may not decide")
	ErrAlreadyDecided  = errors.New("another contact decided")
	ErrAnswerFinal     = errors.New("answer took effect")
	ErrWithdrawn       = errors.New("submission is withdrawn")
	ErrNothingApproved = errors.New("no approved submission in the batch")
	ErrStorage         = errors.New("cv storage unavailable")
)

// Storage opens a private file by its key.
type Storage interface {
	Open(context.Context, string) (io.ReadCloser, error)
}

// Batch is one group of candidates as the contact received it.
type Batch struct {
	ID            uuid.UUID  `json:"id"`
	VacancyID     uuid.UUID  `json:"vacancy_id"`
	VacancyTitle  string     `json:"vacancy_title"`
	RecruiterName string     `json:"recruiter_name"`
	Message       string     `json:"message"`
	SentAt        time.Time  `json:"sent_at"`
	DueAt         *time.Time `json:"due_at"`
	Total         int        `json:"total"`
	Answered      int        `json:"answered"`
	// Names are the first three that are still there, as they were sent: enough to tell two groups of a day apart.
	Names []string `json:"candidate_names"`
	Days  []string `json:"availability_days"`
	Note  *string  `json:"client_note"`
}

// Submission is the only shape of a candidate that leaves the portal (contract §6.3). A withdrawn one keeps nothing but
// the name, so the screen can say who is no longer there.
type Submission struct {
	ID              uuid.UUID           `json:"id"`
	BatchID         uuid.UUID           `json:"batch_id"`
	VacancyTitle    string              `json:"vacancy_title"`
	RecruiterName   string              `json:"recruiter_name"`
	Status          string              `json:"status"`
	Name            string              `json:"candidate_name"`
	Role            *string             `json:"candidate_role"`
	CurrentEmployer *string             `json:"candidate_current_employer"`
	City            *string             `json:"candidate_city"`
	ExperienceYears *string             `json:"candidate_experience_years"`
	CanStart        *string             `json:"candidate_can_start"`
	Salary          *submissions.Salary `json:"candidate_salary"`
	Phone           *string             `json:"candidate_phone"`
	Email           *string             `json:"candidate_email"`
	RecruiterNote   *string             `json:"recruiter_note"`
	Checklist       []Criterion         `json:"checklist"`
	HasCV           bool                `json:"has_cv"`
	CVType          *string             `json:"cv_type"`
	DecidedBy       *string             `json:"decided_by"`
	DecidedByMe     bool                `json:"decided_by_me"`
	DecidedAt       *time.Time          `json:"decided_at"`
	EffectiveAt     *time.Time          `json:"effective_at"`
	CanChange       bool                `json:"can_change"`
	WithdrawnAt     *time.Time          `json:"withdrawn_at"`
	Messages        []Message           `json:"messages"`
}

type Criterion struct {
	Label      string  `json:"label"`
	Importance string  `json:"importance"`
	Result     string  `json:"result"`
	Note       *string `json:"note"`
}

type Message struct {
	AuthorKind string    `json:"author_kind"`
	AuthorName string    `json:"author_name"`
	Mine       bool      `json:"mine"`
	Body       string    `json:"body"`
	CreatedAt  time.Time `json:"created_at"`
}

// CV is an open file; the caller closes it.
type CV struct {
	Candidate, ContentType string
	Size                   int64
	Reader                 io.ReadCloser
}

// receivedSQL limits everything to the batches this contact ($1) received.
const receivedSQL = ` FROM client_batches b
 JOIN client_batch_recipients r ON r.batch_id=b.id AND r.contact_id=$1
 JOIN users u ON u.id=b.sent_by
 JOIN job_drafts d ON d.id=b.vacancy_id `

const titleSQL = `COALESCE(convert_from(d.fields,'UTF8')::jsonb->'fields'->>'title','')`

const batchSQL = `SELECT b.id,b.vacancy_id,` + titleSQL + `,u.full_name,b.message,b.sent_at,b.due_at,shown.total,shown.answered,
 COALESCE(ARRAY(SELECT s.disclosed->>'full_name' FROM client_submissions s WHERE s.batch_id=b.id AND s.status<>'withdrawn' ORDER BY s.position,s.id LIMIT 3),'{}'),
 COALESCE(ARRAY(SELECT to_char(day,'YYYY-MM-DD') FROM unnest(b.availability_days) day ORDER BY day),'{}'),b.client_note` + receivedSQL + `
 CROSS JOIN LATERAL (SELECT count(*) FILTER (WHERE s.status<>'withdrawn') AS total,count(*) FILTER (WHERE s.status IN ('approved','rejected')) AS answered
  FROM client_submissions s WHERE s.batch_id=b.id) shown `

// An answer can change while its author asks and it has not taken effect.
const openAnswerSQL = `(cs.status IN ('approved','rejected') AND cs.outcome IS NULL AND cs.effective_at>clock_timestamp())`

const submissionSQL = `SELECT cs.id,cs.batch_id,` + titleSQL + `,u.full_name,cs.status,cs.disclosed,cs.checklist_snapshot,cs.recruiter_note,
 COALESCE(own.content_type,company.content_type),decider.full_name,cs.decided_by_contact IS NOT DISTINCT FROM $1,cs.decided_at,cs.effective_at,` + openAnswerSQL + `,cs.updated_at,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('author_kind',m.author_kind,'author_name',COALESCE(mu.full_name,mc.full_name),'mine',m.author_kind='client_contact' AND m.author_id=$1,'body',m.body,'created_at',m.created_at) ORDER BY m.created_at,m.id)
  FROM client_submission_messages m
  LEFT JOIN users mu ON m.author_kind='recruiter' AND mu.id=m.author_id
  LEFT JOIN client_contacts mc ON m.author_kind='client_contact' AND mc.id=m.author_id
  WHERE m.submission_id=cs.id),'[]'::jsonb)` + receivedSQL + `
 JOIN client_submissions cs ON cs.batch_id=b.id
 LEFT JOIN client_contacts decider ON decider.id=cs.decided_by_contact
 LEFT JOIN candidate_cv_versions own ON cs.cv_source='candidate' AND own.id=cs.cv_version_ref
 LEFT JOIN company_candidate_cvs company ON cs.cv_source='company' AND company.id=cs.cv_version_ref AND company.company_id=cs.company_id `

type querier interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
}

func scanBatch(row pgx.CollectableRow) (Batch, error) {
	var b Batch
	err := row.Scan(&b.ID, &b.VacancyID, &b.VacancyTitle, &b.RecruiterName, &b.Message, &b.SentAt, &b.DueAt, &b.Total, &b.Answered, &b.Names, &b.Days, &b.Note)
	b.SentAt = b.SentAt.UTC()
	utc(b.DueAt)
	return b, err
}

func scanSubmission(row pgx.CollectableRow) (Submission, error) {
	var s Submission
	var disclosed submissions.Disclosed
	var checklist []submissions.SnapshotItem
	var updated time.Time
	if err := row.Scan(&s.ID, &s.BatchID, &s.VacancyTitle, &s.RecruiterName, &s.Status, &disclosed, &checklist, &s.RecruiterNote,
		&s.CVType, &s.DecidedBy, &s.DecidedByMe, &s.DecidedAt, &s.EffectiveAt, &s.CanChange, &updated, &s.Messages); err != nil {
		return s, err
	}
	if s.Status == submissions.StatusWithdrawn {
		updated = updated.UTC()
		return Submission{ID: s.ID, BatchID: s.BatchID, VacancyTitle: s.VacancyTitle, RecruiterName: s.RecruiterName, Status: s.Status, Name: disclosed.FullName, WithdrawnAt: &updated, Checklist: []Criterion{}, Messages: []Message{}}, nil
	}
	s.Name, s.Role, s.CurrentEmployer, s.City, s.ExperienceYears = disclosed.FullName, disclosed.Title, disclosed.Company, disclosed.Location, disclosed.Years
	s.CanStart, s.Salary, s.Phone, s.Email = disclosed.CanStart, disclosed.Salary, disclosed.Phone, disclosed.Email
	s.HasCV = s.CVType != nil
	s.CanChange = s.CanChange && s.DecidedByMe
	s.Checklist = make([]Criterion, 0, len(checklist))
	for _, item := range checklist {
		s.Checklist = append(s.Checklist, Criterion{Label: item.Label, Importance: item.Importance, Result: item.Result, Note: item.Note})
	}
	utc(s.DecidedAt)
	utc(s.EffectiveAt)
	for i := range s.Messages {
		s.Messages[i].CreatedAt = s.Messages[i].CreatedAt.UTC()
	}
	return s, nil
}

func utc(at *time.Time) {
	if at != nil {
		*at = at.UTC()
	}
}

// Batches lists what this contact received, newest first. A group with nothing left to show is not listed.
func (s *Store) Batches(ctx context.Context, who Session) ([]Batch, error) {
	rows, err := s.pool.Query(ctx, batchSQL+`WHERE shown.total>0 ORDER BY b.sent_at DESC,b.id DESC LIMIT 100`, who.ContactID)
	if err != nil {
		return nil, fmt.Errorf("list portal batches: %w", err)
	}
	batches, err := pgx.CollectRows(rows, scanBatch)
	if err != nil {
		return nil, fmt.Errorf("list portal batches: %w", err)
	}
	return batches, nil
}

func readBatch(ctx context.Context, q querier, who Session, batch uuid.UUID) (Batch, error) {
	rows, err := q.Query(ctx, batchSQL+`WHERE b.id=$2`, who.ContactID, batch)
	return one(rows, err, scanBatch, "read portal batch")
}

func readSubmission(ctx context.Context, q querier, who Session, submission uuid.UUID) (Submission, error) {
	rows, err := q.Query(ctx, submissionSQL+`WHERE cs.id=$2`, who.ContactID, submission)
	return one(rows, err, scanSubmission, "read portal submission")
}

func one[T any](rows pgx.Rows, err error, scan pgx.RowToFunc[T], doing string) (T, error) {
	var out T
	if err == nil {
		out, err = pgx.CollectExactlyOneRow(rows, scan)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return out, ErrNotFound
	}
	if err != nil {
		return out, fmt.Errorf("%s: %w", doing, err)
	}
	return out, nil
}

// Open returns a group with its candidates, in the recruiter's order, and remembers that this contact has seen it.
func (s *Store) Open(ctx context.Context, who Session, batch uuid.UUID) (Batch, []Submission, error) {
	group, err := readBatch(ctx, s.pool, who, batch)
	if err != nil {
		return Batch{}, nil, err
	}
	rows, err := s.pool.Query(ctx, submissionSQL+`WHERE b.id=$2 ORDER BY cs.position,cs.id`, who.ContactID, batch)
	if err != nil {
		return Batch{}, nil, fmt.Errorf("list portal submissions: %w", err)
	}
	items, err := pgx.CollectRows(rows, scanSubmission)
	if err != nil {
		return Batch{}, nil, fmt.Errorf("list portal submissions: %w", err)
	}
	if _, err := s.pool.Exec(ctx, `UPDATE client_batch_recipients SET first_viewed_at=clock_timestamp() WHERE batch_id=$1 AND contact_id=$2 AND first_viewed_at IS NULL`, batch, who.ContactID); err != nil {
		// Already read: the client gets it, and the next visit records the view.
		slog.Error("portal view not recorded", "error", err)
	}
	return group, items, nil
}

// Submission returns one candidate and remembers the first time this contact opened it.
func (s *Store) Submission(ctx context.Context, who Session, submission uuid.UUID) (Submission, error) {
	out, err := readSubmission(ctx, s.pool, who, submission)
	if err != nil || out.Status == submissions.StatusWithdrawn {
		return out, err
	}
	if _, err := s.pool.Exec(ctx, `INSERT INTO client_submission_views(submission_id,contact_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, submission, who.ContactID); err != nil {
		return Submission{}, fmt.Errorf("record portal view: %w", err)
	}
	return out, nil
}

// locked is one submission held for a write.
type locked struct {
	status                          string
	company, vacancy, participation uuid.UUID
	sentBy                          uuid.UUID
	decidedBy                       *uuid.UUID
	reason, comment                 *string
	open                            bool
	submission, actor               uuid.UUID
}

func (l locked) event(kind string, metadata map[string]any) audit.AuditEvent {
	metadata["submission_id"] = l.submission.String()
	return audit.AuditEvent{ID: uuid.New(), ActorType: audit.ActorTypeClientContact, ActorID: &l.actor, EventType: kind, EntityType: audit.EntityClientSubmission, EntityID: l.submission, CompanyID: &l.company, VacancyID: &l.vacancy, StructuredMetadata: metadata}
}

// change locks a submission this contact received, runs fn and returns the submission as it ends up.
func (s *Store) change(ctx context.Context, who Session, submission uuid.UUID, fn func(pgx.Tx, locked) error) (Submission, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Submission{}, err
	}
	defer tx.Rollback(ctx)
	row := locked{submission: submission, actor: who.ContactID}
	err = tx.QueryRow(ctx, `SELECT cs.status,cs.company_id,cs.vacancy_id,cs.decided_by_contact,cs.decision_reason_code,cs.decision_comment,`+openAnswerSQL+`,cs.participation_id,b.sent_by
 FROM client_submissions cs JOIN client_batch_recipients r ON r.batch_id=cs.batch_id AND r.contact_id=$2 JOIN client_batches b ON b.id=cs.batch_id WHERE cs.id=$1 FOR UPDATE OF cs`, submission, who.ContactID).
		Scan(&row.status, &row.company, &row.vacancy, &row.decidedBy, &row.reason, &row.comment, &row.open, &row.participation, &row.sentBy)
	if errors.Is(err, pgx.ErrNoRows) {
		return Submission{}, ErrNotFound
	}
	if err != nil {
		return Submission{}, fmt.Errorf("lock submission: %w", err)
	}
	if row.status == submissions.StatusWithdrawn {
		return Submission{}, ErrWithdrawn
	}
	if err := fn(tx, row); err != nil {
		return Submission{}, err
	}
	out, err := readSubmission(ctx, tx, who, submission)
	if err != nil {
		return Submission{}, err
	}
	return out, tx.Commit(ctx)
}

// Answer decides, or changes a decision inside its ten minutes. Sending the same answer again changes nothing, so a
// retry after a lost reply neither fails nor starts the ten minutes over. The first contact to answer decides.
func (s *Store) Answer(ctx context.Context, who Session, submission uuid.UUID, answer submissions.Answer) (Submission, error) {
	return s.change(ctx, who, submission, func(tx pgx.Tx, row locked) error {
		if !who.CanDecide {
			return ErrCannotDecide
		}
		kind, metadata := audit.EventSubmissionDecided, map[string]any{"decision": answer.Decision, "contact_id": who.ContactID.String()}
		if row.status != submissions.StatusSent {
			if row.decidedBy == nil || *row.decidedBy != who.ContactID {
				return ErrAlreadyDecided
			}
			if row.status == answer.Decision && same(row.reason, answer.Reason) && same(row.comment, answer.Comment) {
				return nil
			}
			if !row.open {
				return ErrAnswerFinal
			}
			kind, metadata = audit.EventSubmissionDecisionChanged, map[string]any{"previous_decision": row.status, "new_decision": answer.Decision, "contact_id": who.ContactID.String()}
		}
		if _, err := tx.Exec(ctx, `UPDATE client_submissions SET status=$2,decision_reason_code=$3,decision_comment=$4,decided_by_contact=$5,
 decided_at=t.now,effective_at=t.now+interval '10 minutes',updated_at=t.now,version=version+1 FROM (SELECT clock_timestamp() AS now) t WHERE id=$1`,
			submission, answer.Decision, answer.Reason, answer.Comment, who.ContactID); err != nil {
			return fmt.Errorf("store answer: %w", err)
		}
		if err := s.audit.Append(ctx, tx, row.event(kind, metadata)); err != nil {
			return fmt.Errorf("audit answer: %w", err)
		}
		return nil
	})
}

func same(a, b *string) bool { return (a == nil) == (b == nil) && (a == nil || *a == *b) }

// Ask adds a message of the contact. It needs no permission to decide.
func (s *Store) Ask(ctx context.Context, who Session, submission uuid.UUID, body string) (Submission, error) {
	return s.change(ctx, who, submission, func(tx pgx.Tx, row locked) error {
		if _, err := tx.Exec(ctx, `INSERT INTO client_submission_messages(id,company_id,submission_id,author_kind,author_id,body,created_at) VALUES($1,$2,$3,$4,$5,$6,clock_timestamp())`,
			uuid.Must(uuid.NewV7()), row.company, submission, submissions.AuthorClientContact, who.ContactID, body); err != nil {
			return fmt.Errorf("insert message: %w", err)
		}
		if err := s.audit.Append(ctx, tx, row.event(audit.EventSubmissionMessageSent, map[string]any{
			"author_kind":       submissions.AuthorClientContact,
			"vacancy_id":        row.vacancy.String(),
			"participation_id":  row.participation.String(),
			"recipient_user_id": row.sentBy.String(),
			"contact_id":        who.ContactID.String(),
		})); err != nil {
			return fmt.Errorf("audit message: %w", err)
		}
		return nil
	})
}

// Close stores what the client says about the whole group, replacing what was there. Days only make sense when
// somebody is going to be interviewed.
func (s *Store) Close(ctx context.Context, who Session, batch uuid.UUID, closing submissions.Closing) (Batch, error) {
	if !who.CanDecide {
		// Someone who only looks must still learn that a foreign group does not exist.
		if _, err := readBatch(ctx, s.pool, who, batch); err != nil {
			return Batch{}, err
		}
		return Batch{}, ErrCannotDecide
	}
	tag, err := s.pool.Exec(ctx, `UPDATE client_batches b SET availability_days=$3,client_note=$4 WHERE b.id=$2
 AND EXISTS (SELECT 1 FROM client_batch_recipients r WHERE r.batch_id=b.id AND r.contact_id=$1)
 AND (cardinality($3::date[])=0 OR EXISTS (SELECT 1 FROM client_submissions s WHERE s.batch_id=b.id AND s.status='approved'))`, who.ContactID, batch, closing.Days, closing.Note)
	if err != nil {
		return Batch{}, fmt.Errorf("store closing: %w", err)
	}
	out, err := readBatch(ctx, s.pool, who, batch)
	if err == nil && tag.RowsAffected() == 0 {
		return Batch{}, ErrNothingApproved
	}
	return out, err
}

// CV opens exactly the file that was sent, not a later one.
func (s *Store) CV(ctx context.Context, who Session, submission uuid.UUID) (CV, error) {
	var out CV
	var key string
	err := s.pool.QueryRow(ctx, `SELECT cs.disclosed->>'full_name',COALESCE(own.content_type,company.content_type),COALESCE(own.size,company.size),COALESCE(own.storage_key,company.storage_key)
 FROM client_submissions cs
 JOIN client_batch_recipients r ON r.batch_id=cs.batch_id AND r.contact_id=$1
 LEFT JOIN candidate_cv_versions own ON cs.cv_source='candidate' AND own.id=cs.cv_version_ref
 LEFT JOIN company_candidate_cvs company ON cs.cv_source='company' AND company.id=cs.cv_version_ref AND company.company_id=cs.company_id
 WHERE cs.id=$2 AND cs.status<>'withdrawn' AND COALESCE(own.id,company.id) IS NOT NULL`, who.ContactID, submission).Scan(&out.Candidate, &out.ContentType, &out.Size, &key)
	if errors.Is(err, pgx.ErrNoRows) {
		return CV{}, ErrNotFound
	}
	if err != nil {
		return CV{}, fmt.Errorf("read portal cv: %w", err)
	}
	if s.files == nil {
		return CV{}, ErrStorage
	}
	if out.Reader, err = s.files.Open(ctx, key); err != nil {
		return CV{}, fmt.Errorf("%w: %w", ErrStorage, err)
	}
	return out, nil
}
