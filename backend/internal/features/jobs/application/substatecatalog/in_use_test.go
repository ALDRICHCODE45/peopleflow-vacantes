package substatecatalog

import (
	"errors"
	"reflect"
	"testing"
)

func TestCheckRemovalCatalogOrderAndRename(t *testing.T) {
	previous := Catalog{Substates: []Substate{{ID: "second", Name: "Two"}, {ID: "first", Name: "One"}, {ID: "unused", Name: "Unused"}}}
	for _, tc := range []struct {
		name   string
		next   Catalog
		active map[string]bool
		want   []string
	}{
		{"blocked in catalog not map order", Empty(), map[string]bool{"first": true, "second": true}, []string{"second", "first"}},
		{"rename allowed unused removal allowed", Catalog{Substates: []Substate{{ID: "second", Name: "Renamed"}, {ID: "first", Name: "One"}}}, map[string]bool{"second": true}, nil},
		{"unused removal", Empty(), nil, nil},
	} {
		t.Run(tc.name, func(t *testing.T) {
			err := CheckRemoval(previous, tc.next, tc.active, nil)
			if tc.want == nil {
				if err != nil {
					t.Fatal(err)
				}
				return
			}
			var used *InUseError
			if !errors.As(err, &used) || !reflect.DeepEqual(used.IDs, tc.want) {
				t.Fatal(err)
			}
		})
	}
}

func TestCheckRemoval_AColumnTakesItsStepsWithIt(t *testing.T) {
	previous := Catalog{Substates: []Substate{{ID: "a", Name: "One", StageID: "x"}, {ID: "b", Name: "Two", StageID: "y"}}}
	active := map[string]bool{"a": true, "b": true}
	if err := CheckRemoval(previous, Empty(), active, map[string]bool{"x": true, "y": true}); err != nil {
		t.Fatal(err)
	}
	var used *InUseError
	if err := CheckRemoval(previous, Empty(), active, map[string]bool{"x": true}); !errors.As(err, &used) || len(used.IDs) != 1 || used.IDs[0] != "b" {
		t.Fatal(err)
	}
}
