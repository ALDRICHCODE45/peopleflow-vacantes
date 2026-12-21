package application

import (
	"reflect"
	"strings"
	"testing"
)

// Areas manual mode (odd/tasks/site-areas-manual.md S2–S5): `content.source`
// picks vacancies (absent/null, today's `overrides`) or manual (`items`).

func areasObj(kv ...any) map[string]any {
	m := map[string]any{}
	for i := 0; i < len(kv); i += 2 {
		m[kv[i].(string)] = kv[i+1]
	}
	return m
}

func areasContent(doc *Document) map[string]any {
	return doc.Value["blocks"].([]any)[2].(map[string]any)["content"].(map[string]any)
}

func TestAreasSource(t *testing.T) {
	// Absent source stays absent after normalization (stored documents unchanged).
	doc, fs := validateExtra(t, block("areas", "icon_cards", map[string]any{"title": "Áreas", "overrides": []any{areasObj("key", "legal", "icon", "scale")}}))
	if len(fs) > 0 {
		t.Fatal(fs)
	}
	if _, exists := areasContent(doc)["source"]; exists {
		t.Fatal("source inserted", areasContent(doc))
	}
	if _, exists := areasContent(doc)["items"]; exists {
		t.Fatal("items inserted in vacancies mode", areasContent(doc))
	}
	// Stored reads keep the absent source too.
	m := input(t)
	m["blocks"] = append(m["blocks"].([]any), block("areas", "icon_cards", map[string]any{"title": "Áreas"}))
	doc, fs = validateStored(m)
	if len(fs) > 0 {
		t.Fatal(fs)
	}
	if _, exists := areasContent(doc)["source"]; exists {
		t.Fatal("stored read inserted source", areasContent(doc))
	}
	for _, tt := range []struct {
		name        string
		source      any
		field, code string
	}{
		{"null", nil, "", ""},
		{"vacancies", "vacancies", "", ""},
		{"manual", "manual", "", ""},
		{"unknown", "catalog", "blocks[2].content.source", "invalid"},
		{"empty", "", "blocks[2].content.source", "invalid"},
		{"padded", " manual", "blocks[2].content.source", "invalid"},
		{"uppercase", "Manual", "blocks[2].content.source", "invalid"},
		{"number", 1.0, "blocks[2].content.source", "invalid"},
		{"object", map[string]any{}, "blocks[2].content.source", "invalid"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			doc, fs := validateExtra(t, block("areas", "icon_cards", map[string]any{"source": tt.source}))
			if tt.code == "" {
				if len(fs) > 0 {
					t.Fatal(fs)
				}
				if got := areasContent(doc)["source"]; got != tt.source {
					t.Fatal("source rewritten", got)
				}
				return
			}
			if !hasField(fs, tt.field, tt.code) {
				t.Fatal(fs)
			}
		})
	}
}

func TestAreasVacanciesModeKeepsOverrides(t *testing.T) {
	for _, source := range []any{"vacancies", nil, "absent"} {
		c := map[string]any{"overrides": []any{areasObj("key", "engineering", "icon", "wrench"), areasObj("key", "healthcare", "photo", ref())}}
		if source != "absent" {
			c["source"] = source
		}
		doc, fs := validateExtra(t, block("areas", "photo_cards", c))
		if len(fs) > 0 {
			t.Fatal(source, fs)
		}
		if got := areasContent(doc)["overrides"].([]any); len(got) != 2 {
			t.Fatal(source, got)
		}
		// Today's override errors are unchanged in vacancies mode.
		c = map[string]any{"overrides": []any{areasObj("key", "legal", "icon", "heart", "photo", ref())}}
		if source != "absent" {
			c["source"] = source
		}
		_, fs = validateExtra(t, block("areas", "photo_cards", c))
		if !hasField(fs, "blocks[2].content.overrides[0].photo", "not_allowed") {
			t.Fatal(source, fs)
		}
	}
	for _, tt := range []struct {
		name        string
		content     map[string]any
		field, code string
		items       any
	}{
		{"empty items allowed", map[string]any{"items": []any{}}, "", "", []any{}},
		{"null items read as []", map[string]any{"items": nil}, "", "", []any{}},
		{"items with absent source", map[string]any{"items": []any{areasObj("key", "legal", "icon", "scale")}}, "blocks[2].content.items", "not_allowed", nil},
		{"items with vacancies", map[string]any{"source": "vacancies", "items": []any{areasObj("key", "legal", "icon", "scale")}}, "blocks[2].content.items", "not_allowed", nil},
		{"items with null source", map[string]any{"source": nil, "items": []any{areasObj("key", "legal", "icon", "scale")}}, "blocks[2].content.items", "not_allowed", nil},
		{"items not a list", map[string]any{"items": "legal"}, "blocks[2].content.items", "invalid", nil},
	} {
		t.Run(tt.name, func(t *testing.T) {
			doc, fs := validateExtra(t, block("areas", "icon_cards", tt.content))
			if tt.code != "" {
				if !hasField(fs, tt.field, tt.code) {
					t.Fatal(fs)
				}
				return
			}
			if len(fs) > 0 {
				t.Fatal(fs)
			}
			if got := areasContent(doc)["items"]; !reflect.DeepEqual(got, tt.items) {
				t.Fatal(got)
			}
		})
	}
}

func TestAreasManualItems(t *testing.T) {
	o := areasObj
	description := func(n int) string { return strings.Repeat("á", n) }
	for _, tt := range []struct {
		name        string
		items       any
		field, code string
	}{
		{"icon item", []any{o("key", "engineering", "icon", "wrench")}, "", ""},
		{"photo item", []any{o("key", "healthcare", "photo", ref(), "description", "Cuidamos a las personas")}, "", ""},
		{"description 160", []any{o("key", "legal", "icon", "scale", "description", description(160))}, "", ""},
		{"description null", []any{o("key", "legal", "icon", "scale", "description", nil)}, "", ""},
		{"null list", nil, "", ""},
		{"every catalog key", func() []any {
			out := []any{}
			for _, a := range ProfessionalAreas {
				out = append(out, o("key", a, "icon", "heart"))
			}
			return out
		}(), "", ""},
		{"description 161", []any{o("key", "legal", "icon", "scale", "description", description(161))}, "blocks[2].content.items[0].description", "too_long"},
		{"description not text", []any{o("key", "legal", "icon", "scale", "description", 3.0)}, "blocks[2].content.items[0].description", "invalid"},
		{"missing key", []any{o("icon", "heart")}, "blocks[2].content.items[0].key", "required"},
		{"key outside catalog", []any{o("key", "astronaut", "icon", "heart")}, "blocks[2].content.items[0].key", "invalid"},
		{"duplicate key", []any{o("key", "legal", "icon", "heart"), o("key", "legal", "photo", ref())}, "blocks[2].content.items[1].key", "duplicate"},
		{"both", []any{o("key", "legal", "icon", "heart", "photo", ref())}, "blocks[2].content.items[0].photo", "not_allowed"},
		{"neither", []any{o("key", "legal")}, "blocks[2].content.items[0].icon", "required"},
		{"bad icon", []any{o("key", "legal", "icon", "nope")}, "blocks[2].content.items[0].icon", "invalid"},
		{"bad photo", []any{o("key", "legal", "photo", map[string]any{"media_id": "x"})}, "blocks[2].content.items[0].photo.media_id", "invalid"},
		{"unknown field", []any{o("key", "legal", "icon", "heart", "title", "x")}, "blocks[2].content.items[0].title", "unknown_key"},
		{"not a list", o("key", "legal"), "blocks[2].content.items", "invalid"},
		{"null item", []any{nil}, "blocks[2].content.items[0]", "required"},
		{"17 items", func() []any {
			out := []any{}
			for i := 0; i < 17; i++ {
				out = append(out, o("key", ProfessionalAreas[i%len(ProfessionalAreas)], "icon", "heart"))
			}
			return out
		}(), "blocks[2].content.items", "too_long"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			_, fs := validateExtra(t, block("areas", "icon_cards", map[string]any{"source": "manual", "items": tt.items}))
			if tt.code == "" && len(fs) > 0 || tt.code != "" && !hasField(fs, tt.field, tt.code) {
				t.Fatal(fs)
			}
		})
	}
}

func TestAreasManualNormalization(t *testing.T) {
	for _, c := range []map[string]any{{"source": "manual"}, {"source": "manual", "items": nil}} {
		doc, fs := validateExtra(t, block("areas", "icon_cards", c))
		if len(fs) > 0 {
			t.Fatal(fs)
		}
		if got := areasContent(doc)["items"]; !reflect.DeepEqual(got, []any{}) {
			t.Fatal(c, got)
		}
	}
	photo := ref()
	doc, fs := validateExtra(t, block("areas", "photo_cards", map[string]any{"source": "manual", "items": []any{
		areasObj("key", "legal", "icon", "scale", "description", "  Contratos  "),
		areasObj("key", "healthcare", "photo", photo, "description", "   "),
	}}))
	if len(fs) > 0 {
		t.Fatal(fs)
	}
	want := []any{
		map[string]any{"key": "legal", "icon": "scale", "photo": nil, "description": "Contratos"},
		map[string]any{"key": "healthcare", "icon": nil, "photo": photo, "description": nil},
	}
	if got := areasContent(doc)["items"]; !reflect.DeepEqual(got, want) {
		t.Fatal(got)
	}
	// The photo ref is recorded for the store's ownership/kind check.
	found := false
	for _, r := range doc.Media {
		if r.Field == "blocks[2].content.items[1].photo" && r.Kind == "gallery" {
			found = true
		}
	}
	if !found {
		t.Fatal(doc.Media)
	}
	// Descriptions follow the same text rules as the block's other strings:
	// whatever `intro` accepts or rejects, `description` does too.
	for _, s := range []string{"línea\nnueva", "tab\there", "bell\x07"} {
		_, introFields := validateExtra(t, block("areas", "icon_cards", map[string]any{"source": "manual", "intro": s}))
		_, descFields := validateExtra(t, block("areas", "icon_cards", map[string]any{"source": "manual", "items": []any{areasObj("key", "legal", "icon", "scale", "description", s)}}))
		if (len(introFields) == 0) != (len(descFields) == 0) {
			t.Fatalf("%q: intro %v, description %v", s, introFields, descFields)
		}
	}
}

func TestAreasModeExclusivity(t *testing.T) {
	item := areasObj("key", "legal", "icon", "scale")
	for _, tt := range []struct {
		name        string
		content     map[string]any
		field, code string
	}{
		{"manual with overrides", map[string]any{"source": "manual", "items": []any{item}, "overrides": []any{areasObj("key", "legal", "icon", "scale")}}, "blocks[2].content.overrides", "not_allowed"},
		{"manual with empty overrides", map[string]any{"source": "manual", "items": []any{item}, "overrides": []any{}}, "", ""},
		{"manual with null overrides", map[string]any{"source": "manual", "items": []any{item}, "overrides": nil}, "", ""},
		{"manual with bad overrides", map[string]any{"source": "manual", "overrides": "x"}, "blocks[2].content.overrides", "invalid"},
		{"vacancies with items", map[string]any{"source": "vacancies", "items": []any{item}}, "blocks[2].content.items", "not_allowed"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			_, fs := validateExtra(t, block("areas", "icon_cards", tt.content))
			if tt.code == "" && len(fs) > 0 || tt.code != "" && !hasField(fs, tt.field, tt.code) {
				t.Fatal(fs)
			}
		})
	}
}

func TestAreasManualPublishRule(t *testing.T) {
	item := areasObj("key", "legal", "icon", "scale")
	for _, tt := range []struct {
		name       string
		content    map[string]any
		incomplete bool
	}{
		{"manual without items", map[string]any{"source": "manual", "title": "Áreas"}, true},
		{"manual with empty items", map[string]any{"source": "manual", "title": "Áreas", "items": []any{}}, true},
		{"manual without title", map[string]any{"source": "manual", "items": []any{item}}, true},
		{"manual complete", map[string]any{"source": "manual", "title": "Áreas", "items": []any{item}}, false},
		{"vacancies titled", map[string]any{"source": "vacancies", "title": "Áreas"}, false},
		{"absent source titled", map[string]any{"title": "Áreas"}, false},
		{"null source titled", map[string]any{"source": nil, "title": "Áreas"}, false},
		{"vacancies untitled", map[string]any{"source": "vacancies"}, true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			doc, fs := validateExtra(t, block("areas", "icon_cards", tt.content))
			if len(fs) > 0 {
				t.Fatal(fs)
			}
			issues := PublishIssues(doc, true, true)
			if issueSet(issues)["block_incomplete@blocks[2]"] != tt.incomplete {
				t.Fatal(issues)
			}
		})
	}
}
