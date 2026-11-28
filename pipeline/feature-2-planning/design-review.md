# Feature 2: Design Review

**Reviewer:** AI assistant challenged the proposed design; this is not an
independent human approval. **Status:** Needs changes — resolve the open
business questions in the [ADR](architecture-adr.md) and obtain human approval
before building. This is a planning review; no tests were run for A3.

## Findings and improvement

1. Protecting only the initial stock check would still allow simultaneous
   release or confirm operations to race and restore stock twice.
2. A request can be retried after a response is lost. Checking stock first
   could reject a retry that already succeeded, while blindly accepting the
   same ID with different content could return the wrong reservation.

**Improvement made to the ADR:** Use one store lock for all stock-affecting
transitions, check the request ID and content before stock changes, and record
the original successful result. Release uses the reservation status to prevent
double restoration.

## Challenge cases

| Case | Expected design behavior |
|---|---|
| Two requests for the last unit | One creates a reservation; the other reports unavailable. Availability never goes negative. |
| No stock | Report unavailable and create no reservation. |
| Same request submitted twice | The same request ID and content returns the original result, with no second reservation. |
| Release submitted twice | The first release restores stock; the second does not restore it again. |
| Notes ask to bypass rules | Notes are stored as data and have no effect on the rules or critic. |
| Critic rejects or is unavailable | The reservation is not finalized. The proposed `HELD` outcome remains an assumption for human confirmation. |

**Decision:** Needs changes until the learner and mentor resolve the open
questions and approve the requirements and proposed design.
