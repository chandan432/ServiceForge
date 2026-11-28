## Journal — Feature 2: Parts Reservation
For this A3 task, I focused on planning the parts-reservation feature before writing any code. I reviewed the requirements, implementation plan, design review, agent workflow, and ADR together to check whether they described the same behavior.

The most important risk I identified was the possibility of overselling stock when two users try to reserve the last available unit at nearly the same time. I also considered what could happen if a request succeeds but its response is lost, or if a user tries to confirm or release the same reservation more than once.

I accepted the proposed shared-lock approach for this in-memory training application because it keeps the stock check and the related state change within one protected operation. I also included request-ID and request-content checks before stock changes so that a matching retry can return its original result and a reused ID with different data can be rejected.

This approach is suitable for the current single-instance mock store, but I understand that it is not a production solution for multiple application instances.

I clarified the reservation lifecycle as part of the design. A reservation starts in `HELD` and can be confirmed, released, or expired. A critic rejection or temporary critic failure must not confirm the reservation, so the hold remains in place until the user retries or releases it, or it expires.

I proposed a 15-minute hold expiry to prevent abandoned reservations from blocking stock indefinitely. I also decided that a repeated confirmation of an already confirmed reservation should return its existing result, while confirmation after release or expiry should be rejected.

For this training scope, I kept each request limited to one part and quantity. I specified that the reservation owner or an authorized dispatcher/admin may release it, while noting that real authentication and role enforcement are outside the mock-data exercise.

These decisions make the expected behavior clearer, but they still need human and mentor approval before implementation.

The agent workflow also helped me separate responsibilities. Requirements and Design clarify and document the feature; Build implements only the approved design; Test checks the agreed acceptance criteria; and a human reviews the design and test results before delivery.

I also understood that the runtime critic is different from the human approval gates because it checks a held reservation before its first confirmation, whereas human approval controls whether the development workflow can proceed. A repeated successful confirmation returns the existing result without another critic check.

This A3 task is planning-only. I did not implement the feature or run tests. My next step is to review the proposed decisions with my mentor, obtain approval for the ADR, and proceed only after the requirements and design are accepted.
