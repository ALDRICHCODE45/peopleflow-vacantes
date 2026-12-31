//go:build integration

package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"net/http"
	"strings"
	"testing"
)

const avatarsPath, avatarPath = "/v2/me/company/avatars", "/v2/me/company/avatar"

func (w *notifWorld) dropAvatar(t *testing.T, u notifUser) int {
	t.Helper()
	req, err := http.NewRequest(http.MethodDelete, w.server.URL+avatarPath, nil)
	if err != nil {
		t.Fatal(err)
	}
	if u.sub != "" {
		req.Header.Set("Authorization", "Bearer "+w.signer.validToken(t, u.sub))
	}
	resp, err := w.server.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	_ = resp.Body.Close()
	return resp.StatusCode
}

func avatarPNG(t *testing.T, c color.Color) string {
	t.Helper()
	img := image.NewNRGBA(image.Rect(0, 0, 256, 256))
	img.Set(1, 1, c)
	var out bytes.Buffer
	if err := png.Encode(&out, img); err != nil {
		t.Fatal(err)
	}
	return base64.StdEncoding.EncodeToString(out.Bytes())
}

func TestAvatars_EachOneChoosesTheirsAndTheTeamSeesIt(t *testing.T) {
	w := newNotifWorld(t)
	for _, u := range []notifUser{w.owner, w.recruiter, w.stakeholder} {
		if r := w.get(t, u, avatarsPath); r.status != 200 || strings.TrimSpace(string(r.body)) != `{"mine":null,"people":[]}` {
			t.Fatalf("before anybody chooses: %d %s", r.status, r.body)
		}
	}
	if r := w.put(t, w.recruiter, avatarPath, `{"background":"peach","face":"p012"}`); r.status != 200 {
		t.Fatalf("put = %d %s", r.status, r.body)
	} else {
		notifJSONEqual(t, r.body, `{"background":"peach","face":"p012","version":null,"recipe":null}`)
	}
	rita := `{"user_id":"` + w.recruiter.id.String() + `","name":"Rita Recruiter","background":"peach","face":"p012","version":null}`
	notifJSONEqual(t, w.get(t, w.owner, avatarsPath).body, `{"mine":null,"people":[`+rita+`]}`)
	notifJSONEqual(t, w.get(t, w.recruiter, avatarsPath).body, `{"mine":{"background":"peach","face":"p012","version":null,"recipe":null},"people":[`+rita+`]}`)
	// Another company, and who only follows vacancies, never learn who works here.
	for _, u := range []notifUser{w.outsider, w.stakeholder} {
		notifJSONEqual(t, w.get(t, u, avatarsPath).body, `{"mine":null,"people":[]}`)
	}
	if r := w.get(t, w.owner, avatarsPath+"/"+w.recruiter.id.String()+"/picture"); r.status != 404 {
		t.Fatalf("a face of the gallery has no picture here: %d", r.status)
	}

	// A stakeholder chooses too; the team sees it.
	if r := w.put(t, w.stakeholder, avatarPath, `{"background":"sand","face":"s-moon-cat"}`); r.status != 200 {
		t.Fatalf("stakeholder put = %d %s", r.status, r.body)
	}
	if r := w.get(t, w.owner, avatarsPath); !strings.Contains(string(r.body), "Sara Stake") {
		t.Fatalf("people = %s", r.body)
	}

	// Two people with the same name: the name alone no longer gives the face of either.
	w.exec(t, `UPDATE users SET full_name='rita recruiter ' WHERE id=$1`, w.colleague.id)
	notifJSONEqual(t, w.get(t, w.colleague, avatarsPath).body, `{"mine":null,"people":[`+strings.Replace(rita, `"Rita Recruiter"`, `null`, 1)+`,{"user_id":"`+w.stakeholder.id.String()+`","name":"Sara Stake","background":"sand","face":"s-moon-cat","version":null}]}`)

	// Whoever leaves takes their face with them.
	w.exec(t, `DELETE FROM company_members WHERE user_id=$1`, w.recruiter.id)
	if r := w.get(t, w.owner, avatarsPath); strings.Contains(string(r.body), "Rita") {
		t.Fatalf("somebody who left is still here: %s", r.body)
	}
}

func TestAvatars_AMadeOneIsKeptChangedAndRemoved(t *testing.T) {
	w := newNotifWorld(t)
	put := func(c color.Color) string {
		t.Helper()
		r := w.put(t, w.recruiter, avatarPath, `{"background":"blue","recipe":{"t":"tM","tone":4},"picture":"`+avatarPNG(t, c)+`"}`)
		var mine struct {
			Version string          `json:"version"`
			Recipe  json.RawMessage `json:"recipe"`
		}
		if r.status != 200 || json.Unmarshal(r.body, &mine) != nil || len(mine.Version) != 16 {
			t.Fatalf("put = %d %s", r.status, r.body)
		}
		notifJSONEqual(t, mine.Recipe, `{"t":"tM","tone":4}`)
		return mine.Version
	}
	picture := avatarsPath + "/" + w.recruiter.id.String() + "/picture"
	first := put(color.NRGBA{R: 255, A: 255})
	r := w.get(t, w.colleague, picture)
	if r.status != 200 || r.header.Get("Content-Type") != "image/png" || r.header.Get("X-Content-Type-Options") != "nosniff" || r.header.Get("ETag") != `"`+first+`"` {
		t.Fatalf("picture = %d %v", r.status, r.header)
	}
	if img, err := png.Decode(bytes.NewReader(r.body)); err != nil || color.NRGBAModel.Convert(img.At(1, 1)) != (color.NRGBA{R: 255, A: 255}) {
		t.Fatalf("not the picture that was sent: %v", err)
	}
	if second := put(color.NRGBA{G: 255, A: 255}); second == first {
		t.Fatal("another picture must have another version")
	}
	for who, u := range map[string]notifUser{"another company": w.outsider, "stakeholder": w.stakeholder} {
		if r := w.get(t, u, picture); r.status != 404 {
			t.Fatalf("%s reads the picture: %d", who, r.status)
		}
	}
	if r := w.get(t, w.owner, avatarsPath+"/no-es-un-id/picture"); r.status != 404 {
		t.Fatalf("odd id = %d", r.status)
	}

	// What is refused leaves the one before as it was.
	before := w.get(t, w.recruiter, avatarsPath).body
	for body, status := range map[string]int{
		`{"background":"blue","recipe":{"t":"tM"},"picture":"nada"}`: 400,
		`{"background":"blue","face":"../x"}`:                        400,
		`[]`:                                                         400,
		`{"background":"blue","face":"p001","x":"` + strings.Repeat("a", 600<<10) + `"}`: 413,
	} {
		if r := w.put(t, w.recruiter, avatarPath, body); r.status != status {
			t.Fatalf("%.60s = %d %s, want %d", body, r.status, r.body, status)
		}
	}
	notifJSONEqual(t, w.get(t, w.recruiter, avatarsPath).body, string(before))

	// From a made one to one of the gallery: nothing of the first stays.
	if r := w.put(t, w.recruiter, avatarPath, `{"background":"lime","face":"p003"}`); r.status != 200 {
		t.Fatalf("to the gallery = %d %s", r.status, r.body)
	}
	if r := w.get(t, w.recruiter, picture); r.status != 404 {
		t.Fatalf("the old picture is still served: %d", r.status)
	}
	for i := range 2 {
		if got := w.dropAvatar(t, w.recruiter); got != 204 {
			t.Fatalf("delete %d = %d", i, got)
		}
	}
	notifJSONEqual(t, w.get(t, w.recruiter, avatarsPath).body, `{"mine":null,"people":[]}`)
	var left int
	if err := w.pool.QueryRow(context.Background(), `SELECT count(*) FROM user_avatars`).Scan(&left); err != nil || left != 0 {
		t.Fatalf("rows = %d %v", left, err)
	}
}

func TestAvatars_NeverForCandidatesNorWithoutSession(t *testing.T) {
	w := newNotifWorld(t)
	for who, c := range map[string]struct {
		u    notifUser
		want int
	}{"candidate": {w.candidate, 403}, "nobody": {notifUser{}, 401}} {
		if r := w.get(t, c.u, avatarsPath); r.status != c.want {
			t.Errorf("%s list = %d", who, r.status)
		}
		if r := w.put(t, c.u, avatarPath, `{"background":"lime","face":"p003"}`); r.status != c.want {
			t.Errorf("%s put = %d", who, r.status)
		}
		if got := w.dropAvatar(t, c.u); got != c.want {
			t.Errorf("%s delete = %d", who, got)
		}
	}
	var rows int
	if err := w.pool.QueryRow(context.Background(), `SELECT count(*) FROM user_avatars`).Scan(&rows); err != nil || rows != 0 {
		t.Fatalf("rows = %d %v", rows, err)
	}
}
