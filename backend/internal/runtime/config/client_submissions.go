package config

import "errors"

const EnvClientSubmissionsEnabled = "CLIENT_SUBMISSIONS_ENABLED"

type ClientSubmissionsSwitch string

const (
	ClientSubmissionsOff ClientSubmissionsSwitch = "off"
	ClientSubmissionsOn  ClientSubmissionsSwitch = "on"
)

func (s ClientSubmissionsSwitch) Enabled() bool { return s == ClientSubmissionsOn }

func LoadClientSubmissionsSwitch(getenv func(string) string) (ClientSubmissionsSwitch, error) {
	if getenv == nil {
		return "", errors.New("client submissions configuration lookup required")
	}
	switch v := getenv(EnvClientSubmissionsEnabled); v {
	case "", "off":
		return ClientSubmissionsOff, nil
	case "on":
		return ClientSubmissionsOn, nil
	default:
		return "", errors.New("CLIENT_SUBMISSIONS_ENABLED must be on or off")
	}
}
