package application

// The files are opened by a person, in a spreadsheet: they say the same words as the screens (company-metrics/model.ts, detail/titles.ts and
// STAGE_KIND_LABELS in the frontend), never the API's codes. In the singular: one row is one thing.
var (
	deliveryResultWords = map[string]string{"on_time": "A tiempo", "late": "Tarde", "overdue": "Vencida", "pending": "Pendiente", "not_configured": "Sin entrega configurada"}
	closingTargetWords  = map[string]string{"on_time": "A tiempo", "late": "Tarde", "no_target": "Sin meta"}
	closeReasonWords    = map[string]string{"filled": "Cubierta", "cancelled": "Cancelada", "other": "Otro motivo", "no_reason": "Sin motivo"}
	reassignmentWords   = map[string]string{"workload": "Carga de trabajo", "recruiter_departure": "Salida del reclutador", "performance": "Desempeño",
		"client_request": "Petición del cliente", "other": "Otro motivo"}
	creditStatusWords  = map[string]string{"active": "Activo", "did_not_hold": "No se sostuvo"}
	recipientWords     = map[string]string{"direct": "directo", "participant": "participación", "shared": "compartido"}
	processKindWords   = map[string]string{"original": "Original", "replacement": "Reemplazo"}
	vacancyStatusWords = map[string]string{"published": "Publicada", "paused": "Pausada", "closed": "Cerrada", "finished": "Finalizada"}
	stageKindWords     = map[string]string{"new": "Nuevos", "screening": "Screening", "screening_ok": "Screening OK", "in_process": "En proceso",
		"placement": "Placement", "custom": "Columna propia", "retired": "Columna retirada"}
	stayWords = map[string]string{stayMovedOn: "Siguió", stayMovedBack: "Regresó", stayLeft: "Salió", stayHere: "Sigue ahí", stayEnded: "La vacante se cerró", stayHired: "Contratación"}
	// departureWords are those of the discard dialog (pipeline-movement/discard-text.ts).
	departureWords = map[string]string{"recruiter/requirements_not_met": "No cumple requisitos", "recruiter/profile_mismatch": "Perfil no adecuado",
		"recruiter/salary_expectation": "Expectativa salarial", "recruiter/other_candidate_selected": "Seleccionamos a otra persona", "recruiter/other": "Otro (decisión de la empresa)",
		"candidate/accepted_other_offer": "Aceptó otra oferta", "candidate/no_longer_interested": "Ya no le interesa", "candidate/unresponsive": "Sin respuesta del candidato", "candidate/other": "Otro (decisión del candidato)"}
)

// word is what a person reads for a code. A code without a word is written as it is: strange, but never lost.
func word(words map[string]string, code string) string {
	if said, ok := words[code]; ok {
		return said
	}
	return code
}

func yesNo(v bool) string {
	if v {
		return "Sí"
	}
	return "No"
}
