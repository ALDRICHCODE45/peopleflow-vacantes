package application

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Board opens a vacancy with the board's own authorization. Mutate holds the lock of its process until the end, and a
// finished process refuses it; Settle is the same for what a finished process still accepts.
type Board interface {
	Mutate(ctx context.Context, company, actor, vacancy uuid.UUID, fn func(context.Context, pgx.Tx) error) error
	Settle(ctx context.Context, company, actor, vacancy uuid.UUID, fn func(context.Context, pgx.Tx) error) error
	Read(ctx context.Context, company, actor, vacancy uuid.UUID, fn func(context.Context, pgx.Tx) error) error
}

type Vacancy struct {
	ID    uuid.UUID `json:"id"`
	Title string    `json:"title"`
}

type Client struct {
	ID   uuid.UUID `json:"id"`
	Kind string    `json:"kind"`
	Name string    `json:"name"`
}

type Candidate struct {
	ParticipationID uuid.UUID `json:"participation_id"`
	FullName        string    `json:"full_name"`
	// Active is false once they are out of the process: the interview stays until somebody cancels it (E13).
	Active bool `json:"active"`
}

type Guest struct {
	ID        uuid.UUID  `json:"id"`
	Kind      string     `json:"kind"`
	ContactID *uuid.UUID `json:"contact_id"`
	UserID    *uuid.UUID `json:"user_id"`
	// Me is whoever reads: the page says «contigo» and not their own name.
	Me            bool       `json:"me"`
	Name          string     `json:"name"`
	Email         *string    `json:"email"`
	Response      string     `json:"response"`
	RespondedAt   *time.Time `json:"responded_at"`
	Note          *string    `json:"note"`
	CanDays       []string   `json:"can_days"`
	CanPart       *string    `json:"can_part"`
	LeavesProcess bool       `json:"leaves_process"`
	Told          bool       `json:"told"`
}

type Can struct {
	Change  bool `json:"change"`
	Cancel  bool `json:"cancel"`
	Outcome bool `json:"outcome"`
}

type Interview struct {
	ID          uuid.UUID `json:"id"`
	Vacancy     Vacancy   `json:"vacancy"`
	Client      *Client   `json:"client"`
	Candidate   Candidate `json:"candidate"`
	StartsAt    time.Time `json:"starts_at"`
	Minutes     int       `json:"duration_minutes"`
	Mode        string    `json:"mode"`
	Place       *string   `json:"place"`
	Message     *string   `json:"message"`
	Status      string    `json:"status"`
	Outcome     *string   `json:"outcome"`
	Sequence    int       `json:"sequence"`
	Version     int64     `json:"version"`
	ScheduledBy string    `json:"scheduled_by_name"`
	// Mine is false for whoever is only invited.
	Mine   bool    `json:"mine"`
	Guests []Guest `json:"guests"`
	Can    Can     `json:"can"`
}

func (i Interview) EndsAt() time.Time { return i.StartsAt.Add(time.Duration(i.Minutes) * time.Minute) }

// Allow says what may still be done, for somebody who can open the vacancy or not.
func (i Interview) Allow(opens bool, now time.Time) Can {
	open := opens && i.Status == StatusScheduled
	return Can{
		Change:  open && i.Outcome == nil && i.Candidate.Active && now.Before(i.StartsAt),
		Cancel:  open && i.Outcome == nil && now.Before(i.EndsAt()),
		Outcome: open && !now.Before(i.StartsAt),
	}
}

// WaitingStage is the column that asks for the interview (I8).
type WaitingStage struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// Waiting is a candidate who still needs a time.
type Waiting struct {
	// With and Stage only for the reason `column`: with whom it is, and the column that asks for it.
	Vacancy    Vacancy       `json:"vacancy"`
	Client     *Client       `json:"client"`
	Candidate  Candidate     `json:"candidate"`
	Reason     string        `json:"reason"`
	With       *string       `json:"with"`
	Stage      *WaitingStage `json:"stage"`
	ClientDays []string      `json:"client_days"`
	ClientNote *string       `json:"client_note"`
	Since      time.Time     `json:"since"`
}

// Person is an active candidate who can be invited: in a vacancy that whoever asks may open.
type Person struct {
	Vacancy   Vacancy   `json:"vacancy"`
	Client    *Client   `json:"client"`
	Candidate Candidate `json:"candidate"`
}

type Page struct {
	Items      []Interview `json:"items"`
	ToSchedule []Waiting   `json:"to_schedule"`
	Now        time.Time   `json:"now"`
	// Me is whoever asks: the form can invite them too.
	Me uuid.UUID `json:"me"`
}

type Desk interface {
	Schedule(ctx context.Context, company, actor, vacancy uuid.UUID, in New, now time.Time) (Interview, error)
	Change(ctx context.Context, company, actor, vacancy, id uuid.UUID, in Change, now time.Time) (Interview, error)
	Cancel(ctx context.Context, company, actor, vacancy, id uuid.UUID, in Cancel, now time.Time) (Interview, error)
	Record(ctx context.Context, company, actor, vacancy, id uuid.UUID, in Outcome, now time.Time) (Interview, error)
	TakeBack(ctx context.Context, company, actor, vacancy, id uuid.UUID, now time.Time) error
	Nudge(ctx context.Context, company, actor, vacancy, id, guestID uuid.UUID, now time.Time) error
	Of(ctx context.Context, company, actor, vacancy, participation uuid.UUID, now time.Time) ([]Interview, error)
	Calendar(ctx context.Context, company, actor uuid.UUID, from, to, now time.Time) (Page, error)
	People(ctx context.Context, company, actor uuid.UUID, search string) ([]Person, error)
}
