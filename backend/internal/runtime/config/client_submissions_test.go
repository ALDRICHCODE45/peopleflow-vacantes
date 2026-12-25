package config

import (
	"strings"
	"testing"
)

func TestLoadClientSubmissionsSwitch(t *testing.T) {
	tests := []struct {
		name    string
		value   string
		want    ClientSubmissionsSwitch
		enabled bool
		invalid bool
	}{
		{name: "default off", value: "", want: ClientSubmissionsOff},
		{name: "off", value: "off", want: ClientSubmissionsOff},
		{name: "on", value: "on", want: ClientSubmissionsOn, enabled: true},
		{name: "upper case", value: "ON", invalid: true},
		{name: "padded", value: " on ", invalid: true},
		{name: "unknown", value: "true", invalid: true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got, err := LoadClientSubmissionsSwitch(func(k string) string {
				if k == EnvClientSubmissionsEnabled {
					return tc.value
				}
				return ""
			})
			if (err != nil) != tc.invalid {
				t.Fatalf("got=%v err=%v", got, err)
			}
			if err != nil {
				if tc.value != "" && strings.Contains(err.Error(), "\""+tc.value+"\"") {
					t.Fatalf("environment value leaked: %v", err)
				}
				return
			}
			if got != tc.want {
				t.Errorf("want %q, got %q", tc.want, got)
			}
			if got.Enabled() != tc.enabled {
				t.Errorf("Enabled() want %v, got %v", tc.enabled, got.Enabled())
			}
		})
	}
	if _, err := LoadClientSubmissionsSwitch(nil); err == nil {
		t.Error("nil getenv must fail")
	}
}
