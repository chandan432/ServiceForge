# Feature 2: Design Review

**Reviewer:** AI assistant challenged the proposed design; this is not an
independent human approval. **Status:** Needs changes — review and align the
proposed decisions in the [ADR](architecture-adr.md) with the requirements
and obtain human approval before building. This is a planning review; no
tests were run for A3.

## Findings and improvement

1. Protecting only the initial stock check would allow release or confirm
   operations to race. Confirming after release could finalize a reservation
   whose stock was freed, while an abandoned hold can retain stock indefinitely.
2. A request can be retried after a response is lost. Checking stock first
   could reject a retry that already succeeded, while blindly accepting the
   same ID with different content could return the wrong reservation.

**Improvement made to the ADR:** Use one store lock for all stock-affecting
transitions, check the request ID and content before stock changes, and record
the original successful result. Release uses the reservation status to prevent
double restoration, and confirmation is restricted to held reservations.
The proposed lifecycle now includes expiry and a repeated-confirmation result.

## Challenge cases

| Case | Expected design behavior |
|---|---|
| Two requests for the last unit | One creates a reservation; the other reports unavailable. Availability never goes negative. |
| No stock | Report unavailable and create no reservation. |
| Same request submitted twice | The same request ID and content returns the original result, with no second reservation. |
| Release submitted twice | The first release restores stock; the second does not restore it again. |
| Hold expires | At 15 minutes it cannot be confirmed; stock is restored once when expiry is processed. |
| Confirm twice or after release/expiry | A confirmed reservation returns its existing result; a released or expired reservation is not finalized. |
| Release permission | The owner or a mock-authorized dispatcher/admin can release; another user cannot change the reservation or stock. |
| Notes ask to bypass rules | Notes are stored as data and have no effect on the rules or critic. |
| Critic rejects or is unavailable | The reservation is not finalized and remains held until retry, release, or expiry. |

**Decision:** Needs changes until the learner and mentor review and approve
the aligned requirements and proposed design, including how a retry shows the
current reservation status after expiry or release.
