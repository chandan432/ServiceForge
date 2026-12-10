# Verification sample

Open each cited location and confirm the claim beside it. A claim you cannot confirm is rejected. Status: _10___ of 10 confirmed by _Chandan Singh_____ on __10th Dec____.

## 1. `backend/src/main/java/com/serviceforge/service/ReservationService.java:183-183`

Cited from `modernization/analyse/bounded-contexts/scheduling.md:40`. Confirmed: [X]

```
 183|             Job job = store.getAllJobs().stream().filter(j -> j.getId().equals(jobId))
```

## 2. `backend/src/main/java/com/serviceforge/service/ReservationService.java:104-104`

Cited from `modernization/analyse/code-graph.md:85`. Confirmed: [X]

```
 104|             Map<String, Part> parts = new HashMap<>(state.parts());
```

## 3. `dispatcher-mcp/src/backend.ts:6-28`

Cited from `modernization/analyse/context-map.md:25`. Confirmed: [X]

```
   6| export const jobSchema = z.object({
   7|   id: positiveId, technicianId: positiveId, startTime: localDateTime, endTime: localDateTime,
   8|   status: z.enum(["SCHEDULED", "COMPLETED", "CANCELLED"]), requiredSkill: z.string().nullable()
   9| });
```

## 4. `backend/src/main/java/com/serviceforge/model/Reservation.java:5-11`

Cited from `modernization/analyse/domain-model.md:59`. Confirmed: [X]

```
   5| public record Reservation(String id, Long jobId, String sku, int quantity, String owner,
   6|                           String requestId, Instant createdAt, Instant expiresAt,
   7|                           String notes, ReservationStatus status) {
   8|     public Reservation withStatus(ReservationStatus next) {
```

## 5. `frontend/package.json:25-25`

Cited from `modernization/scan/dependency-map.md:25`. Confirmed: [X]

```
  25|     "@angular/compiler-cli": "^17.3.0",
```

## 6. `backend/src/main/java/com/serviceforge/service/ReservationService.java:71-71`

Cited from `modernization/analyse/domain-model.md:134`. Confirmed: [X]

```
  71|     public record ReserveOutcome(ReservationResult result, boolean created) {}
```

## 7. `dispatcher-mcp/src/backend.ts:27-27`

Cited from `modernization/analyse/dead-code-analysis.md:55`. Confirmed: [X]

```
  27|   conflicts: z.array(z.object({ jobId: positiveId, startTime: localDateTime, endTime: localDateTime }))
```

## 8. `dispatcher-mcp/src/index.ts:59-59`

Cited from `modernization/scan/compliance-map.md:17`. Confirmed: [X]

```
  59|         skillMatch: job.requiredSkill === null ? null : tech.skills.includes(job.requiredSkill),
```

## 9. `backend/src/main/java/com/serviceforge/controller/ReservationController.java:49-49`

Cited from `modernization/analyse/domain-glossary.md:24`. Confirmed: [X]

```
  49|     public ResponseEntity<?> reserve(@RequestBody JsonNode body) {
```

## 10. `backend/src/main/java/com/serviceforge/controller/JobController.java:74-75`

Cited from `modernization/analyse/business-rules.md:12`. Confirmed: [X]

```
  74|         } catch (IllegalArgumentException e) {
  75|             return ResponseEntity.status(404).body(new ApiError(e.getMessage()));
```
