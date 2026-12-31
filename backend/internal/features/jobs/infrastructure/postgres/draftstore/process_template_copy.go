package draftstore

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"slices"
	"time"

	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/businesscalendar"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/deliveryconfig"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/pipelineconfig"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/processtemplate"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// The copy that a vacancy receives of a template (process-templates-v1 §4).

// TemplateOrigin is what a vacancy started from. The name is the one it had then.
type TemplateOrigin struct {
	ID      *uuid.UUID `json:"id"`
	Version *int64     `json:"version"`
	Name    string     `json:"name"`
}

// VacancyTemplate is how a vacancy is worked. Template is null in one from before templates existed.
type VacancyTemplate struct {
	Template  *TemplateOrigin          `json:"template"`
	Settings  processtemplate.Settings `json:"settings"`
	CanChange bool                     `json:"can_change"`
	// Version is that of its settings, to adjust them. 0 in a vacancy from before templates.
	Version     int64                        `json:"version"`
	Automations []processtemplate.Automation `json:"automations"`
}

// WithPsychometricDefault supplies the profile of a vacancy that nobody configured: its document belongs to another feature.
func (s *Store) WithPsychometricDefault(document func() ([]byte, error)) *Store {
	s.psychometricDefault = document
	return s
}

func (s *Store) VacancyTemplate(ctx context.Context, company, actor, id uuid.UUID) (VacancyTemplate, error) {
	var out VacancyTemplate
	err := s.withinDraft(ctx, company, actor, id, false, func(tx pgx.Tx) error {
		var err error
		out, err = describeVacancyTemplate(ctx, tx, id)
		return err
	})
	return out, err
}

// AdjustAutomation turns on or off what a vacancy does by itself, or changes its mode (automations-v1 §3). It counts for
// what happens from then on.
func (s *Store) AdjustAutomation(ctx context.Context, company, actor, id, stage uuid.UUID, kind string, version int64, enabled bool, mode string) (VacancyTemplate, error) {
	var out VacancyTemplate
	err := s.withinDraft(ctx, company, actor, id, true, func(tx pgx.Tx) error {
		if err := requireActiveProcess(ctx, tx, id); err != nil {
			return err
		}
		if err := requireProcessEditor(ctx, tx, company, actor, id); err != nil {
			return err
		}
		before, err := describeVacancyTemplate(ctx, tx, id)
		if err != nil {
			return err
		}
		// Not by its settings: the column may be gone and still be there.
		if !slices.ContainsFunc(before.Automations, func(a processtemplate.Automation) bool { return a.StageID == stage.String() && a.Kind == kind }) {
			return processtemplate.ErrNoAutomation
		}
		if before.Version != version {
			out = before
			return processtemplate.ErrSettingsChanged
		}
		next, err := before.Settings.Adjust(stage.String(), kind, enabled, mode)
		if err != nil {
			return err
		}
		if reflect.DeepEqual(next, before.Settings) {
			out = before
			return nil
		}
		settings, err := json.Marshal(next)
		if err != nil {
			return fmt.Errorf("encode vacancy settings: %w", err)
		}
		if _, err := tx.Exec(ctx, `UPDATE job_draft_process_settings SET version=version+1,settings=$2 WHERE draft_id=$1`, id, settings); err != nil {
			return fmt.Errorf("adjust vacancy automation: %w", err)
		}
		if err := s.audit.Append(ctx, tx, audit.AuditEvent{ID: uuid.Must(uuid.NewV7()), ActorType: audit.ActorTypeUser, ActorID: &actor, EventType: audit.EventVacancyAutomationAdjusted, EntityType: audit.EntityJobDraft, EntityID: id,
			CompanyID: &company, VacancyID: &id, StructuredMetadata: map[string]any{"stage_id": stage.String(), "kind": kind, "enabled": enabled}}); err != nil {
			return fmt.Errorf("audit vacancy automation: %w", err)
		}
		out, err = describeVacancyTemplate(ctx, tx, id)
		return err
	})
	return out, err
}

// ChangeVacancyTemplate starts a vacancy again from another template, while it is a draft. The whole configuration is
// replaced; what the psychometric test evaluates stays, because it belongs to the position.
func (s *Store) ChangeVacancyTemplate(ctx context.Context, company, actor, id, template uuid.UUID) (VacancyTemplate, error) {
	var out VacancyTemplate
	err := s.withinDraft(ctx, company, actor, id, true, func(tx pgx.Tx) error {
		before, err := readVacancyTemplate(ctx, tx, id)
		if err != nil {
			return err
		}
		if !before.CanChange {
			return processtemplate.ErrPublished
		}
		if err := requireProcessEditor(ctx, tx, company, actor, id); err != nil {
			return err
		}
		origin, definition, err := chosenTemplate(ctx, tx, company, template)
		if err != nil {
			return err
		}
		if err := s.writeTemplateCopy(ctx, tx, id, origin, definition); err != nil {
			return err
		}
		if err := s.audit.Append(ctx, tx, audit.AuditEvent{ID: uuid.Must(uuid.NewV7()), ActorType: audit.ActorTypeUser, ActorID: &actor, EventType: audit.EventProcessTemplateAssigned, EntityType: audit.EntityJobDraft, EntityID: id,
			CompanyID: &company, VacancyID: &id, StructuredMetadata: map[string]any{"template_id": template.String()}}); err != nil {
			return fmt.Errorf("audit vacancy template: %w", err)
		}
		out, err = describeVacancyTemplate(ctx, tx, id)
		return err
	})
	return out, err
}

// describeVacancyTemplate adds what the vacancy does by itself, that depends on the rest of its configuration.
func describeVacancyTemplate(ctx context.Context, tx pgx.Tx, id uuid.UUID) (VacancyTemplate, error) {
	out, err := readVacancyTemplate(ctx, tx, id)
	if err != nil {
		return out, err
	}
	v, _, err := readWorkedVacancy(ctx, tx, id)
	if err != nil {
		return out, err
	}
	v.Settings = out.Settings
	out.Automations = processtemplate.Automations(v)
	return out, nil
}

// AsTemplate is how a vacancy is worked, as the definition of a template.
func (s *Store) AsTemplate(ctx context.Context, company, actor, id uuid.UUID) (processtemplate.Definition, error) {
	var out processtemplate.Definition
	err := s.withinDraft(ctx, company, actor, id, false, func(tx pgx.Tx) error {
		v, err := readWholeVacancy(ctx, tx, id)
		if err != nil {
			return err
		}
		out = processtemplate.From(v)
		return nil
	})
	return out, err
}

// readWholeVacancy is everything a definition says of a vacancy, with its settings and its delivery.
func readWholeVacancy(ctx context.Context, tx pgx.Tx, id uuid.UUID) (processtemplate.Vacancy, error) {
	v, created, err := readWorkedVacancy(ctx, tx, id)
	if err != nil {
		return v, err
	}
	delivery, _, err := readDelivery(ctx, tx, id)
	if err != nil {
		return v, err
	}
	v.Cutoff = delivery.CutoffStageID
	if delivery.TargetQuantity != nil && delivery.CommitmentDate != nil {
		candidates := int(*delivery.TargetQuantity)
		until, err := time.Parse(time.DateOnly, *delivery.CommitmentDate)
		if err != nil {
			return v, fmt.Errorf("decode commitment date: %w", err)
		}
		from, err := deliveryDay(created)
		if err != nil {
			return v, err
		}
		v.Candidates = &candidates
		for day := from.AddDate(0, 0, 1); !day.After(until); day = day.AddDate(0, 0, 1) {
			if businesscalendar.IsBusinessDay(day) {
				v.BusinessDays++
			}
		}
	}
	current, err := readVacancyTemplate(ctx, tx, id)
	v.Settings = current.Settings
	return v, err
}

// readWorkedVacancy is what a vacancy has configured of its columns, without its settings nor its delivery.
func readWorkedVacancy(ctx context.Context, tx pgx.Tx, id uuid.UUID) (processtemplate.Vacancy, time.Time, error) {
	var v processtemplate.Vacancy
	var created time.Time
	var err error
	if v.Pipeline, _, err = readPipeline(ctx, tx, id); err != nil {
		return v, created, err
	}
	if v.Substates, _, err = readSubstates(ctx, tx, id); err != nil {
		return v, created, err
	}
	if v.Checklist, _, err = readChecklist(ctx, tx, id); err != nil {
		return v, created, err
	}
	if v.Questions, _, err = readQuestions(ctx, tx, id); err != nil {
		return v, created, err
	}
	var autoSend []byte
	if err := tx.QueryRow(ctx, `SELECT created_at,COALESCE((SELECT profile->'auto_send_stage_ids' FROM job_draft_psychometric_profiles WHERE draft_id=$1),'[]') FROM job_drafts WHERE id=$1`, id).Scan(&created, &autoSend); err != nil {
		return v, created, fmt.Errorf("read psychometric columns: %w", err)
	}
	if err := json.Unmarshal(autoSend, &v.AutoSend); err != nil {
		return v, created, fmt.Errorf("decode psychometric columns: %w", err)
	}
	return v, created, nil
}

func (s *Store) withinDraft(ctx context.Context, company, actor, id uuid.UUID, lock bool, fn func(pgx.Tx) error) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin vacancy template: %w", err)
	}
	defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }()
	if err := s.authorizePipeline(ctx, tx, company, actor, id, lock); err != nil {
		return err
	}
	if err := fn(tx); err != nil {
		return err
	}
	if !lock {
		return nil
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit vacancy template: %w", err)
	}
	return nil
}

func readVacancyTemplate(ctx context.Context, tx pgx.Tx, id uuid.UUID) (VacancyTemplate, error) {
	out := VacancyTemplate{Settings: processtemplate.DefaultSettings()}
	// Published once is published for ever: a closed vacancy keeps its process.
	if err := tx.QueryRow(ctx, `SELECT NOT EXISTS (SELECT 1 FROM vacancy_processes WHERE id=$1)`, id).Scan(&out.CanChange); err != nil {
		return out, fmt.Errorf("read vacancy state: %w", err)
	}
	var raw []byte
	var origin TemplateOrigin
	var name *string
	err := tx.QueryRow(ctx, `SELECT settings,version,template_id,template_version,template_name FROM job_draft_process_settings WHERE draft_id=$1`, id).Scan(&raw, &out.Version, &origin.ID, &origin.Version, &name)
	if errors.Is(err, pgx.ErrNoRows) {
		return out, nil
	}
	if err != nil {
		return out, fmt.Errorf("read vacancy template: %w", err)
	}
	if err := json.Unmarshal(raw, &out.Settings); err != nil {
		return out, fmt.Errorf("decode vacancy settings: %w", err)
	}
	if name != nil {
		origin.Name = *name
		out.Template = &origin
	}
	return out, nil
}

// startingTemplate is T5: chosen by hand, else the client's, else the company's, else «Directo». It locks nothing of the
// company, because it runs every time a vacancy is created.
func startingTemplate(ctx context.Context, tx pgx.Tx, company uuid.UUID, client, chosen *uuid.UUID) (TemplateOrigin, processtemplate.Definition, error) {
	if chosen != nil {
		return chosenTemplate(ctx, tx, company, *chosen)
	}
	origin, definition, err := scanTemplate(tx.QueryRow(ctx, `SELECT t.id,t.version,t.name,t.definition FROM process_templates t LEFT JOIN process_template_uses u ON u.template_id=t.id AND (u.client_id IS NULL OR u.client_id=$2)
 WHERE t.company_id=$1 AND t.archived_at IS NULL AND (u.template_id IS NOT NULL OR t.origin='direct')
 ORDER BY u.client_id IS NOT NULL DESC,u.template_id IS NOT NULL DESC LIMIT 1`, company, client))
	if errors.Is(err, pgx.ErrNoRows) {
		// Nobody in the company has opened the templates yet, or «Directo» is archived.
		ready := processtemplate.Ready()[0]
		return TemplateOrigin{Name: ready.Name}, ready.Definition, nil
	}
	return origin, definition, err
}

func chosenTemplate(ctx context.Context, tx pgx.Tx, company, id uuid.UUID) (TemplateOrigin, processtemplate.Definition, error) {
	origin, definition, err := scanTemplate(tx.QueryRow(ctx, `SELECT id,version,name,definition FROM process_templates WHERE id=$1 AND company_id=$2 AND archived_at IS NULL`, id, company))
	if errors.Is(err, pgx.ErrNoRows) {
		return origin, definition, processtemplate.ErrNotAvailable
	}
	return origin, definition, err
}

func scanTemplate(row pgx.Row) (TemplateOrigin, processtemplate.Definition, error) {
	var origin TemplateOrigin
	var definition processtemplate.Definition
	var raw []byte
	if err := row.Scan(&origin.ID, &origin.Version, &origin.Name, &raw); err != nil {
		return origin, definition, fmt.Errorf("read starting template: %w", err)
	}
	if err := json.Unmarshal(raw, &definition); err != nil {
		return origin, definition, fmt.Errorf("decode starting template: %w", err)
	}
	return origin, definition, nil
}

// writeTemplateCopy leaves a vacancy as the template says. What is like a vacancy without configuration is only written when
// there was something else: a vacancy that starts from «Directo» has no rows, as before templates (T3).
func (s *Store) writeTemplateCopy(ctx context.Context, tx pgx.Tx, id uuid.UUID, origin TemplateOrigin, definition processtemplate.Definition) error {
	_, questions, err := readQuestions(ctx, tx, id)
	if err != nil {
		return err
	}
	c := definition.For(id, questions)
	if err := pipelineconfig.Validate(c.Pipeline); err != nil {
		return fmt.Errorf("validate columns of the template: %w", err)
	}
	for _, piece := range []struct {
		table, column string
		value         any
		same          bool
	}{
		{"job_draft_pipeline_configs", "configuration", c.Pipeline, c.Pipeline.Equal(pipelineconfig.Defaults(id))},
		{"job_draft_substate_catalogs", "catalog", c.Substates, len(c.Substates.Substates) == 0},
		{"job_draft_checklists", "checklist", c.Checklist, len(c.Checklist.Criteria)+len(c.Checklist.ReminderStageIDs) == 0},
	} {
		encoded, err := json.Marshal(piece.value)
		if err != nil {
			return fmt.Errorf("encode %s: %w", piece.table, err)
		}
		// Always a new version: whoever had the old one open must not save over this.
		if piece.same {
			_, err = tx.Exec(ctx, fmt.Sprintf(`UPDATE %s SET version=version+1,%s=$2 WHERE draft_id=$1`, piece.table, piece.column), id, encoded)
		} else {
			_, err = tx.Exec(ctx, fmt.Sprintf(`INSERT INTO %[1]s (draft_id,version,%[2]s) VALUES ($1,1,$2) ON CONFLICT (draft_id) DO UPDATE SET version=%[1]s.version+1,%[2]s=EXCLUDED.%[2]s`, piece.table, piece.column), id, encoded)
		}
		if err != nil {
			return fmt.Errorf("copy %s: %w", piece.table, err)
		}
	}
	if err := s.writeAutoSend(ctx, tx, id, c.AutoSend); err != nil {
		return err
	}
	if err := s.writeDeliveryCopy(ctx, tx, id, c); err != nil {
		return err
	}
	settings, err := json.Marshal(c.Settings)
	if err != nil {
		return fmt.Errorf("encode vacancy settings: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO job_draft_process_settings (draft_id,version,settings,template_id,template_version,template_name) VALUES ($1,1,$2,$3,$4,$5)
 ON CONFLICT (draft_id) DO UPDATE SET version=job_draft_process_settings.version+1,settings=EXCLUDED.settings,template_id=EXCLUDED.template_id,template_version=EXCLUDED.template_version,template_name=EXCLUDED.template_name`,
		id, settings, origin.ID, origin.Version, origin.Name); err != nil {
		return fmt.Errorf("copy vacancy settings: %w", err)
	}
	return nil
}

// WantedAnswers are the answers that a vacancy marked as the wanted ones, by question.
func WantedAnswers(ctx context.Context, tx pgx.Tx, id uuid.UUID) (map[string][]string, error) {
	raw, _, err := readQuestions(ctx, tx, id)
	if err != nil {
		return nil, err
	}
	var questions []struct {
		ID     string   `json:"id"`
		Wanted string   `json:"correct_option_id"`
		Others []string `json:"other_correct_option_ids"`
	}
	if err := json.Unmarshal(raw, &questions); err != nil {
		return nil, fmt.Errorf("decode wanted answers: %w", err)
	}
	out := map[string][]string{}
	for _, question := range questions {
		if question.Wanted != "" {
			out[question.ID] = append([]string{question.Wanted}, question.Others...)
		}
	}
	return out, nil
}

// readQuestions are those of the form, and their ids. The fields are kept as they were written, not as a document of the
// database, so they are read here.
func readQuestions(ctx context.Context, tx pgx.Tx, id uuid.UUID) (json.RawMessage, []string, error) {
	var raw []byte
	if err := tx.QueryRow(ctx, `SELECT fields FROM job_drafts WHERE id=$1`, id).Scan(&raw); err != nil {
		return nil, nil, fmt.Errorf("read vacancy fields: %w", err)
	}
	var form struct {
		Fields struct {
			Questions json.RawMessage `json:"screening_questions"`
		} `json:"fields"`
	}
	if err := json.Unmarshal(raw, &form); err != nil {
		return nil, nil, fmt.Errorf("decode vacancy fields: %w", err)
	}
	var questions []struct {
		ID string `json:"id"`
	}
	if len(form.Fields.Questions) > 0 {
		if err := json.Unmarshal(form.Fields.Questions, &questions); err != nil {
			return nil, nil, fmt.Errorf("decode vacancy questions: %w", err)
		}
	}
	if questions == nil {
		return json.RawMessage("[]"), nil, nil
	}
	ids := make([]string, len(questions))
	for i, question := range questions {
		ids[i] = question.ID
	}
	return form.Fields.Questions, ids, nil
}

// writeAutoSend says which columns send the test, and nothing of what it evaluates.
func (s *Store) writeAutoSend(ctx context.Context, tx pgx.Tx, id uuid.UUID, columns []string) error {
	changed, err := tx.Exec(ctx, `UPDATE job_draft_psychometric_profiles SET version=version+1,profile=jsonb_set(profile::jsonb,'{auto_send_stage_ids}',to_jsonb($2::text[])) WHERE draft_id=$1`, id, columns)
	if err != nil {
		return fmt.Errorf("copy psychometric columns: %w", err)
	}
	if changed.RowsAffected() > 0 || len(columns) == 0 {
		return nil
	}
	if s.psychometricDefault == nil {
		return errors.New("draftstore: no default psychometric profile")
	}
	document, err := s.psychometricDefault()
	if err != nil {
		return fmt.Errorf("default psychometric profile: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO job_draft_psychometric_profiles (draft_id,version,profile) VALUES ($1,1,jsonb_set($2::jsonb,'{auto_send_stage_ids}',to_jsonb($3::text[])))`, id, document, columns); err != nil {
		return fmt.Errorf("copy psychometric columns: %w", err)
	}
	return nil
}

// writeDeliveryCopy computes the date from today, so that it is a real one from the start.
func (s *Store) writeDeliveryCopy(ctx context.Context, tx pgx.Tx, id uuid.UUID, c processtemplate.Copy) error {
	if c.Delivery == nil {
		if _, err := tx.Exec(ctx, `UPDATE job_draft_delivery_configs SET version=version+1,cutoff_stage_id=NULL,target_quantity=NULL,commitment_date=NULL WHERE draft_id=$1`, id); err != nil {
			return fmt.Errorf("copy delivery: %w", err)
		}
		return nil
	}
	day, err := deliveryDay(s.clock())
	if err != nil {
		return err
	}
	for left := c.Delivery.BusinessDays; left > 0; {
		if day = day.AddDate(0, 0, 1); businesscalendar.IsBusinessDay(day) {
			left--
		}
	}
	if _, err := tx.Exec(ctx, `INSERT INTO job_draft_delivery_configs (draft_id,version,cutoff_stage_id,target_quantity,commitment_date) VALUES ($1,1,$2,$3,$4)
 ON CONFLICT (draft_id) DO UPDATE SET version=job_draft_delivery_configs.version+1,cutoff_stage_id=EXCLUDED.cutoff_stage_id,target_quantity=EXCLUDED.target_quantity,commitment_date=EXCLUDED.commitment_date`, id, c.Cutoff, c.Delivery.Candidates, day); err != nil {
		return fmt.Errorf("copy delivery: %w", err)
	}
	return nil
}

// deliveryDay is the day of an instant where deliveries are counted.
func deliveryDay(at time.Time) (time.Time, error) {
	zone, err := time.LoadLocation(deliveryconfig.TimeZone)
	if err != nil {
		return time.Time{}, fmt.Errorf("load delivery timezone: %w", err)
	}
	year, month, day := at.In(zone).Date()
	return time.Date(year, month, day, 0, 0, 0, 0, time.UTC), nil
}

// cloneProcessSettings is the part of a replacement (D11) that templates added.
func cloneProcessSettings(ctx context.Context, tx pgx.Tx, source, id uuid.UUID, columns map[string]string) error {
	if _, err := tx.Exec(ctx, `INSERT INTO vacancy_approvers (draft_id,user_id,version,chosen_by,chosen_at) SELECT $2,user_id,1,chosen_by,chosen_at FROM vacancy_approvers WHERE draft_id=$1 AND user_id IS NOT NULL`, source, id); err != nil {
		return fmt.Errorf("clone approver: %w", err)
	}
	before, err := readVacancyTemplate(ctx, tx, source)
	if err != nil || before.Version == 0 {
		return err
	}
	// A vacancy from before templates may only say what its client sees.
	var template, version, name any
	if from := before.Template; from != nil {
		template, version, name = from.ID, from.Version, from.Name
	}
	settings, err := json.Marshal(before.Settings.Remap(columns))
	if err != nil {
		return fmt.Errorf("encode replacement settings: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO job_draft_process_settings (draft_id,version,settings,template_id,template_version,template_name) VALUES ($1,1,$2,$3,$4,$5)`, id, settings, template, version, name); err != nil {
		return fmt.Errorf("clone settings: %w", err)
	}
	return nil
}
