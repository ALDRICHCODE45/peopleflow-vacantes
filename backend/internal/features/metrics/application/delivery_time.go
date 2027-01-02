package application

import (
	"cmp"
	"context"
	"math"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
)

// How long a vacancy takes to deliver (delivery-time-v1): from its publication until the last promised candidate arrives.

// DeliveryTimeData is every published vacancy of a company, with the people they name.
type DeliveryTimeData struct {
	Vacancies []*DeliveryVacancy
	People    map[uuid.UUID]Person
}

type DeliveryVacancy struct {
	*Vacancy
	Open         bool
	TemplateID   *uuid.UUID
	TemplateName string
	Area, Level  string
	First        *time.Time // when the first of the delivered candidates arrived
	Stops        []Stop
	Sendings     []Sending // to a client, by the portal (clients-report-v1)
}

// Stop is a time the vacancy was paused or closed; without To, it still is.
type Stop struct {
	From time.Time
	To   *time.Time
}

type DeliveryTimeReport struct {
	header
	Total      DeliveryTotal   `json:"total"`
	Trend      Trend           `json:"trend"`
	Line       []LinePoint     `json:"line"`
	Deliveries []Delivered     `json:"deliveries"`
	People     []PersonTime    `json:"people"`
	Kinds      DeliveryKinds   `json:"kinds"`
	Pending    []Undelivered   `json:"pending"`
	Names      []Person        `json:"names"`
	Choices    DeliveryChoices `json:"choices"`
}

type DeliveryTotal struct {
	Deliveries  int      `json:"deliveries"`
	Median      *float64 `json:"median_business_days"`
	ToFirst     *float64 `json:"median_business_days_to_first"`
	OnTime      int      `json:"on_time"`
	Stopped     int      `json:"stopped"`
	WithoutGoal int      `json:"without_goal"`
}

// Trend says whether it goes up or down (DT6).
type Trend struct {
	Recent Stretch `json:"recent"`
	Before Stretch `json:"before"`
}

type Stretch struct {
	From       string   `json:"from"`
	To         string   `json:"to"`
	Deliveries int      `json:"deliveries"`
	Median     *float64 `json:"median_business_days"`
}

type LinePoint struct {
	Date   string  `json:"date"`
	Median float64 `json:"median_business_days"`
}

// Delivered is one delivery; every figure of the report is made of these.
type Delivered struct {
	Vacancy     VacancyRef   `json:"vacancy"`
	Requester   *Requester   `json:"requester"`
	People      []uuid.UUID  `json:"people"`
	Template    *TemplateRef `json:"template"`
	Area        string       `json:"area"`
	Level       string       `json:"level"`
	PublishedAt time.Time    `json:"published_at"`
	FirstAt     time.Time    `json:"first_at"`
	DeliveredAt time.Time    `json:"delivered_at"`
	Days        int          `json:"business_days"`
	ToFirst     int          `json:"business_days_to_first"`
	Stopped     int          `json:"stopped_business_days"`
	Target      int          `json:"target"`
	Late        *int         `json:"business_days_late"`
}

type TemplateRef struct {
	ID   uuid.UUID `json:"id"`
	Name string    `json:"name"`
}

type PersonTime struct {
	Person     Person      `json:"person"`
	Deliveries int         `json:"deliveries"`
	Median     *float64    `json:"median_business_days"`
	Mostly     *string     `json:"mostly"`
	Line       []LinePoint `json:"line"`
}

type DeliveryKinds struct {
	Area      []KindFigure `json:"area"`
	Level     []KindFigure `json:"level"`
	Template  []KindFigure `json:"template"`
	Requester []KindFigure `json:"requester"`
}

type KindFigure struct {
	ID         string  `json:"id"`
	Name       string  `json:"name"`
	Deliveries int     `json:"deliveries"`
	Median     float64 `json:"median_business_days"`
}

// Undelivered is an open vacancy that still has candidates to deliver (DT8).
type Undelivered struct {
	Vacancy     VacancyRef  `json:"vacancy"`
	Requester   *Requester  `json:"requester"`
	People      []uuid.UUID `json:"people"`
	PublishedAt time.Time   `json:"published_at"`
	Days        int         `json:"business_days"`
	Commitment  string      `json:"commitment_date"`
	Left        int         `json:"business_days_left"`
	Delivered   int         `json:"delivered"`
	Target      int         `json:"target"`
	Stopped     bool        `json:"stopped"`
}

type DeliveryChoices struct {
	Processes []ProcessOption `json:"processes"`
}

const (
	// longPeriod is the one whose trend looks at its end and not at the whole of it (DT6).
	longPeriod, trendDays = 180, 90
	linePoints            = 12
	shortestStep          = 7
	narrowestWindow       = 21
	// enoughOfOneArea are the deliveries from which «mostly of an area» can be said.
	enoughOfOneArea = 4
	mostPending     = 100
)

// worked are the business days between two instants without those the vacancy was stopped, and how many those were (DT2).
func (v *DeliveryVacancy) worked(to time.Time, cal Calendar) (days, stopped int) {
	for _, s := range v.Stops {
		from, until := s.From, to
		if from.Before(v.PublishedAt) {
			from = v.PublishedAt
		}
		if s.To != nil && s.To.Before(to) {
			until = *s.To
		}
		if from.Before(until) {
			stopped += cal.BetweenInstants(from, until)
		}
	}
	return max(0, cal.BetweenInstants(v.PublishedAt, to)-stopped), stopped
}

func (v *DeliveryVacancy) delivered(cal Calendar) Delivered {
	at := *v.Delivery.TargetReachedAt
	out := Delivered{Vacancy: v.ref(), Requester: v.Requester, People: v.attributedAt(at), Area: v.Area, Level: v.Level, PublishedAt: v.PublishedAt, FirstAt: at, DeliveredAt: at, Target: *v.Delivery.Target}
	if v.First != nil {
		out.FirstAt = *v.First
	}
	if v.TemplateID != nil {
		out.Template = &TemplateRef{*v.TemplateID, v.TemplateName}
	}
	out.Days, out.Stopped = v.worked(at, cal)
	out.ToFirst, _ = v.worked(out.FirstAt, cal)
	_, out.Late = v.DeliveryResult(at, cal)
	return out
}

func medianDays(all []Delivered) *float64 {
	days := make([]int, len(all))
	for i, d := range all {
		days[i] = d.Days
	}
	return Median(days)
}

// line follows the median of the deliveries around each point (DT7).
func line(all []Delivered, p Period) []LinePoint {
	out := []LinePoint{}
	total := int(math.Round(p.End.Sub(p.Start).Hours() / 24))
	step := max(shortestStep, int(math.Round(float64(total)/linePoints)))
	window := time.Duration(max(narrowestWindow, step*3/2)) * 24 * time.Hour
	for at := p.Start.AddDate(0, 0, step/2); at.Before(p.End); at = at.AddDate(0, 0, step) {
		near := []Delivered{}
		for _, d := range all {
			if d.DeliveredAt.Sub(at).Abs() <= window {
				near = append(near, d)
			}
		}
		if len(near) > 1 {
			out = append(out, LinePoint{LocalDate(at), *medianDays(near)})
		}
	}
	return out
}

// stretches are where the two parts that say whether something goes up or down begin (DT6).
func stretches(p Period) (before, recent time.Time) {
	length := int(math.Round(p.End.Sub(p.Start).Hours() / 24))
	if length >= longPeriod {
		length = trendDays
	}
	recent = p.End.AddDate(0, 0, -length)
	return recent.AddDate(0, 0, -length), recent
}

func stretch(all []Delivered, from, end time.Time) Stretch {
	in := slices.DeleteFunc(slices.Clone(all), func(d Delivered) bool { return d.DeliveredAt.Before(from) || !d.DeliveredAt.Before(end) })
	return Stretch{LocalDate(from), LocalDate(end.AddDate(0, 0, -1)), len(in), medianDays(in)}
}

// kinds groups the deliveries by something of the vacancy, from the least to the most days.
func kinds(all []Delivered, of func(Delivered) (id, name string)) []KindFigure {
	found, names, order := map[string][]Delivered{}, map[string]string{}, []string{}
	for _, d := range all {
		id, name := of(d)
		if found[id] == nil {
			order = append(order, id)
		}
		found[id], names[id] = append(found[id], d), name
	}
	out := make([]KindFigure, 0, len(order))
	for _, id := range order {
		out = append(out, KindFigure{id, names[id], len(found[id]), *medianDays(found[id])})
	}
	slices.SortStableFunc(out, func(a, b KindFigure) int {
		return cmp.Or(cmp.Compare(a.Median, b.Median), cmp.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name)), cmp.Compare(a.ID, b.ID))
	})
	return out
}

// mostly is the area of at least a third of somebody's deliveries: who takes the hard vacancies takes longer.
func mostly(all []Delivered) *string {
	if len(all) < enoughOfOneArea {
		return nil
	}
	count, best := map[string]int{}, ""
	for _, d := range all {
		count[d.Area]++
	}
	for area, n := range count {
		if area != "" && (best == "" || n > count[best] || (n == count[best] && area < best)) {
			best = area
		}
	}
	if best == "" || count[best]*3 < len(all) {
		return nil
	}
	return &best
}

// DeliveryTime answers GET …/metrics/delivery-time.
func (s *Service) DeliveryTime(ctx context.Context, company uuid.UUID, raw string) (*DeliveryTimeReport, error) {
	q, p, err := prepare(raw, RouteDeliveryTime)
	if err != nil {
		return nil, err
	}
	snap, err := s.deliveryTimes.get(ctx, company, func(ctx context.Context) (*DeliveryTimeData, error) { return s.store.LoadDeliveryTimes(ctx, company) })
	if err != nil {
		return nil, err
	}
	return buildDeliveryTime(snap.Data, q, p, snap.AsOf, s.calendar), nil
}

func buildDeliveryTime(data *DeliveryTimeData, q Query, p Period, asOf time.Time, cal Calendar) *DeliveryTimeReport {
	out := &DeliveryTimeReport{header: newHeader(p, asOf), Deliveries: []Delivered{}, People: []PersonTime{}, Pending: []Undelivered{}, Names: []Person{}, Choices: DeliveryChoices{[]ProcessOption{}}}
	mine := func(people []uuid.UUID) bool { return q.RecruiterID == nil || slices.Contains(people, *q.RecruiterID) }
	every, toFirst, offered := []Delivered{}, []int{}, map[uuid.UUID]bool{}
	for _, v := range data.Vacancies {
		if !q.Requester.selects(v.Requester) || !v.selectedBy(q.ProcessKind) {
			continue
		}
		template := uuid.Nil
		if v.TemplateID != nil {
			template = *v.TemplateID
		}
		if !offered[template] {
			offered[template] = true
			out.Choices.Processes = append(out.Choices.Processes, ProcessOption{v.TemplateID, v.TemplateName})
		}
		if !q.Template.selects(v.TemplateID) {
			continue
		}
		switch d := v.Delivery; {
		case d.TargetReachedAt != nil:
			if one := v.delivered(cal); mine(one.People) {
				every = append(every, one)
			}
		case !d.Configured || d.Commitment == nil || d.Target == nil:
			if p.Contains(v.PublishedAt) && (q.RecruiterID == nil || v.assignedIn(q.RecruiterID, p.Start, p.End)) {
				out.Total.WithoutGoal++
			}
		case v.Open:
			if one := v.undelivered(asOf, cal); mine(one.People) {
				out.Pending = append(out.Pending, one)
			}
		}
	}
	slices.SortStableFunc(every, func(a, b Delivered) int {
		return cmp.Or(a.DeliveredAt.Compare(b.DeliveredAt), cmp.Compare(a.Vacancy.DraftID.String(), b.Vacancy.DraftID.String()))
	})
	slices.SortStableFunc(out.Pending, func(a, b Undelivered) int {
		return cmp.Or(cmp.Compare(b.Days, a.Days), cmp.Compare(a.Vacancy.DraftID.String(), b.Vacancy.DraftID.String()))
	})
	slices.SortStableFunc(out.Choices.Processes, func(a, b ProcessOption) int {
		return cmp.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name))
	})
	out.Pending = out.Pending[:min(len(out.Pending), mostPending)]

	of := map[uuid.UUID][]Delivered{}
	for _, d := range every {
		if !p.Contains(d.DeliveredAt) {
			continue
		}
		out.Deliveries = append(out.Deliveries, d)
		toFirst = append(toFirst, d.ToFirst)
		if d.Late == nil {
			out.Total.OnTime++
		}
		if d.Stopped > 0 {
			out.Total.Stopped++
		}
		for _, id := range d.People {
			if q.RecruiterID == nil || id == *q.RecruiterID {
				of[id] = append(of[id], d)
			}
		}
	}
	out.Total.Deliveries, out.Total.Median, out.Total.ToFirst = len(out.Deliveries), medianDays(out.Deliveries), Median(toFirst)
	out.Line = line(out.Deliveries, p)
	before, middle := stretches(p)
	out.Trend = Trend{stretch(every, middle, p.End), stretch(every, before, middle)}

	for id, all := range of {
		out.People = append(out.People, PersonTime{data.person(id), len(all), medianDays(all), mostly(all), line(all, p)})
	}
	slices.SortFunc(out.People, func(a, b PersonTime) int {
		return cmp.Or(cmp.Compare(*a.Median, *b.Median), cmp.Compare(b.Deliveries, a.Deliveries), cmp.Compare(a.Person.UserID.String(), b.Person.UserID.String()))
	})
	out.Kinds = DeliveryKinds{
		Area:  kinds(out.Deliveries, func(d Delivered) (string, string) { return d.Area, "" }),
		Level: kinds(out.Deliveries, func(d Delivered) (string, string) { return d.Level, "" }),
		Template: kinds(out.Deliveries, func(d Delivered) (string, string) {
			if d.Template == nil {
				return "", ""
			}
			return d.Template.ID.String(), d.Template.Name
		}),
		Requester: kinds(out.Deliveries, func(d Delivered) (string, string) { return requesterKey(d.Requester) }),
	}
	named := map[uuid.UUID]bool{}
	name := func(people []uuid.UUID) {
		for _, id := range people {
			if !named[id] {
				named[id] = true
				out.Names = append(out.Names, data.person(id))
			}
		}
	}
	for _, d := range out.Deliveries {
		name(d.People)
	}
	for _, d := range out.Pending {
		name(d.People)
	}
	return out
}

// requesterKey is who asked for it: by its kind when it does not say which one, and empty without any.
func requesterKey(r *Requester) (id, name string) {
	if r == nil {
		return "", ""
	}
	if r.ID == nil {
		return r.Kind, ""
	}
	return r.ID.String(), text(r.Name)
}

func (v *DeliveryVacancy) undelivered(asOf time.Time, cal Calendar) Undelivered {
	days, _ := v.worked(asOf, cal)
	out := Undelivered{Vacancy: v.ref(), Requester: v.Requester, People: v.attributedAt(asOf), PublishedAt: v.PublishedAt, Days: days, Commitment: *v.Delivery.Commitment, Delivered: v.Delivered(), Target: *v.Delivery.Target}
	due, today := civilDate(out.Commitment), civilOf(asOf)
	if due.Before(today) {
		out.Left = -cal.Between(due, today)
	} else {
		out.Left = cal.Between(today, due)
	}
	out.Stopped = slices.ContainsFunc(v.Stops, func(s Stop) bool { return s.To == nil })
	return out
}

func (d *DeliveryTimeData) person(id uuid.UUID) Person {
	if p, ok := d.People[id]; ok {
		return p
	}
	return Person{UserID: id}
}
