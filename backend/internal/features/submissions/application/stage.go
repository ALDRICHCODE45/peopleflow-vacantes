package application

// Target decides where a candidate lands when sent: the wanted stage or, by default, its own when it
// is where people wait for the client, and otherwise the one after. It returns
// the reason when the board would refuse, so the recruiter learns about every candidate at once. The board checks again.
func Target(stages []Stage, from string, wanted *string) (target, reason string) {
	current, to := -1, -1
	for i, stage := range stages {
		if stage.ID == from {
			current = i
		}
		if wanted != nil && stage.ID == *wanted {
			to = i
		}
	}
	if current < 0 {
		return "", ReasonInvalidStage
	}
	// Leaving Placement needs its own reason, and nobody is sent for approval once hired.
	if stages[current].Placement {
		return "", ReasonPlacement
	}
	if wanted == nil {
		to = current + 1
		if stages[current].AwaitsClient {
			to = current
		}
	}
	switch {
	case to < 0 || to >= len(stages):
		return "", ReasonInvalidStage
	case to > current+1:
		return "", ReasonStageSkip
	case stages[to].Placement:
		return "", ReasonPlacement
	}
	return stages[to].ID, ""
}
