package application

import (
	"cmp"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
)

// The columns of the open vacancies with the names of the company (process-report-v1 §5): what «Pipeline por etapa» and its
// lists show instead of one heap of «Columnas propias».

// columnNameMax is as long as the name of a column can be.
const columnNameMax = 40

// ColumnFigure is who is today in the columns with one name.
type ColumnFigure struct {
	Name                      string   `json:"name"`
	Kind                      string   `json:"kind"`
	Candidates                int      `json:"candidates"`
	MedianBusinessDaysInStage *float64 `json:"median_business_days_in_stage"`
	Stalled                   int      `json:"stalled"`
}

// ColumnCount is a name of a list's filter and how many rows it has.
type ColumnCount struct {
	Name       string `json:"name"`
	Kind       string `json:"kind"`
	Candidates int    `json:"candidates"`
}

// named puts together the columns called the same. Their order is how far they are, on average, in the processes of the
// people who are in them: there is no order of the company, each vacancy has its own.
type named struct {
	found map[string]*namedColumn
}

type namedColumn struct {
	kind    string
	spelled map[string]int
	far     float64
	days    []int
	stalled int
}

func (n *named) add(p Pipeline, stage uuid.UUID, name, kind string, days int, stalled bool) {
	if n.found == nil {
		n.found = map[string]*namedColumn{}
	}
	key := sameName(name)
	c := n.found[key]
	if c == nil {
		c = &namedColumn{kind: kind, spelled: map[string]int{}}
		n.found[key] = c
	}
	// A column of their own called like a built-in one in another vacancy is shown as the built-in one.
	if c.kind == "custom" || c.kind == "retired" {
		c.kind = kind
	}
	c.spelled[strings.TrimSpace(name)]++
	c.far += float64(p.place(stage)) / float64(max(1, 2*(len(p.Stages)-1)))
	c.days = append(c.days, days)
	if stalled {
		c.stalled++
	}
}

// name is the way most people are in it; between two, the one that does not shout.
func (c *namedColumn) name() string {
	best := ""
	for spelled, people := range c.spelled {
		if people > c.spelled[best] || people == c.spelled[best] && spelled > best {
			best = spelled
		}
	}
	return best
}

func (n *named) sorted() []*namedColumn {
	out := make([]*namedColumn, 0, len(n.found))
	for _, c := range n.found {
		out = append(out, c)
	}
	slices.SortFunc(out, func(a, b *namedColumn) int {
		return cmp.Or(cmp.Compare(a.far/float64(len(a.days)), b.far/float64(len(b.days))), cmp.Compare(a.name(), b.name()))
	})
	return out
}

func (n *named) figures() []ColumnFigure {
	out := []ColumnFigure{}
	for _, c := range n.sorted() {
		out = append(out, ColumnFigure{c.name(), c.kind, len(c.days), Median(c.days), c.stalled})
	}
	return out
}

func (n *named) counts() []ColumnCount {
	out := []ColumnCount{}
	for _, c := range n.sorted() {
		out = append(out, ColumnCount{c.name(), c.kind, len(c.days)})
	}
	return out
}

func columnFigures(rows []staged) []ColumnFigure {
	var n named
	for _, r := range rows {
		n.add(r.vac.Pipeline, r.p.StageID, r.name, r.kind, r.days, r.stalled)
	}
	return n.figures()
}

// inColumn is the column_name filter.
func (q Query) inColumn(name string) bool {
	return q.ColumnName == "" || sameName(name) == sameName(q.ColumnName)
}

func validColumnName(v string) bool {
	return strings.TrimSpace(v) != "" && utf8.RuneCountInString(v) <= columnNameMax
}
