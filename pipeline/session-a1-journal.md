# Homework A1 — Orientation Journal

## 1. Project orientation

After exploring the ServiceForge project, I understood that it is a field-service application used to manage technician availability and job bookings.

Feature 1 is the Technician Availability Calendar. It helps users view a technician's scheduled jobs and create bookings, although the current conflict check is incomplete. Feature 2, Parts Reservation, is not implemented in the current starter project.

The project uses Java 17 and Spring Boot 3.2.5 for the backend and Angular 17 for the frontend.

Some important things I observed:

- The application uses `MockDataStore` to maintain sample technicians and jobs in memory.
- Since the data is stored in memory, changes are lost when the application restarts.
- The backend provides APIs to retrieve technicians, view their jobs, and create new bookings.
- The booking logic is implemented in `TechnicianAvailabilityService`.

While exploring the booking service and decision log, I noticed that the current implementation does not fully enforce the booking rules.

For example, if an existing job is scheduled from 09:00 to 11:00, the system can accept another job from 10:00 to 12:00 because the current check only compares the start times.

I also found that the decision log specifies a 45-minute travel buffer between jobs, but the current implementation does not enforce this rule.

This helped me understand that the code may be working according to its current implementation, but it does not necessarily satisfy the business requirement.

### Artifacts I located

| Artifact | Location |
|---|---|
| Project overview | [README.md](../README.md) |
| Feature 1 specification | [pipeline/features/feature-1-technician-availability.md](features/feature-1-technician-availability.md) |
| Feature 1 decision log | [pipeline/decisions/feature-1-decisions.md](decisions/feature-1-decisions.md) |
| Technician controller | [backend/src/main/java/com/serviceforge/controller/TechnicianController.java](../backend/src/main/java/com/serviceforge/controller/TechnicianController.java) |
| Job controller | [backend/src/main/java/com/serviceforge/controller/JobController.java](../backend/src/main/java/com/serviceforge/controller/JobController.java) |
| Mock data | [backend/src/main/java/com/serviceforge/data/MockDataStore.java](../backend/src/main/java/com/serviceforge/data/MockDataStore.java) |
| Booking service | [backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java](../backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java) |
| Service tests | [backend/src/test/java/com/serviceforge/service/TechnicianAvailabilityServiceTest.java](../backend/src/test/java/com/serviceforge/service/TechnicianAvailabilityServiceTest.java) |

I reviewed the repository documentation and code references. I have not claimed that I ran the application as part of this orientation exercise.

## 2. Understanding the pipeline

I explored `AGENTS.md` and the orchestration documentation to understand how the project is expected to be developed using AI agents.

The starter repository describes three main roles:

- Business Analyst (BA)
- Developer
- Tester

Each role has its own responsibilities and instructions. I also noticed that the agents use skills to perform specific activities, such as generating specifications and implementing code.

My understanding is that the agent should not directly start coding without understanding the requirement. The specification, repository instructions, and decision log provide the context and constraints that guide the implementation.

The orchestration also includes a human specification checkpoint and a recovery rule when the implementation does not match the expected result.

One important observation is that the classroom discusses ten phases, but the starter repository does not contain a complete implementation of all ten phases. I could identify the three documented agent roles and some related artifacts, but I could not find separate artifacts for every classroom phase.

## 3. Ten classroom phases and related artifacts

| No. | Phase | What I understood | Artifact I found |
|---|---|---|---|
| 1 | WHAT – Business Analyst | Understand the requirement and define what needs to be implemented. | Feature 1 specification |
| 2 | HOW – Design Architect | Decide how the feature should work and identify important design decisions. | Feature 1 decision log |
| 3 | CHALLENGE – Design Reviewer | Review the proposed design and identify possible issues before implementation. | No separate design-review artifact found |
| 4 | PLAN – Planner | Break the work into implementation steps. | No separate implementation plan found |
| 5 | MAKE – Implementer | Implement the feature based on the specification and design decisions. | Booking service and related controllers |
| 6 | OPTIMISE – Simplifier | Check whether the implementation can be simplified or reused without changing the required behavior. | No separate simplification artifact found |
| 7 | CHALLENGE – Code Reviewer | Review the code for defects, maintainability, and requirement compliance. | No separate code-review record found |
| 8 | PROVE – Verifier | Verify the implementation through tests and other evidence. | Service test class exists; no separate test-run report found |
| 9 | ASSESSMENT – Risk Assessor | Identify remaining risks and decide whether they are acceptable. | No separate risk-assessment report found |
| 10 | SHIP – PR Generator | Prepare the changes for review and delivery. | No historical Feature 1 PR or delivery record found |

I understood that these phases are not just steps for writing code. They provide checkpoints to make sure the requirement, design, implementation, and verification remain aligned.

I could locate some of the expected artifacts, but not all of them. I have recorded the missing artifacts as gaps in the starter repository rather than assuming they existed.

## 4. Defect and verification gate

The defect I identified is in the technician booking validation.

Suppose a technician already has a booking from 09:00 to 11:00.

The current implementation checks whether the new booking starts at the same time as the existing booking. Because of this, a booking from 10:00 to 12:00 may be accepted even though it overlaps with the existing job.

The decision log also specifies a 45-minute travel buffer, which is not enforced by the current check.

### Gate that should catch this defect

I believe the PROVE phase should catch this issue through proper test coverage.

The test should not only check whether two bookings have the same start time. It should also check different-start overlaps and the travel-buffer boundary.

For example:

- Existing booking: 09:00–11:00
- New booking: 10:00–12:00
- Expected result: The new booking should be rejected because it overlaps with the existing booking.

For the travel buffer, I would also test a booking that starts less than 45 minutes after the previous job ends.

I would strengthen the PROVE gate by requiring tests for different-start overlaps and travel-buffer boundaries.

This helped me understand that having a test class or a passing test suite is not enough. The tests must cover the actual business rules and important boundary conditions.

## 5. Where human judgment is needed

I understood that AI agents can help with requirement analysis, design, coding, and testing, but human judgment is still required at important checkpoints.

For example:

- A human should confirm that the specification correctly represents the business requirement.
- A design reviewer or agent can identify issues in the proposed solution; a human should decide whether to approve it.
- A code reviewer or agent can check whether the implementation follows the requirement and is maintainable.
- A risk assessor or agent can identify remaining risks; a human should decide whether they are acceptable.
- A human should approve the release when the available evidence is sufficient.

In this example, an AI agent might identify the overlap defect and suggest a fix. However, someone still needs to confirm that the fix follows the intended booking rules and that the verification evidence is sufficient.

My understanding is that AI-native development does not remove engineering responsibility. It makes the development process more structured, with explicit instructions, artifacts, and review gates.

## 6. Question for the trainer

I could find the Feature 1 specification, decision log, implementation, and tests, but I could not find separate artifacts for all ten classroom phases.

**Are the missing phase artifacts intentionally not included in the starter repository, or should we expect to create them as part of the AI-native pipeline when working on Feature 1?**

## 7. My reflection

Before exploring the project, I thought the main task would be to understand the code and identify where the defect exists.

After reviewing the specification, decision log, service implementation, and tests, I understood why it is important to look at the complete flow rather than only the code.

The specification tells us what the feature should do, the decision log records important constraints, and the implementation shows what the system currently does. The tests provide evidence that the behavior is correct, but only for the scenarios they cover.

The overlap defect is a good example of why verification needs to be based on requirements and not just on the existing implementation. If the test only checks identical start times, it can pass while the actual booking rule is still broken.

I also understood that the ten classroom phases represent a more complete and governed development process than the three agent roles currently documented in the starter repository.

My first check in a future task would be to compare the requirement and decision log with the implementation and tests. This should help identify missing behavior early, before moving the change toward release.
