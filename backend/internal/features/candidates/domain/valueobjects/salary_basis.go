package valueobjects

import (
	"errors"
	"strings"
)

var ErrInvalidSalaryBasis = errors.New("invalid salary basis")

type SalaryBasis int

const (
	UnknownSalaryBasis SalaryBasis = iota
	NetSalary
	GrossSalary
)

func (s SalaryBasis) String() string {
	switch s {
	case NetSalary:
		return "net"
	case GrossSalary:
		return "gross"
	default:
		return "unknown_salary_basis"
	}
}

func ParseSalaryBasis(raw string) (SalaryBasis, error) {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "net":
		return NetSalary, nil
	case "gross":
		return GrossSalary, nil
	default:
		return UnknownSalaryBasis, ErrInvalidSalaryBasis
	}
}
