// Package history is the one rule for what counts as somebody having done something to a candidate. The board and the inbox
// share it, so that neither asks for what the other says is done.
package history

// ByHand is whether an event (`h`, a row of participation_stage_history) is the last thing that happened to somebody. The step
// where the client's no leaves them is not: the recruiter still has to see that answer (column-questions-v1 ST5).
const ByHand = `h.event_kind<>'not_applicable' AND NOT (h.event_kind='substate' AND h.actor_kind='system')`
