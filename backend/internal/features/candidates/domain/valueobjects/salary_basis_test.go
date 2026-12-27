package valueobjects

import (
	"errors"
	"testing"
)

func TestParseSalaryBasis(t *testing.T) {
	for _, tc := range []struct {
		input string
		want  SalaryBasis
	}{
		{"net", NetSalary},
		{"gross", GrossSalary},
		{"Net", NetSalary},
		{"GROSS", GrossSalary},
		{" net ", NetSalary},
	} {
		got, err := ParseSalaryBasis(tc.input)
		if err != nil {
			t.Errorf("ParseSalaryBasis(%q) error: %v", tc.input, err)
		}
		if got != tc.want {
			t.Errorf("ParseSalaryBasis(%q) = %v, want %v", tc.input, got, tc.want)
		}
	}
	for _, bad := range []string{"", "neto", "bruto", "before_taxes"} {
		_, err := ParseSalaryBasis(bad)
		if !errors.Is(err, ErrInvalidSalaryBasis) {
			t.Errorf("ParseSalaryBasis(%q) = %v, want ErrInvalidSalaryBasis", bad, err)
		}
	}
}

func TestSalaryBasisString(t *testing.T) {
	if NetSalary.String() != "net" {
		t.Error("NetSalary.String() != net")
	}
	if GrossSalary.String() != "gross" {
		t.Error("GrossSalary.String() != gross")
	}
}
