package domain

import (
	"errors"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/identity/domain/valueobjects"
	"github.com/google/uuid"
)

type Client struct {
	ID             uuid.UUID
	Kind           string
	Name           string
	ActiveContacts int64
}

type Contact struct {
	ID         uuid.UUID
	ClientID   uuid.UUID
	FullName   string
	Email      string
	Phone      *string
	CanDecide  bool
	DisabledAt *time.Time
	CreatedAt  time.Time
	// Delivery is only read with the list.
	Delivery *Delivery
}

// Delivery is what happened with the emails to a contact.
type Delivery struct {
	Bounced, RemindersOff bool
}

type CreateContactInput struct {
	FullName  string
	Email     string
	Phone     *string
	CanDecide bool
}

type UpdateContactInput struct {
	FullName  string
	Phone     *string
	CanDecide bool
}

var (
	ErrNotFound         = errors.New("not found")
	ErrForbidden        = errors.New("forbidden")
	ErrUnauthenticated  = errors.New("user is not active")
	ErrCompanyInactive  = errors.New("company was deleted")
	ErrCompanyNotActive = errors.New("company is not active")
	ErrContactDisabled  = errors.New("contact is disabled")
	ErrEmailDuplicate   = errors.New("email already active on this client")
)

type FieldError struct {
	Field string
	Code  string
}

type ValidationError struct {
	Fields []FieldError
}

func (e *ValidationError) Error() string { return "validation error" }

func hasControlChars(s string) bool {
	for _, r := range s {
		if unicode.IsControl(r) {
			return true
		}
	}
	return false
}

func NormalizeName(name string) string {
	return collapseSpaces(strings.TrimSpace(name))
}

func collapseSpaces(s string) string {
	var b strings.Builder
	prevSpace := false
	for _, r := range s {
		if unicode.IsSpace(r) {
			if !prevSpace {
				b.WriteRune(' ')
			}
			prevSpace = true
		} else {
			b.WriteRune(r)
			prevSpace = false
		}
	}
	return b.String()
}

func validateName(name string) *FieldError {
	if name == "" {
		return &FieldError{"full_name", "required"}
	}
	if utf8.RuneCountInString(name) > 120 {
		return &FieldError{"full_name", "too_long"}
	}
	if hasControlChars(name) {
		return &FieldError{"full_name", "invalid"}
	}
	return nil
}

func NormalizeEmail(email string) string {
	return strings.ToLower(strings.TrimSpace(email))
}

func validateEmail(email string) *FieldError {
	if email == "" {
		return &FieldError{"email", "required"}
	}
	if utf8.RuneCountInString(email) > 320 {
		return &FieldError{"email", "too_long"}
	}
	// The address goes into mail headers, so it must be one plain address: a display name or a second address is refused.
	parsed, err := valueobjects.NewEmail(email)
	if err != nil || parsed.Value() != NormalizeEmail(email) || hasControlChars(email) {
		return &FieldError{"email", "invalid"}
	}
	return nil
}

func NormalizePhone(phone *string) *string {
	if phone == nil {
		return nil
	}
	p := strings.TrimSpace(*phone)
	return &p
}

func validatePhone(phone *string) *FieldError {
	if phone == nil {
		return nil
	}
	if *phone == "" {
		return &FieldError{"phone", "required"}
	}
	if utf8.RuneCountInString(*phone) > 30 {
		return &FieldError{"phone", "too_long"}
	}
	if hasControlChars(*phone) {
		return &FieldError{"phone", "invalid"}
	}
	return nil
}

func ValidateCreateContact(input *CreateContactInput) error {
	input.FullName = NormalizeName(input.FullName)
	input.Email = strings.TrimSpace(input.Email)
	input.Phone = NormalizePhone(input.Phone)

	var errs []FieldError
	if fe := validateName(input.FullName); fe != nil {
		errs = append(errs, *fe)
	}
	if fe := validateEmail(input.Email); fe != nil {
		errs = append(errs, *fe)
	}
	if fe := validatePhone(input.Phone); fe != nil {
		errs = append(errs, *fe)
	}
	if len(errs) > 0 {
		return &ValidationError{Fields: errs}
	}
	return nil
}

func ValidateUpdateContact(input *UpdateContactInput) error {
	input.FullName = NormalizeName(input.FullName)
	input.Phone = NormalizePhone(input.Phone)

	var errs []FieldError
	if fe := validateName(input.FullName); fe != nil {
		errs = append(errs, *fe)
	}
	if fe := validatePhone(input.Phone); fe != nil {
		errs = append(errs, *fe)
	}
	if len(errs) > 0 {
		return &ValidationError{Fields: errs}
	}
	return nil
}
