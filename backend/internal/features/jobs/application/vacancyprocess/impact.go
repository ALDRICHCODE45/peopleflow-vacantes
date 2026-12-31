package vacancyprocess

import (
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/pipelineconfig"
)

// ColumnRef identifies a column by its id and name.
type ColumnRef struct {
	ID   string
	Name string
}

// MoveGroup is the people in one removed column and the columns they may go to.
type MoveGroup struct {
	From   ColumnRef
	People []pipelineconfig.Participation
	To     []string // keys of available target columns
}

// ImpactResult is what §3 answers about people (minus approvals and interviews).
type ImpactResult struct {
	Moves         []MoveGroup
	NotApplicable []pipelineconfig.NotApplicable
	Recovery      []pipelineconfig.RecoveryReassigned
	TouchesPeople bool
}

// Impact computes whom a Change touches. When people sit in a removed column
// without a move it returns *pipelineconfig.Occupied; the result still carries
// the MoveGroups so a preview can show them.
func Impact(current pipelineconfig.Configuration, next Next, people []pipelineconfig.Participation) (ImpactResult, error) {
	removed := make(map[string]bool, len(next.Removed))
	for _, id := range next.Removed {
		removed[id] = true
	}

	targets := availableTargets(next)
	nameOf := make(map[string]string, len(current.Stages))
	for _, s := range current.Stages {
		nameOf[s.ID] = s.Name
	}

	moveMap := make(map[string]string, len(next.Moves))
	for _, m := range next.Moves {
		moveMap[m.From] = m.To
	}

	// Group live people in removed columns.
	type group struct {
		people []pipelineconfig.Participation
	}
	groups := map[string]*group{}
	var occupiedWithout []string
	for _, id := range next.Removed {
		g := &group{}
		for _, p := range people {
			if p.StageID == id && p.PreviousStageID == "" {
				g.people = append(g.people, p)
			}
		}
		if len(g.people) > 0 {
			groups[id] = g
			if _, ok := moveMap[id]; !ok {
				occupiedWithout = append(occupiedWithout, id)
			}
		}
	}

	var result ImpactResult
	for _, id := range next.Removed {
		if g, ok := groups[id]; ok {
			result.Moves = append(result.Moves, MoveGroup{
				From:   ColumnRef{ID: id, Name: nameOf[id]},
				People: g.people,
				To:     targets,
			})
		}
	}

	// Virtually move people so ComputeImpact sees the post-move state.
	// Whoever still has nowhere to go is left out: the rest of what it touches is said all the same.
	virtual := make([]pipelineconfig.Participation, 0, len(people))
	for _, p := range people {
		if removed[p.StageID] && p.PreviousStageID == "" {
			to, ok := moveMap[p.StageID]
			if !ok {
				continue
			}
			p.StageID = to
		}
		virtual = append(virtual, p)
	}
	impact, err := pipelineconfig.ComputeImpact(current, next.Pipeline, virtual)
	if err != nil {
		return result, err
	}
	result.NotApplicable = impact.NotApplicable
	result.Recovery = impact.RecoveryReassigned
	result.TouchesPeople = len(result.Moves)+len(result.NotApplicable)+len(result.Recovery) > 0
	if len(occupiedWithout) > 0 {
		return result, &pipelineconfig.Occupied{StageIDs: occupiedWithout}
	}
	return result, nil
}

func availableTargets(next Next) []string {
	out := make([]string, 0, len(next.Pipeline.Stages))
	for _, s := range next.Pipeline.Stages {
		if s.Kind != "placement" {
			out = append(out, next.ColumnKeys[s.ID])
		}
	}
	return out
}
