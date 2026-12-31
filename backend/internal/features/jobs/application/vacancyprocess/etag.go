package vacancyprocess

import (
	"crypto/sha256"
	"encoding/base64"
	"strconv"
	"strings"

	"github.com/google/uuid"
)

// Versions are the six pieces whose change makes another ETag (contract §2).
type Versions struct {
	Pipeline     int64
	Substates    int64
	Checklist    int64
	Psychometric int64
	Delivery     int64
	Settings     int64
}

// ETag is an opaque strong tag, domain-separated from draft and pipeline tags.
func ETag(id uuid.UUID, v Versions) string {
	var b strings.Builder
	b.WriteString("vacancy-process:r1:")
	b.WriteString(id.String())
	for _, n := range []int64{v.Pipeline, v.Substates, v.Checklist, v.Psychometric, v.Delivery, v.Settings} {
		b.WriteByte(':')
		b.WriteString(strconv.FormatInt(n, 10))
	}
	digest := sha256.Sum256([]byte(b.String()))
	return `"vp1-` + base64.RawURLEncoding.EncodeToString(digest[:]) + `"`
}
