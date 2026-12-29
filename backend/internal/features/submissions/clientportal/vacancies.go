package clientportal

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	submissions "github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/application"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/businessdays"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// maxCovered is how many finished vacancies the home remembers.
const maxCovered = 20

// Home is what the contact sees first (client-portal-v1 §5).
type Home struct {
	Waiting   Waiting   `json:"waiting"`
	Vacancies []Vacancy `json:"vacancies"`
	Covered   []Covered `json:"covered"`
}

// Waiting is what waits for this contact and nobody else's.
type Waiting struct {
	People     int            `json:"people"`
	Batches    []WaitingBatch `json:"batches"`
	Agreements int            `json:"agreements"`
}

type WaitingBatch struct {
	ID           uuid.UUID  `json:"id"`
	VacancyTitle string     `json:"vacancy_title"`
	People       int        `json:"people"`
	DueAt        *time.Time `json:"due_at"`
}

type Vacancy struct {
	ID         uuid.UUID `json:"id"`
	Title      string    `json:"title"`
	Openings   int       `json:"openings"`
	Hired      *int      `json:"hired"`
	Since      string    `json:"since"`
	TargetDate *string   `json:"target_date"`
	Contact    *Contact  `json:"contact"`
	Path       *Path     `json:"path"`
	facts      VacancyFact
}

// Contact is who answers for the vacancy in the agency.
type Contact struct {
	Name  string `json:"name"`
	Email string `json:"email"`
}

// Path is how many people there are in each stop (§3).
type Path struct {
	Searching int `json:"searching"`
	Reviewing int `json:"reviewing"`
	WithYou   int `json:"with_you"`
	Advancing int `json:"advancing"`
	Hired     int `json:"hired"`
}

type Covered struct {
	ID    uuid.UUID `json:"id"`
	Title string    `json:"title"`
	Days  int       `json:"days"`
}

// VacancyDetail is one vacancy with its stops open. What is off is null, never empty.
type VacancyDetail struct {
	Vacancy
	Stops      *Stops    `json:"stops"`
	Agreements *struct{} `json:"agreements"`
	Documents  *struct{} `json:"documents"`
	Times      *Times    `json:"times"`
}

// Stops says who is in each stop. Whoever was never presented to this client has no name here: they are only counted.
type Stops struct {
	Searching []Unnamed   `json:"searching"`
	Reviewing []Unnamed   `json:"reviewing"`
	WithYou   []Presented `json:"with_you"`
	Advancing []Presented `json:"advancing"`
	Hired     []Presented `json:"hired"`
}

// Presented is somebody the client received, as they were sent. The ids are null for a contact who did not get that send,
// because they may not open it.
type Presented struct {
	Submission  *uuid.UUID `json:"submission_id"`
	Batch       *uuid.UUID `json:"batch_id"`
	Name        string     `json:"name"`
	Title       *string    `json:"title"`
	InterviewAt *time.Time `json:"interview_at"`
}

// Times are natural days (P10).
type Times struct {
	Ours  int `json:"ours"`
	Yours int `json:"yours"`
}

// View is what the vacancy lets its client see (§2). The zero one shows nothing, as a vacancy from before.
type View struct{ Progress, People, Times bool }

// VacancyFact is what the portal needs of a published vacancy, that other features know.
type VacancyFact struct {
	Title       string
	Openings    int
	TargetDate  *string
	PublishedAt time.Time
	// EndedAt is null while the process is open.
	EndedAt *time.Time
	Contact *Contact
	View    View
	// Stops is the one of each column by itself. One that is not here is «Revisando».
	Stops map[uuid.UUID]Stop
}

// Sources are what the portal asks to other features.
type Sources struct {
	// Facts reads any number of vacancies at once.
	Facts func(ctx context.Context, tx pgx.Tx, company uuid.UUID, ids []uuid.UUID) (map[uuid.UUID]VacancyFact, error)
	// Profiles has only the skills that the vacancy asks for.
	Profiles func(ctx context.Context, tx pgx.Tx, vacancy uuid.UUID, people []uuid.UUID) (map[uuid.UUID]Profile, error)
	// People is CLIENT_SUBMISSIONS_ENABLED: off, nobody without their data is ever shown (§8).
	People bool
}

// Vacancies are the pages of the portal about the vacancies of a client.
type Vacancies struct {
	pool    *pgxpool.Pool
	sources Sources
	now     func() time.Time
}

func NewVacancies(pool *pgxpool.Pool, sources Sources, now func() time.Time) *Vacancies {
	return &Vacancies{pool: pool, sources: sources, now: now}
}

// Routes go behind the session of the portal.
func (v *Vacancies) Routes(r chi.Router) {
	r.Get("/home", func(w http.ResponseWriter, r *http.Request) {
		home, err := v.Home(r.Context(), FromContext(r.Context()))
		reply(w, http.StatusOK, home, err)
	})
	r.Get("/vacancies/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, ok := target(w, r)
		if !ok {
			return
		}
		detail, err := v.Detail(r.Context(), FromContext(r.Context()), id)
		reply(w, http.StatusOK, detail, err)
	})
}

// Stop is a place of the path.
type Stop string

const (
	Searching Stop = "searching"
	Reviewing Stop = "reviewing"
	WithYou   Stop = "with_you"
	Advancing Stop = "advancing"
	Hired     Stop = "hired"
)

// stopOf is §3. status is that of the last send to this client that was not withdrawn, empty without one. Whoever the
// client said no to is in none, unless they were hired anyway.
func (f VacancyFact) stopOf(stage uuid.UUID, status string) (Stop, bool) {
	own, known := f.Stops[stage]
	switch {
	case own == Hired:
		return Hired, true
	case status == submissions.StatusRejected:
		return "", false
	case status == submissions.StatusSent:
		return WithYou, true
	case status == submissions.StatusApproved:
		return Advancing, true
	case known:
		return own, true
	}
	return Reviewing, true
}

func (p *Path) add(stop Stop, people int) {
	switch stop {
	case Searching:
		p.Searching += people
	case Reviewing:
		p.Reviewing += people
	case WithYou:
		p.WithYou += people
	case Advancing:
		p.Advancing += people
	case Hired:
		p.Hired += people
	}
}

// read is one moment of the database: the numbers of a page agree with each other.
func (v *Vacancies) read(ctx context.Context, fn func(pgx.Tx) error) error {
	return pgx.BeginTxFunc(ctx, v.pool, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}, fn)
}

// seenSQL are the published vacancies that were shared with the contact $1, of the company $2, that are still of their
// client $3.
const seenSQL = `SELECT d.id FROM vacancy_client_contacts s
 JOIN job_drafts d ON d.id=s.vacancy_id AND d.company_id=$2 AND d.requester_id=$3
 JOIN vacancy_processes vp ON vp.id=d.id
 WHERE s.contact_id=$1 AND s.removed_at IS NULL `

// activeSQL are the people of the vacancies $1 that nobody discarded, with their last send to the client $2.
const activeSQL = ` FROM process_participations p
 LEFT JOIN LATERAL (SELECT s.id,s.batch_id,s.status,s.disclosed,s.created_at,s.position FROM client_submissions s
  WHERE s.participation_id=p.id AND s.client_id=$2 AND s.status<>'withdrawn' ORDER BY s.created_at DESC,s.id DESC LIMIT 1) cs ON true
 WHERE p.process_id=ANY($1) AND p.discarded_at IS NULL `

func (v *Vacancies) Home(ctx context.Context, who Session) (Home, error) {
	out := Home{Waiting: Waiting{Batches: []WaitingBatch{}}, Vacancies: []Vacancy{}, Covered: []Covered{}}
	err := v.read(ctx, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, batchSQL+`JOIN vacancy_processes vp ON vp.id=b.vacancy_id
 WHERE shown.total>shown.answered AND vp.process_status<>'finished' ORDER BY b.due_at NULLS LAST,b.sent_at,b.id`, who.ContactID)
		if err != nil {
			return fmt.Errorf("list waiting batches: %w", err)
		}
		waiting, err := pgx.CollectRows(rows, scanBatch)
		if err != nil {
			return fmt.Errorf("list waiting batches: %w", err)
		}
		for _, batch := range waiting {
			people := batch.Total - batch.Answered
			out.Waiting.People += people
			out.Waiting.Batches = append(out.Waiting.Batches, WaitingBatch{ID: batch.ID, VacancyTitle: batch.VacancyTitle, People: people, DueAt: batch.DueAt})
		}
		rows, err = tx.Query(ctx, seenSQL+`ORDER BY vp.published_at DESC,d.id`, who.ContactID, who.CompanyID, who.ClientID)
		if err != nil {
			return fmt.Errorf("list portal vacancies: %w", err)
		}
		ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
		if err != nil {
			return fmt.Errorf("list portal vacancies: %w", err)
		}
		all, err := v.describe(ctx, tx, who, ids)
		if err != nil {
			return err
		}
		var covered []Vacancy
		for _, vacancy := range all {
			switch {
			case vacancy.facts.EndedAt == nil:
				out.Vacancies = append(out.Vacancies, vacancy)
			case vacancy.Hired != nil && *vacancy.Hired >= vacancy.Openings:
				covered = append(covered, vacancy)
			}
		}
		slices.SortStableFunc(covered, func(a, b Vacancy) int { return b.facts.EndedAt.Compare(*a.facts.EndedAt) })
		for _, vacancy := range covered[:min(len(covered), maxCovered)] {
			out.Covered = append(out.Covered, Covered{ID: vacancy.ID, Title: vacancy.Title, Days: days(dayOf(vacancy.facts.PublishedAt), dayOf(*vacancy.facts.EndedAt))})
		}
		return nil
	})
	return out, err
}

func (v *Vacancies) Detail(ctx context.Context, who Session, id uuid.UUID) (VacancyDetail, error) {
	var out VacancyDetail
	err := v.read(ctx, func(tx pgx.Tx) error {
		var seen uuid.UUID
		err := tx.QueryRow(ctx, seenSQL+`AND d.id=$4`, who.ContactID, who.CompanyID, who.ClientID, id).Scan(&seen)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("read portal vacancy: %w", err)
		}
		described, err := v.describe(ctx, tx, who, []uuid.UUID{seen})
		if err != nil {
			return err
		}
		out.Vacancy = described[0]
		if out.facts.View.Progress {
			if out.Stops, err = v.stops(ctx, tx, who, out.Vacancy); err != nil {
				return err
			}
		}
		if out.facts.View.Times {
			if out.Times, err = v.times(ctx, tx, who, out.Vacancy); err != nil {
				return err
			}
		}
		return nil
	})
	return out, err
}

// describe keeps the order of ids, and asks the same of the database for one vacancy as for a hundred.
func (v *Vacancies) describe(ctx context.Context, tx pgx.Tx, who Session, ids []uuid.UUID) ([]Vacancy, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	facts, err := v.sources.Facts(ctx, tx, who.CompanyID, ids)
	if err != nil {
		return nil, fmt.Errorf("read portal vacancies: %w", err)
	}
	rows, err := tx.Query(ctx, `SELECT p.process_id,p.stage_id,COALESCE(cs.status,''),count(*)`+activeSQL+`GROUP BY 1,2,3`, ids, who.ClientID)
	if err != nil {
		return nil, fmt.Errorf("count people of portal vacancies: %w", err)
	}
	paths := make(map[uuid.UUID]*Path, len(ids))
	for _, id := range ids {
		paths[id] = &Path{}
	}
	var vacancy, stage uuid.UUID
	var status string
	var people int
	if _, err := pgx.ForEachRow(rows, []any{&vacancy, &stage, &status, &people}, func() error {
		if stop, counted := facts[vacancy].stopOf(stage, status); counted {
			paths[vacancy].add(stop, people)
		}
		return nil
	}); err != nil {
		return nil, fmt.Errorf("count people of portal vacancies: %w", err)
	}
	out := make([]Vacancy, 0, len(ids))
	for _, id := range ids {
		fact, ok := facts[id]
		if !ok {
			return nil, fmt.Errorf("portal vacancy %s has no facts", id)
		}
		vacancy := Vacancy{ID: id, Title: fact.Title, Openings: fact.Openings, Since: dayOf(fact.PublishedAt).Format(time.DateOnly), TargetDate: fact.TargetDate, Contact: fact.Contact, facts: fact}
		if fact.View.Progress {
			vacancy.Path, vacancy.Hired = paths[id], &paths[id].Hired
		}
		out = append(out, vacancy)
	}
	return out, nil
}

// stops lists who is in each one. An interview is told only when somebody of this client is invited, and once its
// invitation leaves (interviews-v1 §7).
func (v *Vacancies) stops(ctx context.Context, tx pgx.Tx, who Session, vacancy Vacancy) (*Stops, error) {
	rows, err := tx.Query(ctx, `SELECT p.id,p.stage_id,COALESCE(cs.status,''),cs.id,cs.batch_id,COALESCE(cs.disclosed->>'full_name',''),cs.disclosed->>'professional_title',
 EXISTS (SELECT 1 FROM client_batch_recipients r WHERE r.batch_id=cs.batch_id AND r.contact_id=$3),
 (SELECT min(i.starts_at) FROM interviews i WHERE i.participation_id=p.id AND i.status='scheduled' AND i.outcome IS NULL AND i.starts_at+make_interval(mins=>i.duration_minutes)>$4
   AND EXISTS (SELECT 1 FROM interview_guests g JOIN client_contacts c ON c.id=g.contact_id WHERE g.interview_id=i.id AND c.client_id=$2 AND g.removed_at IS NULL AND g.created_at<=$4::timestamptz-interval '60 seconds'))`+
		activeSQL+`ORDER BY cs.created_at,cs.position,cs.id`, []uuid.UUID{vacancy.ID}, who.ClientID, who.ContactID, v.now())
	if err != nil {
		return nil, fmt.Errorf("list people of a portal vacancy: %w", err)
	}
	out := &Stops{WithYou: []Presented{}, Advancing: []Presented{}, Hired: []Presented{}}
	unnamed := map[Stop][]uuid.UUID{}
	var person, stage uuid.UUID
	var status, name string
	var submission, batch *uuid.UUID
	var title *string
	var received bool
	var interview *time.Time
	if _, err := pgx.ForEachRow(rows, []any{&person, &stage, &status, &submission, &batch, &name, &title, &received, &interview}, func() error {
		stop, counted := vacancy.facts.stopOf(stage, status)
		if !counted {
			return nil
		}
		if stop == Searching || stop == Reviewing {
			unnamed[stop] = append(unnamed[stop], person)
			return nil
		}
		if submission == nil {
			return nil
		}
		shown := Presented{Name: name, Title: title, InterviewAt: interview}
		utc(shown.InterviewAt)
		if received {
			shown.Submission, shown.Batch = submission, batch
		}
		list := map[Stop]*[]Presented{WithYou: &out.WithYou, Advancing: &out.Advancing, Hired: &out.Hired}[stop]
		*list = append(*list, shown)
		return nil
	}); err != nil {
		return nil, fmt.Errorf("list people of a portal vacancy: %w", err)
	}
	if !v.sources.People || !vacancy.facts.View.People {
		return out, nil
	}
	today := dayOf(v.now()).Format(time.DateOnly)
	var chosen []uuid.UUID
	for stop, people := range unnamed {
		unnamed[stop] = someOf(people, today)
		chosen = append(chosen, unnamed[stop]...)
	}
	if len(chosen) == 0 {
		return out, nil
	}
	profiles, err := v.sources.Profiles(ctx, tx, vacancy.ID, chosen)
	if err != nil {
		return nil, fmt.Errorf("read people without their data: %w", err)
	}
	out.Searching, out.Reviewing = unnamedOf(unnamed[Searching], profiles), unnamedOf(unnamed[Reviewing], profiles)
	return out, nil
}

// times counts the days that the vacancy has taken, and in how many of them somebody was waiting for the client. A send
// answered the same day took none.
func (v *Vacancies) times(ctx context.Context, tx pgx.Tx, who Session, vacancy Vacancy) (*Times, error) {
	end := v.now()
	if vacancy.facts.EndedAt != nil {
		end = *vacancy.facts.EndedAt
	}
	// It stops waiting when it is answered or withdrawn, or when that person is discarded or hired without an answer.
	var hired []uuid.UUID
	for stage, stop := range vacancy.facts.Stops {
		if stop == Hired {
			hired = append(hired, stage)
		}
	}
	rows, err := tx.Query(ctx, `SELECT cs.created_at,LEAST($3::timestamptz,CASE WHEN cs.status='withdrawn' THEN COALESCE(cs.decided_at,cs.updated_at) ELSE cs.decided_at END,p.discarded_at,
  CASE WHEN p.stage_id=ANY($4) THEN (SELECT max(h.created_at) FROM participation_stage_history h WHERE h.participation_id=p.id AND h.stage_id=p.stage_id AND h.event_kind IN ('intake','move','recovery')) END)
 FROM client_submissions cs JOIN process_participations p ON p.id=cs.participation_id
 WHERE cs.vacancy_id=$1 AND cs.client_id=$2`, vacancy.ID, who.ClientID, end, hired)
	if err != nil {
		return nil, fmt.Errorf("read portal times: %w", err)
	}
	first, last := dayOf(vacancy.facts.PublishedAt), dayOf(end)
	waiting := map[time.Time]bool{}
	var from, to time.Time
	if _, err := pgx.ForEachRow(rows, []any{&from, &to}, func() error {
		for day := dayOf(from); day.Before(dayOf(to)); day = day.AddDate(0, 0, 1) {
			if !day.Before(first) && day.Before(last) {
				waiting[day] = true
			}
		}
		return nil
	}); err != nil {
		return nil, fmt.Errorf("read portal times: %w", err)
	}
	return &Times{Ours: days(first, last) - len(waiting), Yours: len(waiting)}, nil
}

// dayOf is the natural day in Mexico City, as a date without hours: a change of clock does not make one shorter.
func dayOf(at time.Time) time.Time {
	year, month, day := businessdays.StartOfDay(at).Date()
	return time.Date(year, month, day, 0, 0, 0, 0, time.UTC)
}

func days(from, to time.Time) int { return max(int(to.Sub(from)/(24*time.Hour)), 0) }

// blank turns an empty text into none.
func blank(text string) *string {
	if text = strings.TrimSpace(text); text == "" {
		return nil
	}
	return &text
}
