package httpjson

import "net/http"

// Codes of process-templates-v1 §3. All of them are conflicts.
const (
	CodeProcessTemplateExists       Code = "process_template_exists"
	CodeProcessTemplateChanged      Code = "process_template_changed"
	CodeProcessTemplateNameTaken    Code = "process_template_name_taken"
	CodeProcessTemplateLimit        Code = "process_template_limit"
	CodeProcessTemplateNotAvailable Code = "process_template_not_available"
	CodeVacancyAlreadyPublished     Code = "vacancy_already_published"
	CodeProcessSettingsChanged      Code = "process_settings_changed"
)

func resolveProcessTemplateError(code Code) (Definition, bool) {
	message, ok := map[Code]string{
		CodeProcessTemplateExists:       "process template id already used",
		CodeProcessTemplateChanged:      "process template changed",
		CodeProcessTemplateNameTaken:    "process template name taken",
		CodeProcessTemplateLimit:        "process template limit reached",
		CodeProcessTemplateNotAvailable: "process template not available",
		CodeVacancyAlreadyPublished:     "vacancy already published",
		CodeProcessSettingsChanged:      "process settings changed",
	}[code]
	return Definition{code, http.StatusConflict, message}, ok
}

// WriteProcessTemplateChanged carries the template as somebody else left it.
func WriteProcessTemplateChanged(w http.ResponseWriter, current any) {
	writeCurrent(w, CodeProcessTemplateChanged, current)
}

// WriteProcessSettingsChanged is the same for the settings of a vacancy.
func WriteProcessSettingsChanged(w http.ResponseWriter, current any) {
	writeCurrent(w, CodeProcessSettingsChanged, current)
}

func writeCurrent(w http.ResponseWriter, code Code, current any) {
	def := Resolve(code)
	recordCatalogCode(w, def.Code)
	WriteJSON(w, def.Status, ErrorEnvelope{Error: def.Message, Code: def.Code, Data: map[string]any{"current": current}})
}
