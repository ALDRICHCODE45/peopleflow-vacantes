package sender

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strconv"
	"strings"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/db"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/domain"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/email"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/inbox"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/preferences"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// prepare is the D11 re-check followed by the §Content view, read-only and
// outside any transaction (each read is its own autocommit statement). It
// returns either a skip reason or the view; an error is a read failure
// (transient). The address is read from users.email here and only travels in
// the view to the Mailer (D19).
func (s *Sender) prepare(ctx context.Context, c claimed) (email.View, string, error) {
	q := db.New(s.pool)
	company := pgtype.UUID{}
	if c.company != uuid.Nil {
		company = pgtype.UUID{Bytes: c.company, Valid: true}
	}
	rec, err := q.GetNotificationEmailRecipient(ctx, db.GetNotificationEmailRecipientParams{UserID: c.user, CompanyID: company})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return email.View{}, SkipRecipientGone, nil
	case err != nil:
		return email.View{}, "", stepErr(stepRecheck, err)
	case !rec.Live || !rec.InCompany:
		return email.View{}, SkipRecipientGone, nil
	case strings.TrimSpace(rec.Email) == "":
		return email.View{}, SkipNoAddress, nil
	case rec.Suppressed:
		return email.View{}, SkipSuppressed, nil
	}
	key := domain.PreferenceKey{User: c.user, Company: c.company, Type: c.typ}
	prefs, err := preferences.ReadOverrides(ctx, q, domain.ChannelEmail, []domain.PreferenceKey{key})
	if err != nil {
		return email.View{}, "", stepErr(stepRecheck, err)
	}
	if !prefs.Effective(key) {
		return email.View{}, SkipPreferenceOff, nil
	}
	rows, err := q.ListNotificationEmailDeliveryRows(ctx, c.id)
	if err != nil {
		return email.View{}, "", stepErr(stepRecheck, err)
	}
	// No linked row left (purged or removed) counts as resolved: there is
	// nothing to tell.
	resolved, read := true, true
	for _, r := range rows {
		resolved = resolved && r.IsResolved
		read = read && r.IsRead
	}
	if resolved {
		return email.View{}, SkipResolved, nil
	}
	if read && !domain.Locked(c.typ) {
		return email.View{}, SkipRead, nil
	}

	// What somebody has to do is only what is left: who was already answered for is not counted nor linked.
	if c.typ == domain.TypeApprovalAsked || c.typ == domain.TypeApprovalQuestion || c.typ == domain.TypeApprovalLate {
		rows = slices.DeleteFunc(rows, func(r db.ListNotificationEmailDeliveryRowsRow) bool { return r.IsResolved })
	}
	latest := rows[len(rows)-1]
	payload := map[string]any{}
	if len(latest.Payload) > 0 {
		if err := json.Unmarshal(latest.Payload, &payload); err != nil {
			return email.View{}, "", stepErr(stepView, err)
		}
	}
	text := func(k string) string { v, _ := payload[k].(string); return v }
	v := email.View{
		DeliveryID: c.id,
		Type:       c.typ,
		To:         strings.TrimSpace(rec.Email),
		User:       c.user,
		Company:    c.company,
		Count:      len(rows),
		Day:        rows[0].CreatedAt.Time,
		Function:   text("function"),
		Reason:     text("reason"),
		Status:     text("status"),
	}
	switch c.typ {
	case domain.TypeCandidateMoved:
		v.Change = text("change")
	case domain.TypeTeamAnswered:
		if v.Approved, v.Rejected, err = decisions(rows); err != nil {
			return email.View{}, "", stepErr(stepView, err)
		}
	case domain.TypeApprovalAsked, domain.TypeApprovalQuestion, domain.TypeApprovalLate:
		// People and not notices: somebody may be asked about, and replied, in the same ten minutes.
		v.Change = text("change")
		seen := map[pgtype.UUID]bool{}
		for _, row := range rows {
			seen[row.ParticipationID] = true
		}
		v.Count = len(seen)
	}
	if latest.CommitmentDate.Valid {
		v.CommitmentDate = latest.CommitmentDate.Time
	}
	var participation *uuid.UUID
	if latest.ParticipationID.Valid {
		p := uuid.UUID(latest.ParticipationID.Bytes)
		participation = &p
	}

	var link *inbox.Link
	if c.company != uuid.Nil {
		job, err := q.GetNotificationEmailMemberJob(ctx, db.GetNotificationEmailMemberJobParams{UserID: c.user, JobID: c.job, CompanyID: c.company})
		if errors.Is(err, pgx.ErrNoRows) {
			return email.View{}, SkipRecipientGone, nil // company removed since the re-check
		}
		if err != nil {
			return email.View{}, "", stepErr(stepView, err)
		}
		name := job.CompanyName
		v.CompanyName = &name
		if job.HasTitle {
			title := job.Title
			v.JobTitle = &title
		}
		link = inbox.LinkFor(c.typ, c.job, v.Count, participation, payload, job.CanOpen)
		if contact, ok := inbox.ContactOf(c.typ, payload); ok {
			rows, err := q.ListNotificationContactNames(ctx, db.ListNotificationContactNamesParams{CompanyID: c.company, ContactIds: []uuid.UUID{contact}})
			if err != nil {
				return email.View{}, "", stepErr(stepView, err)
			}
			if len(rows) == 1 {
				v.Contact = inbox.FirstName(rows[0].FullName)
			}
			v.Approved, v.Rejected = number(payload, "approved"), number(payload, "rejected")
		}
	} else {
		// Candidates: the public title and hiring company they see in
		// /v2/me/applications, and a link only while they still participate
		// (as the candidate inbox).
		jobs, err := q.ListCandidateNotificationJobs(ctx, db.ListCandidateNotificationJobsParams{UserID: c.user, JobIds: []uuid.UUID{c.job}})
		if err != nil {
			return email.View{}, "", stepErr(stepView, err)
		}
		if len(jobs) == 1 {
			name := jobs[0].CompanyName
			v.CompanyName = &name
			if jobs[0].HasTitle {
				title := jobs[0].Title
				v.JobTitle = &title
			}
			link = inbox.LinkFor(c.typ, c.job, v.Count, participation, payload, true)
		}
	}
	v.Link, err = emailLink(link)
	if err != nil {
		return email.View{}, "", stepErr(stepView, err)
	}
	return v, "", nil
}

// emailLink converts the inbox descriptor (string ids) to the renderer's.
func emailLink(l *inbox.Link) (*email.Link, error) {
	if l == nil {
		return nil, nil
	}
	out := &email.Link{Kind: email.LinkKind(l.Kind), ItemID: l.ItemID}
	for _, f := range []struct {
		raw string
		dst *uuid.UUID
	}{{l.JobID, &out.JobID}, {l.ParticipationID, &out.ParticipationID}, {l.InvitationID, &out.InvitationID}} {
		if f.raw == "" {
			continue
		}
		id, err := uuid.Parse(f.raw)
		if err != nil {
			return nil, err
		}
		*f.dst = id
	}
	return out, nil
}

// decisions counts what whoever is in charge said in the answers that one email tells.
func decisions(rows []db.ListNotificationEmailDeliveryRowsRow) (approved, rejected int, err error) {
	for _, row := range rows {
		var payload struct {
			Decision string `json:"decision"`
		}
		if err := json.Unmarshal(row.Payload, &payload); err != nil {
			return 0, 0, err
		}
		if payload.Decision == "approved" {
			approved++
		} else {
			rejected++
		}
	}
	return approved, rejected, nil
}

// number reads a count, which payloads carry as text like every other value.
func number(payload map[string]any, key string) int {
	text, _ := payload[key].(string)
	n, _ := strconv.Atoi(text)
	return n
}
