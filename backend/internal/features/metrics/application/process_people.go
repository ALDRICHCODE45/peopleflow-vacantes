package application

import (
	"context"
	"regexp"
	"slices"
	"time"

	"github.com/google/uuid"
)

// The people of one column of the process (process-report-v1 §3): the same stays the report counted, one by one. The rows
// of each filter are as many as its figure.

// The filters that are not an outcome (PR3).
const (
	peopleOverLimit = "over_limit"
	peopleHereNow   = "here_now"
	peopleStalled   = "stalled"
)

var (
	processWhats  = []string{stayMovedOn, stayMovedBack, stayLeft, stayHere, stayEnded, stayHired, peopleOverLimit, peopleHereNow, peopleStalled}
	validColumn   = regexp.MustCompile(`^c_[0-9a-f]{16}$`).MatchString
	processSortBy = []string{"arrived_at", "business_days", "candidate", "title"}
)

// ProcessPersonRow is one person in the column; it carries their name, so its reads are audited.
type ProcessPersonRow struct {
	ParticipationID uuid.UUID  `json:"participation_id"`
	Candidate       Candidate  `json:"candidate"`
	Vacancy         VacancyRef `json:"vacancy"`
	Requester       *Requester `json:"requester"`
	ArrivedAt       time.Time  `json:"arrived_at"`
	LeftAt          *time.Time `json:"left_at"`
	// BusinessDays is null when nobody knows until when: the last column, or a vacancy that closed.
	BusinessDays *int          `json:"business_days"`
	TooLong      bool          `json:"too_long"`
	Outcome      string        `json:"outcome"`
	To           *string       `json:"to"`
	Reason       *PersonReason `json:"reason"`
	Step         *string       `json:"step"`
	CameBack     bool          `json:"came_back"`
}

type PersonReason struct {
	Group string `json:"group"`
	Code  string `json:"code"`
}

// PeopleFacet counts each filter; they are the figures of the column.
type PeopleFacet struct {
	All       int `json:"all"`
	MovedOn   int `json:"moved_on"`
	MovedBack int `json:"moved_back"`
	Left      int `json:"left"`
	Here      int `json:"here"`
	Ended     int `json:"ended"`
	Hired     int `json:"hired"`
	OverLimit int `json:"over_limit"`
	HereNow   int `json:"here_now"`
	Stalled   int `json:"stalled"`
}

type ProcessPeopleFacets struct {
	What PeopleFacet `json:"what"`
}

// ColumnFilter is the column asked for, named in applied_filters.
type ColumnFilter struct {
	Key   string     `json:"key"`
	Name  string     `json:"name"`
	Kind  string     `json:"kind"`
	Limit LimitRange `json:"limit"`
}

var processPersonColumns = map[string]sortColumn[ProcessPersonRow]{
	"arrived_at":    {keyTime, func(r ProcessPersonRow) *string { return timeKey(r.ArrivedAt) }},
	"business_days": {keyInt, func(r ProcessPersonRow) *string { return intKey(r.BusinessDays) }},
	"candidate":     {keyText, func(r ProcessPersonRow) *string { return textKey(r.Candidate.FullName) }},
	"title":         {keyText, func(r ProcessPersonRow) *string { return textKey(r.Vacancy.Title) }},
}

// ListProcessPeople answers GET …/metrics/process-people. Each page is audited before it is served; a failed audit serves
// nothing.
func (s *Service) ListProcessPeople(ctx context.Context, company, actor uuid.UUID, raw string) (*List[ProcessPersonRow, ProcessPeopleFacets], error) {
	l, err := prepareList(company, raw, RouteProcessPeople, false)
	if err != nil {
		return nil, err
	}
	b, err := s.buildProcessPeople(ctx, l)
	if err != nil {
		return nil, err
	}
	out, err := finish(l, b)
	if err != nil {
		return nil, err
	}
	if err := s.store.RecordDetail(ctx, DetailAudit{Company: company, Actor: actor, Report: "process_people", Vacancy: l.q.VacancyID,
		VacancyOwned: b.owned, Filters: auditFilters(l)}); err != nil {
		return nil, err
	}
	return out, nil
}

func (s *Service) buildProcessPeople(ctx context.Context, l listing) (*built[ProcessPersonRow, ProcessPeopleFacets], error) {
	vacancies, asOf, err := s.processView(ctx, l.company, l.q, l.p)
	if err != nil {
		return nil, err
	}
	b := &built[ProcessPersonRow, ProcessPeopleFacets]{rows: []ProcessPersonRow{}, asOf: asOf}
	names := &Dataset{People: map[uuid.UUID]Person{}}
	for _, v := range vacancies {
		names.Vacancies = append(names.Vacancies, v.Vacancy)
	}
	if b.applied, b.owned, err = s.applied(ctx, l.company, l.q, names); err != nil {
		return nil, err
	}
	days := s.calendar.BetweenInstants
	columns := columnsOf(processesOf(vacancies), l.p, l.q.Template, days)
	i := slices.IndexFunc(columns, func(c *column) bool { return c.key == l.q.Column })
	if l.q.What != "" {
		b.applied["what"] = l.q.What
	}
	if i < 0 {
		// The column is of other filters, or it was removed since.
		b.applied["column"] = ColumnFilter{Key: l.q.Column}
	} else {
		c := columns[i]
		f := c.figure(days, asOf)
		b.applied["column"] = ColumnFilter{c.key, c.name, c.kind, f.Limit}
		b.facets.What = PeopleFacet{f.Arrived, f.MovedOn, f.MovedBack, f.Left, f.Here, f.Ended, f.Hired, f.OverLimit, f.HereNow, f.Stalled}
		from := c.stays
		if l.q.What == peopleHereNow || l.q.What == peopleStalled {
			from = c.here
		}
		for _, st := range from {
			row := st.row(c.kind, days, asOf)
			switch l.q.What {
			case "", peopleHereNow:
			case peopleStalled:
				if !row.TooLong {
					continue
				}
			case peopleOverLimit:
				if !row.TooLong || !st.finished() {
					continue
				}
			default:
				if st.outcome != l.q.What {
					continue
				}
			}
			b.rows = append(b.rows, row)
		}
	}
	sortRows(l, b, processPersonColumns, func(r ProcessPersonRow) uuid.UUID { return r.ParticipationID })
	return b, nil
}

func (s *stay) row(kind string, days func(from, to time.Time) int, asOf time.Time) ProcessPersonRow {
	out := ProcessPersonRow{ParticipationID: s.who.ID, Candidate: s.who.Candidate, Vacancy: s.vac.ref(), Requester: s.vac.Requester, ArrivedAt: s.from.UTC(), Outcome: s.outcome, CameBack: s.cameBack}
	until := asOf
	if s.to != nil {
		until = *s.to
		at := until.UTC()
		out.LeftAt = &at
	}
	if s.finished() || s.outcome == stayHere {
		n := days(s.from, until)
		out.BusinessDays, out.TooLong = &n, s.vac.Pipeline.stalled(s.stage, kind, n)
	}
	if s.next != uuid.Nil {
		if stage, _, ok := s.vac.Pipeline.find(s.next); ok {
			out.To = &stage.Name
		}
	}
	if s.outcome == stayLeft {
		out.Reason = &PersonReason{s.reason[0], s.reason[1]}
	}
	if n := len(s.steps); n > 0 && (s.to != nil || s.steps[n-1].to == nil) {
		out.Step = &s.steps[n-1].name
	}
	return out
}

var processPersonHeader = []string{"ID participación", "ID candidato", "Candidato", "ID vacante", "Vacante", "Solicitante", "Llegó", "Se fue", "Días hábiles", "Pasó del límite",
	"Qué pasó", "A dónde", "Motivo", "Paso", "Había regresado", processKindHeader}

func processPersonRecord(r ProcessPersonRow) []string {
	reason := ""
	if r.Reason != nil {
		reason = word(departureWords, r.Reason.Group+"/"+r.Reason.Code)
	}
	return []string{r.ParticipationID.String(), r.Candidate.ID.String(), r.Candidate.FullName, r.Vacancy.DraftID.String(), r.Vacancy.Title, cellRequester(r.Requester),
		cellInstant(r.ArrivedAt), cellInstantPtr(r.LeftAt), cellInt(r.BusinessDays), yesNo(r.TooLong), word(stayWords, r.Outcome), cellString(r.To), reason, cellString(r.Step),
		yesNo(r.CameBack), word(processKindWords, r.Vacancy.Kind)}
}
