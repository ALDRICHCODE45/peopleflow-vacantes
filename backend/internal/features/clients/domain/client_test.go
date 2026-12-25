package domain

import (
	"testing"
)

func TestNormalizeName(t *testing.T) {
	tests := []struct {
		input string
		want  string
	}{
		{"  Ana  Pérez  ", "Ana Pérez"},
		{"Single", "Single"},
		{"\t tab \n newline ", "tab newline"},
	}
	for _, tc := range tests {
		got := NormalizeName(tc.input)
		if got != tc.want {
			t.Errorf("NormalizeName(%q) = %q, want %q", tc.input, got, tc.want)
		}
	}
}

func TestNormalizeEmail(t *testing.T) {
	tests := []struct {
		input string
		want  string
	}{
		{"  Ana@Example.COM  ", "ana@example.com"},
		{"user@test.org", "user@test.org"},
	}
	for _, tc := range tests {
		got := NormalizeEmail(tc.input)
		if got != tc.want {
			t.Errorf("NormalizeEmail(%q) = %q, want %q", tc.input, got, tc.want)
		}
	}
}

func TestValidateCreateContact(t *testing.T) {
	phone := "+52 555 1234567"
	tests := []struct {
		name    string
		input   CreateContactInput
		wantErr bool
		fields  []string
	}{
		{"valid", CreateContactInput{FullName: "Ana", Email: "ana@test.com", Phone: &phone, CanDecide: true}, false, nil},
		{"valid no phone", CreateContactInput{FullName: "Ana", Email: "ana@test.com", CanDecide: true}, false, nil},
		{"empty name", CreateContactInput{FullName: "", Email: "ana@test.com"}, true, []string{"full_name"}},
		{"empty email", CreateContactInput{FullName: "Ana", Email: ""}, true, []string{"email"}},
		{"email no @", CreateContactInput{FullName: "Ana", Email: "nope"}, true, []string{"email"}},
		{"email with space", CreateContactInput{FullName: "Ana", Email: "ana @test.com"}, true, []string{"email"}},
		{"email with newline", CreateContactInput{FullName: "Ana", Email: "ana\n@test.com"}, true, []string{"email"}},
		{"two addresses", CreateContactInput{FullName: "Ana", Email: "a@test.com,b@test.com"}, true, []string{"email"}},
		{"display name", CreateContactInput{FullName: "Ana", Email: "Ana <ana@test.com>"}, true, []string{"email"}},
		{"domain without dot", CreateContactInput{FullName: "Ana", Email: "ana@localhost"}, true, []string{"email"}},
		{"name with control char", CreateContactInput{FullName: "Ana\x00", Email: "a@b.c"}, true, []string{"full_name"}},
		{"phone with control char", CreateContactInput{FullName: "Ana", Email: "a@b.c", Phone: strPtr("123\x07")}, true, []string{"phone"}},
		{"both bad", CreateContactInput{FullName: "", Email: ""}, true, []string{"full_name", "email"}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := ValidateCreateContact(&tc.input)
			if (err != nil) != tc.wantErr {
				t.Fatalf("err = %v, wantErr = %v", err, tc.wantErr)
			}
			if tc.wantErr {
				ve, ok := err.(*ValidationError)
				if !ok {
					t.Fatalf("expected *ValidationError, got %T", err)
				}
				gotFields := make(map[string]bool)
				for _, f := range ve.Fields {
					gotFields[f.Field] = true
				}
				for _, want := range tc.fields {
					if !gotFields[want] {
						t.Errorf("missing field %q in validation error", want)
					}
				}
			}
		})
	}
}

func TestValidateUpdateContact(t *testing.T) {
	tests := []struct {
		name    string
		input   UpdateContactInput
		wantErr bool
	}{
		{"valid", UpdateContactInput{FullName: "Ana", CanDecide: true}, false},
		{"empty name", UpdateContactInput{FullName: "", CanDecide: true}, true},
		{"name control char", UpdateContactInput{FullName: "A\x01na", CanDecide: true}, true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := ValidateUpdateContact(&tc.input)
			if (err != nil) != tc.wantErr {
				t.Fatalf("err = %v, wantErr = %v", err, tc.wantErr)
			}
		})
	}
}

func strPtr(s string) *string { return &s }
