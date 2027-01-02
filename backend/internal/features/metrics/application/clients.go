package application

import (
	"cmp"
	"context"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
)

// Who asks for vacancies and how it goes with each one (clients-report-v1), from the same vacancies as the delivery time.

// Sending is one candidate sent to a client, without saying who; Waiting when there is still somebody to answer about.
type Sending struct {
	Client     *Requester
	SentAt     time.Time
	AnsweredAt *time.Time
	Yes        bool
	Reason     string
	Waiting    bool
}

type ClientsReport struct {
	header
	Total     ClientsTotal    `json:"total"`
	Stretches ClientStretches `json:"stretches"`
	Clients   []*ClientFigure `json:"clients"`
	Waiting   []Awaited       `json:"waiting"`
	Choices   DeliveryChoices `json:"choices"`
}

type ClientsTotal struct {
	Asked     int      `json:"asked"`
	Seats     int      `json:"seats"`
	Answers   int      `json:"answers"`
	ToAnswer  *float64 `json:"median_business_days_to_answer"`
	ToDeliver *float64 `json:"median_business_days_to_deliver"`
}

type ClientStretches struct {
	Recent Dates `json:"recent"`
	Before Dates `json:"before"`
}

type Dates struct {
	From string `json:"from"`
	To   string `json:"to"`
}

type ClientFigure struct {
	Requester    *Requester     `json:"requester"`
	Asked        int            `json:"asked"`
	Seats        int            `json:"seats"`
	Filled       int            `json:"filled"`
	Open         int            `json:"open"`
	Closed       int            `json:"closed"`
	OpenNow      int            `json:"open_now"`
	Replacements int            `json:"replacements"`
	Recent       int            `json:"recent"`
	Before       int            `json:"before"`
	Areas        []string       `json:"areas"`
	Delivery     ClientDelivery `json:"delivery"`
	Answers      *ClientReplies `json:"answers"`
	Hired        int            `json:"hired"`
	Left         int            `json:"left"`
	Vacancies    []AskedVacancy `json:"vacancies"`

	areas     map[string]int
	delivered []Delivered
	days      []int
	reasons   map[string]int
}

type ClientDelivery struct {
	Deliveries int      `json:"deliveries"`
	Median     *float64 `json:"median_business_days"`
	OnTime     int      `json:"on_time"`
}

type ClientReplies struct {
	Total   int            `json:"total"`
	Yes     int            `json:"yes"`
	Median  *float64       `json:"median_business_days"`
	Waiting int            `json:"waiting"`
	Days    []AnswerDays   `json:"days"`
	Reasons []AnswerReason `json:"reasons"`
}

type AnswerDays struct {
	Days    int `json:"business_days"`
	Answers int `json:"answers"`
}

type AnswerReason struct {
	Reason  string `json:"reason"`
	Answers int    `json:"answers"`
}

// AskedVacancy is a line of a lane: from its publication to its close.
type AskedVacancy struct {
	Vacancy     VacancyRef `json:"vacancy"`
	PublishedAt time.Time  `json:"published_at"`
	EndedAt     *time.Time `json:"ended_at"`
	State       string     `json:"state"`
	Asked       bool       `json:"asked"`
}

// Awaited are the candidates of a vacancy a client has not answered about (CR9).
type Awaited struct {
	Vacancy    VacancyRef `json:"vacancy"`
	Requester  *Requester `json:"requester"`
	Candidates int        `json:"candidates"`
	Since      time.Time  `json:"since"`
	Days       int        `json:"business_days"`
}

// Clients answers GET …/metrics/clients.
func (s *Service) Clients(ctx context.Context, company uuid.UUID, raw string) (*ClientsReport, error) {
	q, p, err := prepare(raw, RouteClients)
	if err != nil {
		return nil, err
	}
	snap, err := s.deliveryTimes.get(ctx, company, func(ctx context.Context) (*DeliveryTimeData, error) { return s.store.LoadDeliveryTimes(ctx, company) })
	if err != nil {
		return nil, err
	}
	return buildClients(snap.Data, q, p, snap.AsOf, s.calendar), nil
}

// ending is how the vacancy is today, and when it ended (CR3).
func (v *DeliveryVacancy) ending() (state string, at *time.Time) {
	if v.Open {
		return "open", nil
	}
	if len(v.Closes) == 0 {
		return "closed", nil
	}
	last := v.Closes[len(v.Closes)-1]
	if reasonKey(last.Reason) == "filled" {
		return "filled", &last.At
	}
	return "closed", &last.At
}

func buildClients(data *DeliveryTimeData, q Query, p Period, asOf time.Time, cal Calendar) *ClientsReport {
	out := &ClientsReport{header: newHeader(p, asOf), Clients: []*ClientFigure{}, Waiting: []Awaited{}, Choices: DeliveryChoices{[]ProcessOption{}}}
	before, recent := stretches(p)
	out.Stretches = ClientStretches{Dates{LocalDate(recent), LocalDate(p.End.AddDate(0, 0, -1))}, Dates{LocalDate(before), LocalDate(recent.AddDate(0, 0, -1))}}
	found, offered := map[string]*ClientFigure{}, map[uuid.UUID]bool{}
	of := func(r *Requester) *ClientFigure {
		id, _ := requesterKey(r)
		if found[id] == nil {
			found[id] = &ClientFigure{Requester: r, Areas: []string{}, Vacancies: []AskedVacancy{}, areas: map[string]int{}, reasons: map[string]int{}}
		}
		return found[id]
	}
	// An area of the company is sent candidates too, so who answers is whoever was sent somebody (CR8).
	asked := func(r *Requester) *ClientFigure {
		c := of(r)
		if c.Answers == nil {
			c.Answers = &ClientReplies{Days: []AnswerDays{}, Reasons: []AnswerReason{}}
		}
		return c
	}
	mine := func(people []uuid.UUID) bool { return q.RecruiterID == nil || slices.Contains(people, *q.RecruiterID) }
	every, allDays := []Delivered{}, []int{}
	for _, v := range data.Vacancies {
		asker := q.Requester.selects(v.Requester)
		if asker {
			template := uuid.Nil
			if v.TemplateID != nil {
				template = *v.TemplateID
			}
			if !offered[template] {
				offered[template] = true
				out.Choices.Processes = append(out.Choices.Processes, ProcessOption{v.TemplateID, v.TemplateName})
			}
		}
		if !q.Template.selects(v.TemplateID) {
			continue
		}
		// Who answered is the client it was sent to, although the vacancy is of another one today (CR8).
		for _, sent := range awaiting(v, q, mine, asOf) {
			c := asked(sent[0].Client)
			c.Answers.Waiting += len(sent)
			out.Waiting = append(out.Waiting, Awaited{v.ref(), sent[0].Client, len(sent), sent[0].SentAt, cal.BetweenInstants(sent[0].SentAt, asOf)})
		}
		for _, s := range v.Sendings {
			if s.AnsweredAt == nil || !p.Contains(*s.AnsweredAt) || !q.Requester.selects(s.Client) || !mine(v.attributedAt(s.SentAt)) {
				continue
			}
			c, days := asked(s.Client), cal.BetweenInstants(s.SentAt, *s.AnsweredAt)
			c.days, allDays = append(c.days, days), append(allDays, days)
			if s.Yes {
				c.Answers.Yes++
			} else {
				c.reasons[s.Reason]++
			}
		}
		if !asker {
			continue
		}
		if d := v.Delivery; d.TargetReachedAt != nil && p.Contains(*d.TargetReachedAt) {
			if one := v.delivered(cal); mine(one.People) {
				c := of(v.Requester)
				c.delivered, every = append(c.delivered, one), append(every, one)
				if one.Late == nil {
					c.Delivery.OnTime++
				}
			}
		}
		for _, hired := range v.Credits {
			if p.Contains(hired.HiredAt) && (q.RecruiterID == nil || slices.ContainsFunc(hired.Recipients, func(r Recipient) bool { return r.UserID == *q.RecruiterID })) {
				c := of(v.Requester)
				c.Hired++
				if hired.Status == "did_not_hold" {
					c.Left++
				}
			}
		}
		if q.RecruiterID != nil && !v.assignedIn(q.RecruiterID, before, p.End) {
			continue
		}
		out.ask(v, of, p, before, recent, q.RecruiterID)
	}
	out.finish(found, every, allDays)
	return out
}

// awaiting groups by client the candidates of a vacancy that wait for an answer today, the first sent first.
func awaiting(v *DeliveryVacancy, q Query, mine func([]uuid.UUID) bool, asOf time.Time) map[string][]Sending {
	out := map[string][]Sending{}
	for _, s := range v.Sendings {
		if s.Waiting && q.Requester.selects(s.Client) && mine(v.attributedAt(asOf)) {
			id, _ := requesterKey(s.Client)
			out[id] = append(out[id], s)
		}
	}
	return out
}

// ask counts a vacancy for whoever asked for it (CR2 to CR6).
func (r *ClientsReport) ask(v *DeliveryVacancy, of func(*Requester) *ClientFigure, p Period, before, recent time.Time, recruiter *uuid.UUID) {
	at := v.PublishedAt
	if !at.Before(p.End) {
		return
	}
	if v.isReplacement() {
		if p.Contains(at) && (recruiter == nil || v.assignedIn(recruiter, p.Start, p.End)) {
			of(v.Requester).Replacements++
		}
		return
	}
	switch {
	case !at.Before(recent):
		of(v.Requester).Recent++
	case !at.Before(before):
		of(v.Requester).Before++
	}
	state, ended := v.ending()
	if (ended != nil && ended.Before(p.Start)) || (recruiter != nil && !v.assignedIn(recruiter, p.Start, p.End)) {
		return
	}
	c := of(v.Requester)
	asked := p.Contains(at)
	c.Vacancies = append(c.Vacancies, AskedVacancy{v.ref(), at, ended, state, asked})
	if state == "open" {
		c.OpenNow++
	}
	if !asked {
		return
	}
	c.Asked++
	r.Total.Asked++
	if v.Headcount != nil {
		c.Seats += *v.Headcount
		r.Total.Seats += *v.Headcount
	}
	if v.Area != "" {
		c.areas[v.Area]++
	}
	switch state {
	case "open":
		c.Open++
	case "filled":
		c.Filled++
	default:
		c.Closed++
	}
}

func (r *ClientsReport) finish(found map[string]*ClientFigure, every []Delivered, days []int) {
	r.Total.Answers, r.Total.ToAnswer, r.Total.ToDeliver = len(days), Median(days), medianDays(every)
	for _, c := range found {
		// Something before the period only matters next to something in it.
		if c.Asked+c.Hired+c.Replacements+len(c.Vacancies)+len(c.delivered)+len(c.days) == 0 && (c.Answers == nil || c.Answers.Waiting == 0) && c.Before == 0 {
			continue
		}
		c.Delivery.Deliveries, c.Delivery.Median = len(c.delivered), medianDays(c.delivered)
		c.Areas = most(c.areas)
		if a := c.Answers; a != nil {
			a.Total, a.Median = len(c.days), Median(c.days)
			times := map[int]int{}
			for _, d := range c.days {
				times[d]++
			}
			for d, n := range times {
				a.Days = append(a.Days, AnswerDays{d, n})
			}
			slices.SortFunc(a.Days, func(a, b AnswerDays) int { return cmp.Compare(a.Days, b.Days) })
			for _, reason := range most(c.reasons) {
				a.Reasons = append(a.Reasons, AnswerReason{reason, c.reasons[reason]})
			}
		}
		slices.SortFunc(c.Vacancies, func(a, b AskedVacancy) int {
			return cmp.Or(a.PublishedAt.Compare(b.PublishedAt), cmp.Compare(a.Vacancy.DraftID.String(), b.Vacancy.DraftID.String()))
		})
		r.Clients = append(r.Clients, c)
	}
	slices.SortFunc(r.Clients, func(a, b *ClientFigure) int {
		oneID, one := requesterKey(a.Requester)
		otherID, other := requesterKey(b.Requester)
		return cmp.Or(cmp.Compare(b.Asked, a.Asked), cmp.Compare(b.OpenNow, a.OpenNow), cmp.Compare(strings.ToLower(one), strings.ToLower(other)), cmp.Compare(oneID, otherID))
	})
	slices.SortFunc(r.Waiting, func(a, b Awaited) int {
		return cmp.Or(a.Since.Compare(b.Since), cmp.Compare(a.Vacancy.DraftID.String(), b.Vacancy.DraftID.String()))
	})
	r.Waiting = r.Waiting[:min(len(r.Waiting), mostPending)]
	slices.SortStableFunc(r.Choices.Processes, func(a, b ProcessOption) int {
		return cmp.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name))
	})
}

// most are the names of a count, from the most to the least times.
func most(count map[string]int) []string {
	out := make([]string, 0, len(count))
	for name := range count {
		out = append(out, name)
	}
	slices.SortFunc(out, func(a, b string) int { return cmp.Or(cmp.Compare(count[b], count[a]), cmp.Compare(a, b)) })
	return out
}
