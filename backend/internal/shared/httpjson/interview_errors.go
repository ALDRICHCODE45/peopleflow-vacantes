package httpjson

import "net/http"

// Interviews (interviews-v1 §2).
const (
	CodeInterviewExists      Code = "interview_exists"
	CodeInterviewChanged     Code = "interview_changed"
	CodeInterviewClosed      Code = "interview_closed"
	CodeInterviewNotStarted  Code = "interview_not_started"
	CodeInterviewAlreadyTold Code = "interview_already_told"
	CodeAlreadyReminded      Code = "already_reminded"
	CodeGuestWithoutEmail    Code = "guest_without_email"
	CodeCandidateDiscarded   Code = "candidate_discarded"
)

func InterviewErrorCodes() []Code {
	return []Code{CodeInterviewExists, CodeInterviewChanged, CodeInterviewClosed, CodeInterviewNotStarted, CodeInterviewAlreadyTold, CodeAlreadyReminded, CodeGuestWithoutEmail, CodeCandidateDiscarded}
}

func resolveInterviewError(code Code) (Definition, bool) {
	message, ok := map[Code]string{
		CodeInterviewExists:      "interview id already used",
		CodeInterviewChanged:     "interview changed",
		CodeInterviewClosed:      "interview is closed",
		CodeInterviewNotStarted:  "interview has not started",
		CodeInterviewAlreadyTold: "somebody was already told",
		CodeAlreadyReminded:      "already reminded today",
		CodeGuestWithoutEmail:    "somebody has no email",
		CodeCandidateDiscarded:   "candidate is out of the process",
	}[code]
	return Definition{code, http.StatusConflict, message}, ok
}

// WriteInterviewConflict adds what the page needs to go on: who has no email, or the interview as it is now.
func WriteInterviewConflict(w http.ResponseWriter, code Code, data any) {
	def := Resolve(code)
	recordCatalogCode(w, def.Code)
	if def.Code != CodeGuestWithoutEmail && def.Code != CodeInterviewChanged {
		data = nil
	}
	WriteJSON(w, def.Status, ErrorEnvelope{Error: def.Message, Code: def.Code, Data: data})
}
