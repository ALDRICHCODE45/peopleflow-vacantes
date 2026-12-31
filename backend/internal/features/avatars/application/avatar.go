// Package application holds the face a member of a company chose (docs/contracts/avatars-v1.md): one of the gallery of
// the pages, or one made by pieces, of which the recipe and one small picture are kept. Candidates never have one.
package application

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"image"
	"image/draw"
	"image/png"
	"io"
	"regexp"
	"slices"

	"github.com/google/uuid"
)

const (
	// Side is the only size of a picture, in pixels.
	Side = 256
	// MaxBodyBytes fits a picture of Side without any compression, in base64.
	MaxBodyBytes = 512 << 10
	maxRecipe    = 1 << 10
	maxPieces    = 20
	maxPicture   = 400_000
)

// Backgrounds are the colours behind a face, as the pages name them.
var Backgrounds = []string{"lilac", "blue", "mint", "lime", "yellow", "peach", "pink", "sand"}

var (
	// ErrInvalidRequest: not exactly one JSON object of the shape.
	ErrInvalidRequest = errors.New("invalid avatar body")
	// ErrNotFound: no picture of that person for this company.
	ErrNotFound = errors.New("avatar picture not found")

	faceShape  = regexp.MustCompile(`^[a-z0-9-]{1,40}$`)
	pieceShape = regexp.MustCompile(`^[A-Za-z0-9_-]{1,40}$`)
)

// Invalid names the field that is wrong and why, never its value.
type Invalid struct{ Field, Code string }

func (e *Invalid) Error() string { return "invalid avatar: " + e.Field + " " + e.Code }

// Avatar is a face as it is kept: Face, or Recipe with Picture and Version.
type Avatar struct {
	Background string
	Face       *string
	Recipe     json.RawMessage
	Picture    []byte
	Version    *string
}

// Look is what is needed to draw somebody: a face of the gallery, or the version of their picture.
type Look struct {
	Background string  `json:"background"`
	Face       *string `json:"face"`
	Version    *string `json:"version"`
}

// Person is a member with a face. Name is nil when somebody else of the company has the same: then only UserID says who
// it is, and nobody gets the face of another.
type Person struct {
	UserID uuid.UUID `json:"user_id"`
	Name   *string   `json:"name"`
	Look
}

// Mine is one's own, with the recipe to change it.
type Mine struct {
	Look
	Recipe json.RawMessage `json:"recipe"`
}

// Faces is what the pages read once: one's own (null: the initials) and those of the company.
type Faces struct {
	Mine   *Mine    `json:"mine"`
	People []Person `json:"people"`
}

// Store keeps the faces.
type Store interface {
	Mine(ctx context.Context, user uuid.UUID) (*Mine, error)
	People(ctx context.Context, company uuid.UUID) ([]Person, error)
	Picture(ctx context.Context, company, user uuid.UUID) (data []byte, version string, err error)
	Put(ctx context.Context, user uuid.UUID, avatar Avatar) error
	Delete(ctx context.Context, user uuid.UUID) error
}

// Parse reads the body of PUT: `{background, face}` or `{background, recipe, picture}`.
func Parse(raw []byte) (Avatar, error) {
	var body struct {
		Background *string         `json:"background"`
		Face       *string         `json:"face"`
		Recipe     json.RawMessage `json:"recipe"`
		Picture    *string         `json:"picture"`
	}
	if trimmed := bytes.TrimSpace(raw); len(trimmed) == 0 || trimmed[0] != '{' {
		return Avatar{}, ErrInvalidRequest
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&body); err != nil {
		return Avatar{}, ErrInvalidRequest
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) {
		return Avatar{}, ErrInvalidRequest
	}
	if body.Background == nil {
		return Avatar{}, &Invalid{"background", "required"}
	}
	if !slices.Contains(Backgrounds, *body.Background) {
		return Avatar{}, &Invalid{"background", "invalid"}
	}
	out := Avatar{Background: *body.Background}
	made := string(bytes.TrimSpace(body.Recipe))
	if made == "null" {
		made = ""
	}
	if body.Face != nil {
		if made != "" || body.Picture != nil || !faceShape.MatchString(*body.Face) {
			return Avatar{}, &Invalid{"face", "invalid"}
		}
		out.Face = body.Face
		return out, nil
	}
	if made == "" && body.Picture == nil {
		return Avatar{}, &Invalid{"face", "required"}
	}
	if made == "" {
		return Avatar{}, &Invalid{"recipe", "required"}
	}
	if !recipe([]byte(made)) {
		return Avatar{}, &Invalid{"recipe", "invalid"}
	}
	if body.Picture == nil {
		return Avatar{}, &Invalid{"picture", "required"}
	}
	picture, err := redraw(*body.Picture)
	if err != nil {
		return Avatar{}, &Invalid{"picture", "invalid"}
	}
	sum := sha256.Sum256(picture)
	version := hex.EncodeToString(sum[:8])
	out.Recipe, out.Picture, out.Version = json.RawMessage(made), picture, &version
	return out, nil
}

// recipe tells whether raw is a small flat list of pieces: names, and one word or whole number each.
func recipe(raw []byte) bool {
	var pieces map[string]json.RawMessage
	if len(raw) > maxRecipe || json.Unmarshal(raw, &pieces) != nil || len(pieces) == 0 || len(pieces) > maxPieces {
		return false
	}
	for name, value := range pieces {
		var word string
		var number int32
		if !pieceShape.MatchString(name) || string(value) == "null" {
			return false
		}
		if json.Unmarshal(value, &number) != nil && (json.Unmarshal(value, &word) != nil || !pieceShape.MatchString(word)) {
			return false
		}
	}
	return true
}

// redraw decodes the PNG of the browser and writes it again, so what is kept and served is only pixels. The size is
// checked before decoding: a small file may claim a huge picture.
func redraw(encoded string) ([]byte, error) {
	raw, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		return nil, err
	}
	config, err := png.DecodeConfig(bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	if config.Width != Side || config.Height != Side {
		return nil, errors.New("wrong size")
	}
	decoded, err := png.Decode(bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	pixels := image.NewNRGBA(image.Rect(0, 0, Side, Side))
	draw.Draw(pixels, pixels.Bounds(), decoded, decoded.Bounds().Min, draw.Src)
	var out bytes.Buffer
	if err := (&png.Encoder{CompressionLevel: png.BestCompression}).Encode(&out, pixels); err != nil {
		return nil, err
	}
	if out.Len() > maxPicture {
		return nil, errors.New("too large")
	}
	return out.Bytes(), nil
}
