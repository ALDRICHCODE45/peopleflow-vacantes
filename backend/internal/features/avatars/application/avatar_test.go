package application

import (
	"bytes"
	"encoding/base64"
	"errors"
	"image"
	"image/color"
	"image/png"
	"strings"
	"testing"
)

func drawn(t *testing.T, w, h int) []byte {
	t.Helper()
	img := image.NewNRGBA(image.Rect(0, 0, w, h))
	img.Set(3, 4, color.NRGBA{R: 200, G: 90, B: 40, A: 128})
	var out bytes.Buffer
	if err := png.Encode(&out, img); err != nil {
		t.Fatal(err)
	}
	return out.Bytes()
}

func made(picture []byte) string {
	return `{"background":"mint","recipe":{"t":"tM","tone":4},"picture":"` + base64.StdEncoding.EncodeToString(picture) + `"}`
}

func TestParse_GalleryFace(t *testing.T) {
	a, err := Parse([]byte(`{"background":"peach","face":"s-moss-capybara"}`))
	if err != nil || a.Background != "peach" || a.Face == nil || *a.Face != "s-moss-capybara" || a.Recipe != nil || a.Picture != nil || a.Version != nil {
		t.Fatalf("avatar = %+v, err = %v", a, err)
	}
}

func TestParse_MadePictureIsWrittenAgain(t *testing.T) {
	// Whatever hides after the picture never reaches the store.
	sent := append(drawn(t, Side, Side), []byte("<script>alert(1)</script>")...)
	a, err := Parse([]byte(made(sent)))
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(a.Picture, []byte("script")) || a.Face != nil || string(a.Recipe) != `{"t":"tM","tone":4}` || a.Version == nil || len(*a.Version) != 16 {
		t.Fatalf("avatar = face %v recipe %s version %v", a.Face, a.Recipe, a.Version)
	}
	img, err := png.Decode(bytes.NewReader(a.Picture))
	if err != nil {
		t.Fatal(err)
	}
	if got := color.NRGBAModel.Convert(img.At(3, 4)); got != (color.NRGBA{R: 200, G: 90, B: 40, A: 128}) {
		t.Fatalf("pixel = %v", got)
	}
	again, err := Parse([]byte(made(sent)))
	if err != nil || *again.Version != *a.Version {
		t.Fatalf("the same picture has another version: %v", err)
	}
}

func TestParse_Refuses(t *testing.T) {
	good := base64.StdEncoding.EncodeToString(drawn(t, Side, Side))
	for name, c := range map[string]struct{ body, field, code string }{
		"no background":       {`{"face":"p001"}`, "background", "required"},
		"unknown background":  {`{"background":"#fff","face":"p001"}`, "background", "invalid"},
		"nothing chosen":      {`{"background":"mint"}`, "face", "required"},
		"a path as a face":    {`{"background":"mint","face":"../../logo"}`, "face", "invalid"},
		"both kinds":          {`{"background":"mint","face":"p001","recipe":{"t":"tM"}}`, "face", "invalid"},
		"picture, no recipe":  {`{"background":"mint","picture":"` + good + `"}`, "recipe", "required"},
		"recipe, no picture":  {`{"background":"mint","recipe":{"t":"tM"}}`, "picture", "required"},
		"empty recipe":        {`{"background":"mint","recipe":{},"picture":"` + good + `"}`, "recipe", "invalid"},
		"nested recipe":       {`{"background":"mint","recipe":{"t":{"a":1}},"picture":"` + good + `"}`, "recipe", "invalid"},
		"null piece":          {`{"background":"mint","recipe":{"t":null},"picture":"` + good + `"}`, "recipe", "invalid"},
		"text in the recipe":  {`{"background":"mint","recipe":{"t":"Hola a todos"},"picture":"` + good + `"}`, "recipe", "invalid"},
		"endless recipe":      {`{"background":"mint","recipe":{"t":"tM"` + strings.Repeat(" ", maxRecipe) + `},"picture":"` + good + `"}`, "recipe", "invalid"},
		"recipe not a list":   {`{"background":"mint","recipe":["tM"],"picture":"` + good + `"}`, "recipe", "invalid"},
		"picture of nothing":  {`{"background":"mint","recipe":{"t":"tM"},"picture":""}`, "picture", "invalid"},
		"not a picture":       {`{"background":"mint","recipe":{"t":"tM"},"picture":"PHN2Zz48L3N2Zz4="}`, "picture", "invalid"},
		"huge picture":        {made(drawn(t, 4000, 4000)), "picture", "invalid"},
		"picture not squared": {made(drawn(t, Side, Side-1)), "picture", "invalid"},
		"half a picture":      {made(drawn(t, Side, Side)[:60]), "picture", "invalid"},
	} {
		_, err := Parse([]byte(c.body))
		var invalid *Invalid
		if !errors.As(err, &invalid) || invalid.Field != c.field || invalid.Code != c.code {
			t.Errorf("%s: err = %v, want %s %s", name, err, c.field, c.code)
		}
	}
	for _, body := range []string{``, `null`, `[]`, `{`, `{"background":"mint","face":"p001"} {}`, `{"background":"mint","face":"p001","user_id":"x"}`, `{"background":1,"face":"p001"}`} {
		if _, err := Parse([]byte(body)); !errors.Is(err, ErrInvalidRequest) {
			t.Errorf("%q: err = %v", body, err)
		}
	}
}
