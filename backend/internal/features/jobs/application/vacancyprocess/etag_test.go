package vacancyprocess_test

import (
	"testing"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/vacancyprocess"
	"github.com/google/uuid"
)

func TestETag_DomainSeparatedOpaque(t *testing.T) {
	id := uuid.MustParse("01234567-89ab-cdef-0123-456789abcdef")
	v := vacancyprocess.Versions{Pipeline: 1, Substates: 2, Checklist: 3, Psychometric: 4, Delivery: 5, Settings: 6}

	tag := vacancyprocess.ETag(id, v)
	if tag != vacancyprocess.ETag(id, v) {
		t.Fatal("same input must produce the same tag")
	}
	if tag == vacancyprocess.ETag(uuid.New(), v) {
		t.Fatal("different id must produce a different tag")
	}
	changed := v
	changed.Pipeline = 2
	if tag == vacancyprocess.ETag(id, changed) {
		t.Fatal("different version must produce a different tag")
	}
	if tag[0] != '"' || tag[len(tag)-1] != '"' {
		t.Fatal("tag must be a quoted strong entity tag")
	}
}
