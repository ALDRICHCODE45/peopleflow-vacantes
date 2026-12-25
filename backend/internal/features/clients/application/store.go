package application

import (
	"context"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/clients/domain"
	"github.com/google/uuid"
)

type ListClientsRequest struct {
	Limit        int
	AfterNameKey *string
	AfterID      *uuid.UUID
}

type ClientPage struct {
	Items      []domain.Client
	NextCursor string
}

type CursorDecoder func(token string) (*string, *uuid.UUID, error)

type Store interface {
	ListClients(ctx context.Context, companyID uuid.UUID, req ListClientsRequest) (ClientPage, error)
	GetClient(ctx context.Context, companyID, requesterID uuid.UUID) (domain.Client, error)
	ListContacts(ctx context.Context, companyID, clientID uuid.UUID) ([]domain.Contact, error)
	CreateContact(ctx context.Context, companyID, clientID, actorID uuid.UUID, input domain.CreateContactInput) (domain.Contact, error)
	UpdateContact(ctx context.Context, companyID, clientID, contactID, actorID uuid.UUID, input domain.UpdateContactInput) (domain.Contact, error)
	DisableContact(ctx context.Context, companyID, clientID, contactID, actorID uuid.UUID) error
}
