package application

import (
	"cmp"
	"context"
	"crypto/sha1"
	"encoding/hex"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
)

// The report of the company's own process (process-report-v1): what happened in each of its columns, with its names.

const (
	// lastBucket is the day from which the histogram does not tell one from another.
	lastBucket = 15
	// enoughToSay is how many finished stays a column needs to be called the slow one.
	enoughToSay = 5
)

// ProcessData are the vacancies of the company with the people who were in them in a period, or are there today.
type ProcessData struct {
	Vacancies []*ProcessVacancy
	People    map[uuid.UUID]Person
}

type ProcessVacancy struct {
	*Vacancy
	CreatedAt    time.Time
	Open         bool
	TemplateID   *uuid.UUID
	TemplateName string
	Pipeline     Pipeline
	// Pieces are what each column has on, by its id.
	Pieces   map[uuid.UUID]ColumnPieces
	Journeys []ProcessJourney
}

// ProcessJourney is somebody in a vacancy, with every row of their history, oldest first.
type ProcessJourney struct {
	ID        uuid.UUID
	Candidate Candidate
	CreatedAt time.Time
	StageID   uuid.UUID
	// DiscardedAt and its reason are those of the participation: an old one may have no discard row in its history.
	DiscardedAt *time.Time
	ReasonGroup *string
	ReasonCode  *string
	Moves       []ProcessMove
	Facts       []ProcessFact
}

// ProcessMove is one row: intake, move, recovery, discard or substate (with the name of the step, nil when it was taken off).
type ProcessMove struct {
	Kind        string    `json:"kind"`
	StageID     uuid.UUID `json:"stage_id"`
	At          time.Time `json:"at"`
	Step        *string   `json:"step"`
	ReasonGroup *string   `json:"reason_group"`
	ReasonCode  *string   `json:"reason_code"`
}

// TemplateFilter chooses one process: a template, or the vacancies without one.
type TemplateFilter struct {
	ID   uuid.UUID
	None bool
}

func (f *TemplateFilter) selects(id *uuid.UUID) bool {
	return f == nil || (f.None && id == nil) || (!f.None && id != nil && *id == f.ID)
}

// The ways a stay can be (PR3).
const (
	stayMovedOn   = "moved_on"
	stayMovedBack = "moved_back"
	stayLeft      = "left"
	stayHere      = "here"
	stayEnded     = "ended"
	stayHired     = "hired"
)

// stay is the time of somebody in a column (PR1).
type stay struct {
	vac      *ProcessVacancy
	who      *ProcessJourney
	stage    uuid.UUID
	from     time.Time
	to       *time.Time
	outcome  string
	next     uuid.UUID
	cameBack bool
	reason   [2]string
	steps    []stepStay
	facts    []ProcessFact
}

type stepStay struct {
	name string
	from time.Time
	to   *time.Time
}

func (s *stay) finished() bool {
	return s.outcome == stayMovedOn || s.outcome == stayMovedBack || s.outcome == stayLeft
}

// place is where a column is in the order of its vacancy; a removed one keeps the place it had (PR4).
func (p Pipeline) place(id uuid.UUID) int {
	for i, s := range p.Stages {
		if s.ID == id {
			return 2 * i
		}
	}
	for _, s := range p.Retired {
		if s.ID == id {
			return 2*s.Position - 1
		}
	}
	return -1
}

func (p Pipeline) find(id uuid.UUID) (stage PipelineStage, retired, ok bool) {
	for _, s := range p.Stages {
		if s.ID == id {
			return s, false, true
		}
	}
	for _, s := range p.Retired {
		if s.ID == id {
			return s, true, true
		}
	}
	return PipelineStage{}, false, false
}

// stays are all those of one person, oldest first.
func (v *ProcessVacancy) stays(who *ProcessJourney) []*stay {
	out := []*stay{}
	var now *stay
	enter := func(stage uuid.UUID, at time.Time) {
		now = &stay{vac: v, who: who, stage: stage, from: at}
		out = append(out, now)
	}
	leave := func(outcome string, at time.Time) {
		now.outcome, now.to = outcome, &at
		now.closeStep(at)
	}
	for _, m := range who.Moves {
		switch m.Kind {
		case "intake", "move", "recovery":
			back := false
			if now != nil && now.to == nil {
				if now.stage == m.StageID {
					continue
				}
				back = v.Pipeline.place(m.StageID) < v.Pipeline.place(now.stage)
				outcome := stayMovedOn
				if back {
					outcome = stayMovedBack
				}
				now.next = m.StageID
				leave(outcome, m.At)
			}
			enter(m.StageID, m.At)
			now.cameBack = back
		case "discard":
			if now != nil && now.to == nil {
				now.reason = [2]string{text(m.ReasonGroup), text(m.ReasonCode)}
				leave(stayLeft, m.At)
			}
		case "substate":
			if now != nil && now.to == nil {
				now.closeStep(m.At)
				if m.Step != nil {
					now.steps = append(now.steps, stepStay{name: *m.Step, from: m.At})
				}
			}
		}
	}
	if len(out) == 0 && who.DiscardedAt == nil && who.StageID != uuid.Nil {
		enter(who.StageID, who.CreatedAt)
	}
	if now != nil && now.to == nil && who.DiscardedAt != nil {
		now.reason = [2]string{text(who.ReasonGroup), text(who.ReasonCode)}
		leave(stayLeft, *who.DiscardedAt)
	}
	if now != nil && now.to == nil {
		stage, _, _ := v.Pipeline.find(now.stage)
		switch {
		case stage.Kind == "placement":
			now.outcome = stayHired
		case v.Open:
			now.outcome = stayHere
		default:
			now.outcome = stayEnded
		}
	}
	attach(out, who.Facts)
	return out
}

func (s *stay) closeStep(at time.Time) {
	if n := len(s.steps); n > 0 && s.steps[n-1].to == nil {
		s.steps[n-1].to = &at
	}
}

func text(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// ProcessReport answers GET …/metrics/process (§2).
type ProcessReport struct {
	header
	Processes []ProcessFigure `json:"processes"`
	Choices   ProcessChoices  `json:"choices"`
	Total     ProcessTotal    `json:"total"`
	Columns   []ProcessColumn `json:"columns"`
}

// ProcessChoices are what can be chosen with the other filters as they are: every process, and the vacancies of the one chosen.
// Neither is narrowed by the vacancy chosen now, so there is always a way to change it.
type ProcessChoices struct {
	Processes []ProcessOption `json:"processes"`
	Vacancies []VacancyOption `json:"vacancies"`
}

type ProcessOption struct {
	TemplateID *uuid.UUID `json:"template_id"`
	Name       string     `json:"name"`
}

// VacancyOption is a vacancy of the process, for its filter.
type VacancyOption struct {
	ID        uuid.UUID  `json:"id"`
	Title     string     `json:"title"`
	Requester *Requester `json:"requester"`
	Open      bool       `json:"open"`
}

type ProcessTotal struct {
	Vacancies    int         `json:"vacancies"`
	People       int         `json:"people"`
	Hired        int         `json:"hired"`
	MedianToHire *float64    `json:"median_business_days_to_hire"`
	Slowest      *SlowColumn `json:"slowest"`
}

type ProcessFigure struct {
	TemplateID *uuid.UUID `json:"template_id"`
	Name       string     `json:"name"`
	ProcessTotal
}

type SlowColumn struct {
	Key    string  `json:"key"`
	Name   string  `json:"name"`
	Median float64 `json:"median_business_days"`
	Limit  int     `json:"limit"`
}

type ProcessColumn struct {
	Key       string            `json:"key"`
	Name      string            `json:"name"`
	Kind      string            `json:"kind"`
	Retired   bool              `json:"retired"`
	Vacancies int               `json:"vacancies"`
	Limit     LimitRange        `json:"limit"`
	Arrived   int               `json:"arrived"`
	MovedOn   int               `json:"moved_on"`
	MovedBack int               `json:"moved_back"`
	Left      int               `json:"left"`
	Here      int               `json:"here"`
	Ended     int               `json:"ended"`
	Hired     int               `json:"hired"`
	CameBack  int               `json:"came_back"`
	HereNow   int               `json:"here_now"`
	Stalled   int               `json:"stalled"`
	Median    *float64          `json:"median_business_days"`
	OverLimit int               `json:"over_limit"`
	Days      []DayBucket       `json:"days"`
	Reasons   []ReasonFigure    `json:"reasons"`
	Steps     []StepFigure      `json:"steps"`
	Pieces    ProcessPieces     `json:"pieces"`
	Processes []ColumnByProcess `json:"processes"`
}

// LimitRange are the limits of the column in the vacancies counted: the same one when nobody changed it.
type LimitRange struct {
	Min int `json:"min"`
	Max int `json:"max"`
}

type DayBucket struct {
	Days   int  `json:"days"`
	People int  `json:"people"`
	Open   bool `json:"open,omitempty"`
}

type ReasonFigure struct {
	Group  string `json:"group"`
	Code   string `json:"code"`
	People int    `json:"people"`
}

type StepFigure struct {
	Name   string   `json:"name"`
	People int      `json:"people"`
	Median *float64 `json:"median_business_days"`
}

type ColumnByProcess struct {
	TemplateID *uuid.UUID `json:"template_id"`
	Name       string     `json:"name"`
	Arrived    int        `json:"arrived"`
	Median     *float64   `json:"median_business_days"`
}

// column is a column of the report while it is counted.
type column struct {
	key, name, kind string
	retired         bool
	vacancies       map[*ProcessVacancy]bool
	limits          []int
	configured      []ColumnPieces
	stays           []*stay // one of each person: the last that began in the period
	every           []*stay // all those that began in it
	here            []*stay // who is there today, whenever they arrived
}

// process is the vacancies of one template, or those without one (PR8).
type process struct {
	id        *uuid.UUID
	name      string
	vacancies []*ProcessVacancy // newest first
	columns   []*column
	of        map[uuid.UUID]*column // by the id of the column in its vacancy
	entered   []*stay               // the first stay of who arrived in the period
	toHire    []int
}

func sameName(name string) string { return strings.ToLower(strings.TrimSpace(name)) }

func columnKey(parts ...string) string {
	sum := sha1.Sum([]byte(strings.Join(parts, "|")))
	return "c_" + hex.EncodeToString(sum[:8])
}

// gather puts the columns of every vacancy of the process together (PR9, PR11): the newest one gives the names and the
// order, and what only an older one has goes after the column it had before.
func (p *process) gather() {
	p.of = map[uuid.UUID]*column{}
	byKey, byName := map[string]*column{}, map[string]*column{}
	id := "none"
	if p.id != nil {
		id = p.id.String()
	}
	for _, v := range p.vacancies {
		at := -1
		for _, s := range v.Pipeline.Stages {
			c := byKey[s.Key]
			if s.Key == "" || c == nil {
				if named := byName[sameName(s.Name)]; named != nil && (s.Key == "" || c == nil) && named.kind == s.Kind {
					c = named
				}
			}
			if c == nil {
				what := "name:" + sameName(s.Name)
				if s.Key != "" {
					what = "key:" + s.Key
				}
				c = &column{key: columnKey("process", id, what), name: strings.TrimSpace(s.Name), kind: s.Kind, vacancies: map[*ProcessVacancy]bool{}}
				p.columns = slices.Insert(p.columns, at+1, c)
				if byName[sameName(s.Name)] == nil {
					byName[sameName(s.Name)] = c
				}
			}
			if s.Key != "" && byKey[s.Key] == nil {
				byKey[s.Key] = c
			}
			at = slices.Index(p.columns, c)
			p.of[s.ID] = c
			c.configured = append(c.configured, v.Pieces[s.ID])
			c.vacancies[v] = true
			c.limits = append(c.limits, v.Pipeline.Limits.Of(s.ID.String()))
		}
		for _, s := range v.Pipeline.Retired {
			key := columnKey("process", id, "retired", sameName(s.Name))
			c := byKey[key]
			if c == nil {
				c = &column{key: key, name: strings.TrimSpace(s.Name), kind: s.Kind, retired: true, vacancies: map[*ProcessVacancy]bool{}}
				byKey[key] = c
				p.columns = slices.Insert(p.columns, p.before(v, s.Position), c)
			}
			p.of[s.ID] = c
			c.vacancies[v] = true
			c.limits = append(c.limits, v.Pipeline.Limits.Of(s.ID.String()))
		}
	}
}

// before is where a removed column goes: in front of the one that has its place today. The last column is always the last one.
func (p *process) before(v *ProcessVacancy, position int) int {
	stages := v.Pipeline.Stages
	if len(stages) == 0 {
		return len(p.columns)
	}
	return max(0, slices.Index(p.columns, p.of[stages[min(position, len(stages)-1)].ID]))
}

// count puts each stay in its column (PR2, PR7).
func (p *process) count(period Period, days func(from, to time.Time) int) {
	for _, v := range p.vacancies {
		for i := range v.Journeys {
			all := v.stays(&v.Journeys[i])
			last := map[uuid.UUID]*stay{}
			for _, s := range all {
				if !s.from.Before(period.Start) && s.from.Before(period.End) {
					last[s.stage] = s
				}
			}
			for _, s := range all {
				c := p.of[s.stage]
				if c == nil {
					continue
				}
				if !s.from.Before(period.Start) && s.from.Before(period.End) {
					c.every = append(c.every, s)
				}
				if last[s.stage] == s {
					c.stays = append(c.stays, s)
					if s.outcome == stayHired {
						p.toHire = append(p.toHire, days(all[0].from, s.from))
					}
				}
				if s.to == nil && v.Open {
					c.here = append(c.here, s)
				}
			}
			if len(all) > 0 && !all[0].from.Before(period.Start) && all[0].from.Before(period.End) {
				p.entered = append(p.entered, all[0])
			}
		}
	}
	p.columns = slices.DeleteFunc(p.columns, func(c *column) bool { return c.retired && len(c.stays) == 0 && len(c.here) == 0 })
}

func (p *process) total() ProcessTotal {
	out := ProcessTotal{Vacancies: len(p.vacancies), People: len(p.entered), Hired: len(p.toHire), MedianToHire: Median(p.toHire)}
	return out
}

// figure is the column with everything counted.
func (c *column) figure(days func(from, to time.Time) int, asOf time.Time) ProcessColumn {
	out := ProcessColumn{Key: c.key, Name: c.name, Kind: c.kind, Retired: c.retired, Vacancies: len(c.vacancies), Arrived: len(c.stays),
		Days: []DayBucket{}, Reasons: []ReasonFigure{}, Steps: []StepFigure{}, Processes: []ColumnByProcess{}}
	if len(c.limits) > 0 && c.kind != "placement" {
		out.Limit = LimitRange{slices.Min(c.limits), slices.Max(c.limits)}
	}
	counts := map[string]*int{stayMovedOn: &out.MovedOn, stayMovedBack: &out.MovedBack, stayLeft: &out.Left, stayHere: &out.Here, stayEnded: &out.Ended, stayHired: &out.Hired}
	finished, reasons, buckets := []int{}, map[[2]string]int{}, [lastBucket + 1]int{}
	for _, s := range c.stays {
		*counts[s.outcome]++
		if s.cameBack {
			out.CameBack++
		}
		if s.outcome == stayLeft {
			reasons[s.reason]++
		}
		if s.finished() {
			n := days(s.from, *s.to)
			finished = append(finished, n)
			buckets[min(n, lastBucket)]++
			if s.vac.Pipeline.stalled(s.stage, c.kind, n) {
				out.OverLimit++
			}
		}
	}
	out.Median = Median(finished)
	for n := len(buckets) - 1; n >= 0; n-- {
		if buckets[n] == 0 && len(out.Days) == 0 {
			continue
		}
		out.Days = append(out.Days, DayBucket{Days: n, People: buckets[n], Open: n == lastBucket})
	}
	slices.Reverse(out.Days)
	for reason, people := range reasons {
		out.Reasons = append(out.Reasons, ReasonFigure{reason[0], reason[1], people})
	}
	slices.SortFunc(out.Reasons, func(a, b ReasonFigure) int {
		return cmp.Or(cmp.Compare(b.People, a.People), cmp.Compare(a.Group, b.Group), cmp.Compare(a.Code, b.Code))
	})
	for _, s := range c.here {
		out.HereNow++
		if s.vac.Pipeline.stalled(s.stage, c.kind, days(s.from, asOf)) {
			out.Stalled++
		}
	}
	out.Steps, out.Pieces = steps(c.stays, days), c.pieces(days, asOf)
	return out
}

// steps are those of a column, in the order people go through them (PR12).
func steps(stays []*stay, days func(from, to time.Time) int) []StepFigure {
	type step struct {
		name    string
		people  map[*stay]bool
		days    []int
		turn, n int
	}
	found := map[string]*step{}
	for _, s := range stays {
		for turn, one := range s.steps {
			key := sameName(one.name)
			at := found[key]
			if at == nil {
				at = &step{name: strings.TrimSpace(one.name), people: map[*stay]bool{}}
				found[key] = at
			}
			at.people[s] = true
			at.turn, at.n = at.turn+turn, at.n+1
			if one.to != nil {
				at.days = append(at.days, days(one.from, *one.to))
			}
		}
	}
	all := []*step{}
	for _, s := range found {
		all = append(all, s)
	}
	slices.SortFunc(all, func(a, b *step) int {
		return cmp.Or(cmp.Compare(a.turn*b.n, b.turn*a.n), cmp.Compare(len(b.people), len(a.people)), cmp.Compare(a.name, b.name))
	})
	out := make([]StepFigure, 0, len(all))
	for _, s := range all {
		out = append(out, StepFigure{s.name, len(s.people), Median(s.days)})
	}
	return out
}

// slowest is the column that passes its limit by more days, when enough people finished in it.
func slowest(columns []ProcessColumn) *SlowColumn {
	var out *SlowColumn
	over := 0.0
	for _, c := range columns {
		if c.Median == nil || c.Kind == "placement" || c.MovedOn+c.MovedBack+c.Left < enoughToSay {
			continue
		}
		if by := *c.Median - float64(c.Limit.Max); by > over {
			over, out = by, &SlowColumn{c.Key, c.Name, *c.Median, c.Limit.Max}
		}
	}
	return out
}

// buildProcess counts the vacancies already chosen by the other filters.
func buildProcess(vacancies []*ProcessVacancy, period Period, template *TemplateFilter, asOf time.Time, calendar Calendar) *ProcessReport {
	days := calendar.BetweenInstants
	out := &ProcessReport{header: newHeader(period, asOf), Processes: []ProcessFigure{}, Columns: []ProcessColumn{}}
	all := counted(processesOf(vacancies), period, days)
	chosen := []*process{}
	for _, p := range all {
		figures := make([]ProcessColumn, len(p.columns))
		for i, c := range p.columns {
			figures[i] = c.figure(days, asOf)
		}
		total := p.total()
		total.Slowest = slowest(figures)
		out.Processes = append(out.Processes, ProcessFigure{p.id, p.name, total})
		if !template.selects(p.id) {
			continue
		}
		chosen = append(chosen, p)
		if template != nil {
			out.Columns, out.Total = figures, total
		}
	}
	slices.SortStableFunc(out.Processes, func(a, b ProcessFigure) int {
		return cmp.Or(cmp.Compare(b.People, a.People), cmp.Compare(a.Name, b.Name))
	})
	if template == nil {
		out.Total = totalOf(chosen)
		for _, j := range together(chosen, days, asOf) {
			f := j.figure(days, asOf)
			f.Processes = append(f.Processes, j.by...)
			out.Columns = append(out.Columns, f)
		}
		slices.SortFunc(out.Columns, func(a, b ProcessColumn) int {
			return cmp.Or(cmp.Compare(b.Arrived, a.Arrived), cmp.Compare(b.HereNow, a.HereNow), cmp.Compare(a.Name, b.Name))
		})
	}
	return out
}

// processesOf groups the vacancies by template, and puts the newest first in each.
func processesOf(vacancies []*ProcessVacancy) []*process {
	sorted := slices.Clone(vacancies)
	slices.SortStableFunc(sorted, func(a, b *ProcessVacancy) int {
		return cmp.Or(b.CreatedAt.Compare(a.CreatedAt), cmp.Compare(a.ID.String(), b.ID.String()))
	})
	found, out := map[uuid.UUID]*process{}, []*process{}
	for _, v := range sorted {
		id, name := uuid.Nil, ""
		if v.TemplateID != nil {
			id, name = *v.TemplateID, v.TemplateName
		}
		p := found[id]
		if p == nil {
			p = &process{id: v.TemplateID, name: name}
			found[id] = p
			out = append(out, p)
		}
		p.vacancies = append(p.vacancies, v)
	}
	return out
}

// counted is every process with its columns put together and its stays in them.
func counted(all []*process, period Period, days func(from, to time.Time) int) []*process {
	for _, p := range all {
		p.gather()
		p.count(period, days)
	}
	return all
}

// columnsOf are the columns that the report shows with the template filter, as it shows them.
func columnsOf(all []*process, period Period, template *TemplateFilter, days func(from, to time.Time) int) []*column {
	out := []*column{}
	all = counted(all, period, days)
	if template == nil {
		for _, j := range together(all, days, time.Time{}) {
			out = append(out, &j.column)
		}
		return out
	}
	for _, p := range all {
		if template.selects(p.id) {
			out = append(out, p.columns...)
		}
	}
	return out
}

func totalOf(all []*process) ProcessTotal {
	out, toHire := ProcessTotal{}, []int{}
	for _, p := range all {
		out.Vacancies, out.People, out.Hired = out.Vacancies+len(p.vacancies), out.People+len(p.entered), out.Hired+len(p.toHire)
		toHire = append(toHire, p.toHire...)
	}
	out.MedianToHire = Median(toHire)
	return out
}

// joined is a column of several processes with one name (PR10).
type joined struct {
	column
	newest time.Time
	by     []ColumnByProcess
}

// together adds up the columns of every process by their name.
func together(all []*process, days func(from, to time.Time) int, asOf time.Time) []*joined {
	found, out := map[string]*joined{}, []*joined{}
	for _, p := range all {
		for _, c := range p.columns {
			name := sameName(c.name)
			j := found[name]
			if j == nil {
				j = &joined{column: column{key: columnKey("all", name), name: c.name, kind: c.kind, retired: true, vacancies: map[*ProcessVacancy]bool{}}}
				found[name] = j
				out = append(out, j)
			}
			for v := range c.vacancies {
				j.vacancies[v] = true
				if v.CreatedAt.After(j.newest) {
					j.newest, j.name = v.CreatedAt, c.name
				}
			}
			if c.kind == "placement" {
				j.kind = "placement"
			}
			j.retired = j.retired && c.retired
			j.limits, j.stays, j.here = append(j.limits, c.limits...), append(j.stays, c.stays...), append(j.here, c.here...)
			j.configured, j.every = append(j.configured, c.configured...), append(j.every, c.every...)
			if len(c.stays) > 0 {
				j.by = append(j.by, ColumnByProcess{p.id, p.name, len(c.stays), c.figure(days, asOf).Median})
			}
		}
	}
	for _, j := range out {
		slices.SortStableFunc(j.by, func(a, b ColumnByProcess) int {
			return cmp.Or(cmp.Compare(b.Arrived, a.Arrived), cmp.Compare(a.Name, b.Name))
		})
	}
	return out
}

// Process answers GET …/metrics/process.
func (s *Service) Process(ctx context.Context, company uuid.UUID, raw string) (*ProcessReport, error) {
	q, p, err := prepare(raw, RouteProcess)
	if err != nil {
		return nil, err
	}
	chosen := q.VacancyID
	q.VacancyID = nil
	all, asOf, err := s.processView(ctx, company, q, p)
	if err != nil {
		return nil, err
	}
	vacancies, choices := all, ProcessChoices{[]ProcessOption{}, []VacancyOption{}}
	if chosen != nil {
		vacancies = slices.DeleteFunc(slices.Clone(all), func(v *ProcessVacancy) bool { return v.ID != *chosen })
	}
	for _, one := range processesOf(all) {
		choices.Processes = append(choices.Processes, ProcessOption{one.id, one.name})
	}
	slices.SortStableFunc(choices.Processes, func(a, b ProcessOption) int {
		return cmp.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name))
	})
	for _, v := range all {
		if q.Template.selects(v.TemplateID) {
			choices.Vacancies = append(choices.Vacancies, VacancyOption{v.ID, v.Title, v.Requester, v.Open})
		}
	}
	slices.SortFunc(choices.Vacancies, func(a, b VacancyOption) int {
		return cmp.Or(cmp.Compare(strings.ToLower(a.Title), strings.ToLower(b.Title)), cmp.Compare(a.ID.String(), b.ID.String()))
	})
	out := buildProcess(vacancies, p, q.Template, asOf, s.calendar)
	out.Choices = choices
	return out, nil
}

// processView are the vacancies that the filters choose, except the template.
func (s *Service) processView(ctx context.Context, company uuid.UUID, q Query, p Period) ([]*ProcessVacancy, time.Time, error) {
	snap, err := s.processes.get(ctx, snapshotKey{company, p.From, p.To}, func(ctx context.Context) (*ProcessData, error) { return s.store.LoadProcess(ctx, company, p) })
	if err != nil {
		return nil, time.Time{}, err
	}
	out := []*ProcessVacancy{}
	for _, v := range snap.Data.Vacancies {
		if q.Requester.selects(v.Requester) && (q.RecruiterID == nil || v.assignedIn(q.RecruiterID, p.Start, p.End)) &&
			(q.VacancyID == nil || v.ID == *q.VacancyID) && v.selectedBy(q.ProcessKind) {
			out = append(out, v)
		}
	}
	return out, snap.AsOf, nil
}
