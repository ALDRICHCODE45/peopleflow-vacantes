package businessdays

import (
	"encoding/json"
	"fmt"
)

// Limits are the business days somebody may stay in each column of a vacancy, by the id of the column
// (process-templates-v1 §5). A column that says nothing has StalledThreshold.
type Limits map[string]int

// ReadLimits reads the columns of the settings of a vacancy. Nothing stored is a vacancy without limits of its own.
func ReadLimits(columns []byte) (Limits, error) {
	if len(columns) == 0 {
		return nil, nil
	}
	var stored map[string]struct {
		MaxDays *int `json:"max_days"`
	}
	if err := json.Unmarshal(columns, &stored); err != nil {
		return nil, fmt.Errorf("read limits of the columns: %w", err)
	}
	out := Limits{}
	for id, column := range stored {
		if column.MaxDays != nil && *column.MaxDays > 0 {
			out[id] = *column.MaxDays
		}
	}
	return out, nil
}

// Of is the limit of a column.
func (l Limits) Of(column string) int {
	if days, ok := l[column]; ok {
		return days
	}
	return StalledThreshold
}
