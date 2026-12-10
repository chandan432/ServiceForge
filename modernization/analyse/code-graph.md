# Code graph (enriched)

Status: draft. This enriches `modernization/analyse/code-graph-raw.md`; it does not replace it. Counts are copied from the raw file, not recounted.

## Evidence tier

**tier-1: tree-sitter AST** (web-tree-sitter 0.25.10, tree-sitter-wasms 0.1.13), as declared at `modernization/analyse/code-graph-raw.md:5`. Communities are declared packages and folders, not an algorithmic clustering. Raw totals (`modernization/analyse/code-graph-raw.md:9-11`): 237 nodes (48 types, 170 methods and accessors, 13 TypeScript modules, 6 MCP registrations), 481 edges, 31 entry points, 17 unresolved dispatch points.

## Entry points

31 entry points (raw table `modernization/analyse/code-graph-raw.md:15-49`), grouped:

| Kind | Count | Entries | Meaning added by analysis |
|---|---|---|---|
| main | 3 | Spring Boot (`backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:12`), MCP stdio server (`dispatcher-mcp/src/index.ts:1`), Angular bootstrap (`frontend/src/main.ts:1`) | three separate processes |
| HTTP | 14 | 4 on `JobController` (`backend/src/main/java/com/serviceforge/controller/JobController.java:31`, `:36`, `:43`, `:62`), 3 on `TechnicianController` (`backend/src/main/java/com/serviceforge/controller/TechnicianController.java:25`, `:30`, `:37`), 7 on `ReservationController` (`backend/src/main/java/com/serviceforge/controller/ReservationController.java:33`, `:38`, `:43`, `:48`, `:62`, `:83`, `:88`) | Scheduling owns 7 (job and technician controllers); Parts Reservation owns 7. `GET /api/jobs/{jobId}/reservations` lives in `ReservationController` and is a Parts Reservation endpoint under a `/api/jobs` path. |
| exception-handler | 2 | `reservationError`, `invalidInput` (`backend/src/main/java/com/serviceforge/controller/ReservationController.java:108`, `backend/src/main/java/com/serviceforge/controller/ReservationController.java:113`) | framework-invoked |
| MCP tool | 3 | `get_technician_availability`, `get_part_stock`, `reserve_part_for_job` (`dispatcher-mcp/src/index.ts:39`, `:71`, `:81`) | external clients |
| MCP resource | 2 | `parts-catalogue`, `dispatch-brief` (`dispatcher-mcp/src/index.ts:93`, `:105`) | external clients |
| MCP prompt | 1 | `prep-job-dispatch` (`dispatcher-mcp/src/index.ts:153`) | external clients |
| framework lifecycle | 2 | `ngOnInit` of both components (`frontend/src/app/parts-reservation/parts-reservation.component.ts:25`, `frontend/src/app/technician-calendar/technician-calendar.component.ts:24`) | Angular calls them |
| UI component | 3 | `app-root`, `app-parts-reservation`, `app-technician-calendar` | selectors |
| Angular module | 1 | `AppModule` (`frontend/src/app/app.module.ts:24`) | declares the three components |

Check: 3 main + 14 HTTP + 2 handlers + 3 tools + 2 resources + 1 prompt + 2 lifecycle + 3 UI + 1 module = 31, matching the raw total (`modernization/analyse/code-graph-raw.md:11`).

## Modules and coupling

Module dependency edges, copied from `modernization/analyse/code-graph-raw.md:524-545`:

| From | To | Edges | Kinds |
|---|---|---|---|
| `com.serviceforge.controller` | `com.serviceforge.dto` | 23 | instantiates, direct |
| `com.serviceforge.controller` | `com.serviceforge.model` | 4 | direct |
| `com.serviceforge.controller` | `com.serviceforge.service` | 26 | DI, direct, instantiates |
| `com.serviceforge.data` | `com.serviceforge.dto` | 1 | direct |
| `com.serviceforge.data` | `com.serviceforge.model` | 12 | instantiates, direct |
| `com.serviceforge.service` | `com.serviceforge.data` | 72 | direct, DI, instantiates |
| `com.serviceforge.service` | `com.serviceforge.dto` | 61 | direct, instantiates |
| `com.serviceforge.service` | `com.serviceforge.model` | 79 | direct, instantiates |
| `dispatcher-mcp/src/index.ts` | `com.serviceforge.controller` | 10 | HTTP |
| `dispatcher-mcp/src/index.ts` | `dispatcher-mcp/src` | 10 | direct |
| `frontend/src` | `frontend/src/app` | 1 | import |
| `frontend/src/app` | `frontend/src/app/parts-reservation` | 3 | import, template, declares |
| `frontend/src/app` | `frontend/src/app/technician-calendar` | 3 | import, template, declares |
| `frontend/src/app/parts-reservation` | `frontend/src/app/models` | 6 | import, type-ref |
| `frontend/src/app/parts-reservation` | `frontend/src/app/services` | 6 | import, DI |
| `frontend/src/app/services` | `com.serviceforge.controller` | 8 | HTTP |
| `frontend/src/app/services` | `frontend/src/app/models` | 13 | import, type-ref |
| `frontend/src/app/services` | `frontend/src/environments` | 2 | import |
| `frontend/src/app/technician-calendar` | `frontend/src/app/models` | 4 | import, type-ref |
| `frontend/src/app/technician-calendar` | `frontend/src/app/services` | 4 | import, DI |

Reading of the coupling:

- The backend is a strict layering: controller to service to data, with model and dto as leaf packages. No row points from `data` to `service` or `controller`, and none from `model` outwards (table above).
- The heaviest edge is `service` to `model` (79) and `service` to `data` (72), almost all from `ReservationService` (per-method edges `modernization/analyse/code-graph-raw.md:144-397`).
- Highest-degree types (raw `modernization/analyse/code-graph-raw.md:13`): `PartsReservationComponent` (12), `ApiError` (11), `ReservationException` (8), MCP tool `get_technician_availability` (8), `Part` (7). `ApiError` is the cross-context type (shared kernel, see `context-map.md`); `ReservationException` is used only inside Parts Reservation (`backend/src/main/java/com/serviceforge/service/ReservationService.java:296`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:320`, `backend/src/main/java/com/serviceforge/service/ReservationService.java:324`).
- Both Java services depend on the same data class (`modernization/analyse/code-graph-raw.md:427-429`), which is the structural reason the store is a shared kernel.
- Communities: the three bounded contexts of this analysis cut across these package communities; they are defined by transaction (`context-map.md`), not by the graph.

## Edges I would defend as fact

- **EXTRACTED `direct`, `instantiates`, `template`, `declares`, `type-ref`, `uses` edges.** They are read from syntax. Examples I re-opened: `ReservationService#reserve` instantiates `Reservation` (`backend/src/main/java/com/serviceforge/service/ReservationService.java:101`); `JobController#bookJob` calls `request.getRequiredSkill()` (`backend/src/main/java/com/serviceforge/controller/JobController.java:70`); `ReservationController#invalid` instantiates `ReservationException` (`backend/src/main/java/com/serviceforge/controller/ReservationController.java:105`); `AppComponent` template uses both components (`frontend/src/app/app.component.html:4-5`).
- **EXTRACTED constructor-injection edges** between classes (`ReservationService` to `MockDataStore` and `ReservationCritic`, `modernization/analyse/code-graph-raw.md:424-429`; source `backend/src/main/java/com/serviceforge/service/ReservationService.java:39-42`).
- **INFERRED `DI` method edges** (controller method to service method, service to store), 70 INFERRED edges in total. Single-implementation Spring beans make them safe: each target class is the only bean of its type in the subject (the services and the store are the only `@Service`/`@Component` classes besides the critic, `backend/src/main/java/com/serviceforge/service/ReservationCritic.java:12`). I would defend these as fact with that stated assumption.
- **INFERRED `HTTP` edges** from the Angular services and the MCP server to the controllers: matched by URL and verified here by reading both sides (for example `frontend/src/app/services/reservation.service.ts:22` posts to `/reservations` under `apiBaseUrl` ending `/api`, `frontend/src/environments/environment.ts:3`, matching `backend/src/main/java/com/serviceforge/controller/ReservationController.java:48`).

## Edges I would not defend

- **All 32 AMBIGUOUS edges.** They come from lambda parameters with no declared type (the unresolved list below). The parser attached every same-named, same-arity method, so several targets are listed for one call. Real targets, read from source: at `backend/src/main/java/com/serviceforge/controller/JobController.java:57` the lambda variable is a `Job` (stream of `List<Job>` from `conflictsForJob`); at `backend/src/main/java/com/serviceforge/service/ReservationService.java:48` `a` and `b` are `Part`; at `:66-67` they are `Reservation`; at `:183` and `:295` they are `Job`; at `:285` and `:287` it is `Reservation`; at `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:52`, `:60`, `:69` they are `Job`; at `backend/src/main/java/com/serviceforge/data/MockDataStore.java:89` it is `Technician`, at `:94` `Job`. These readings are mine, not the graph's.
- **Two rows in the raw terminal table are artefacts:** `library:PartsReservationComponent.loadReservations (no matching member)` (`modernization/analyse/code-graph-raw.md:604`, call at `frontend/src/app/parts-reservation/parts-reservation.component.ts:62`: `this.loadReservations()` is a real method of the class, declared at `frontend/src/app/parts-reservation/parts-reservation.component.ts:36`, so the edge is a missed `direct` edge) and `http:GET /api/reservations (no matching backend endpoint)` (explained in `bounded-contexts/dispatcher-integration.md`: it is a POST).
- **One AMBIGUOUS edge is wrong in kind:** `TechnicianAvailabilityService#getScheduledJobs` to `ReservationException#getStatus` (`modernization/analyse/code-graph-raw.md:403`); the call at `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:52` is `job.getStatus()` on a `Job`.
- **Reflection and Jackson paths are not in the graph at all:** serialisation of `Job`, `Technician`, `Part`, `Reservation` by getters or record components, and deserialisation of `BookJobRequest` through setters. Treat the graph as incomplete there.
- **Stock-related lifecycle is invisible:** `MockDataStore#seed` is `@PostConstruct` (`backend/src/main/java/com/serviceforge/data/MockDataStore.java:60`) and no graph edge reaches it, which is why the raw dead-code file calls it test-only.

## Terminal Boundaries

Copied from `modernization/analyse/code-graph-raw.md:547-651` (control leaves the project). Rows are in the raw file's order.

| Boundary | Call sites | Example |
|---|---|---|
| `library:ResponseEntity.body` | 14 | `backend/src/main/java/com/serviceforge/controller/JobController.java:40` |
| `library:ResponseEntity.status` | 11 | `backend/src/main/java/com/serviceforge/controller/JobController.java:40` |
| `library:HashMap` | 11 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:104` |
| `library:Map.put` | 11 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:105` |
| `library:List.stream` | 10 | `backend/src/main/java/com/serviceforge/controller/JobController.java:55` |
| `library:List.add` | 10 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:74` |
| `library:Map.get` | 10 | `backend/src/main/java/com/serviceforge/service/ReservationCritic.java:15` |
| `library:Instant.now` | 10 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:46` |
| `library:ResponseEntity.ok` | 9 | `backend/src/main/java/com/serviceforge/controller/JobController.java:33` |
| `library:Observable.subscribe` | 8 | `frontend/src/app/parts-reservation/parts-reservation.component.ts:30` |
| `library:List.filter` | 7 | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:89` |
| `library:JsonNode.get` | 6 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:51` |
| `library:LocalDateTime.withNano` | 6 | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:72` |
| `library:LocalDateTime.withSecond` | 6 | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:72` |
| `library:LocalDateTime.withMinute` | 6 | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:72` |
| `library:LocalDateTime.withHour` | 6 | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:72` |
| `library:LocalDateTime.now` | 6 | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:72` |
| `library:List.toList` | 4 | `backend/src/main/java/com/serviceforge/controller/JobController.java:55` |
| `library:JsonNode.isObject` | 4 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:50` |
| `library:JsonNode.isIntegralNumber` | 4 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:53` |
| `library:List.of` | 4 | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:66` |
| `library:List.findFirst` | 4 | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:89` |
| `library:HttpClient.get` | 4 | `frontend/src/app/services/reservation.service.ts:14` |
| `library:HttpClient.post` | 4 | `frontend/src/app/services/reservation.service.ts:22` |
| `library:ResponseEntity.badRequest` | 3 | `backend/src/main/java/com/serviceforge/controller/JobController.java:53` |
| `library:IllegalStateException.getMessage` | 3 | `backend/src/main/java/com/serviceforge/controller/JobController.java:73` |
| `library:ArrayList` | 3 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:69` |
| `library:j.equals` | 3 | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:94` |
| `library:List.copyOf` | 3 | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:99` |
| `library:Map.values` | 3 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:47` |
| `library:Map.containsKey` | 3 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:84` |
| `library:Optional.orElseGet` | 2 | `backend/src/main/java/com/serviceforge/controller/JobController.java:38` |
| `library:Optional.map` | 2 | `backend/src/main/java/com/serviceforge/controller/JobController.java:38` |
| `library:Optional.isEmpty` | 2 | `backend/src/main/java/com/serviceforge/controller/JobController.java:49` |
| `library:var.get` | 2 | `backend/src/main/java/com/serviceforge/controller/JobController.java:52` |
| `library:List.map` | 2 | `backend/src/main/java/com/serviceforge/controller/JobController.java:55` |
| `library:JsonNode.canConvertToLong` | 2 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:53` |
| `library:JsonNode.canConvertToInt` | 2 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:54` |
| `library:JsonNode.longValue` | 2 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:56` |
| `library:JsonNode.intValue` | 2 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:57` |
| `library:Map.of` | 2 | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:62` |
| `library:Map.toList` | 2 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:47` |
| `library:Map.sorted` | 2 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:47` |
| `library:Map.stream` | 2 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:47` |
| `library:a.compareTo` | 2 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:48` |
| `library:UUID.toString` | 2 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:101` |
| `library:UUID.randomUUID` | 2 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:101` |
| `library:Instant.plus` | 2 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:103` |
| `library:Instant.isBefore` | 2 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:204` |
| `library:Math.addExact` | 2 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:241` |
| `library:IllegalStateException` | 2 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:287` |
| `library:LocalDateTime.isBefore` | 2 | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:76` |
| `library:LocalDateTime.plusMinutes` | 2 | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:76` |
| `library:PartsReservationComponent.loadReservations (no matching member)` | 2 | `frontend/src/app/parts-reservation/parts-reservation.component.ts:62` |
| `library:SpringApplication.run` | 1 | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:13` |
| `library:WebMvcConfigurer` | 1 | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:18` |
| `library:registry.allowedMethods` | 1 | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:21` |
| `library:registry.allowedOrigins` | 1 | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:21` |
| `library:registry.addMapping` | 1 | `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:21` |
| `library:var.isEmpty` | 1 | `backend/src/main/java/com/serviceforge/controller/JobController.java:46` |
| `library:var.getStatus` | 1 | `backend/src/main/java/com/serviceforge/controller/JobController.java:52` |
| `library:JsonNode.isArray` | 1 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:68` |
| `library:JsonNode.isNull` | 1 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:96` |
| `library:JsonNode.isTextual` | 1 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:100` |
| `library:JsonNode.textValue` | 1 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:101` |
| `library:ReservationException.getMessage (inherited or generated)` | 1 | `backend/src/main/java/com/serviceforge/controller/ReservationController.java:110` |
| `library:Collections.unmodifiableList` | 1 | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:85` |
| `library:t.equals` | 1 | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:89` |
| `library:List.collect` | 1 | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:93` |
| `library:Collectors.toList` | 1 | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:95` |
| `library:AtomicLong.getAndIncrement` | 1 | `backend/src/main/java/com/serviceforge/data/MockDataStore.java:108` |
| `library:Map.filter` | 1 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:65` |
| `library:r.equals` | 1 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:66` |
| `library:ReservePartRequest.equals (inherited or generated)` | 1 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:89` |
| `library:ReservePartsRequest.equals (inherited or generated)` | 1 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:130` |
| `library:List.orElse` | 1 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:183` |
| `library:String.equals` | 1 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:220` |
| `library:List.isEmpty` | 1 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:265` |
| `library:HashSet` | 1 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:268` |
| `library:Set.add` | 1 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:276` |
| `library:List.orElseThrow` | 1 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:295` |
| `library:String.isBlank` | 1 | `backend/src/main/java/com/serviceforge/service/ReservationService.java:312` |
| `library:job.equals` | 1 | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:60` |
| `library:existing.equals` | 1 | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:69` |
| `library:Optional.orElseThrow` | 1 | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:87` |
| `library:IllegalArgumentException` | 1 | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:88` |
| `library:LocalDateTime.isAfter` | 1 | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:90` |
| `library:List.anyMatch` | 1 | `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:97` |
| `library:["http:", "https:"].includes` | 1 | `dispatcher-mcp/src/backend.ts:45` |
| `library:AbortSignal.timeout` | 1 | `dispatcher-mcp/src/backend.ts:53` |
| `library:JSON.stringify` | 1 | `dispatcher-mcp/src/backend.ts:60` |
| `library:Response.json` | 1 | `dispatcher-mcp/src/backend.ts:64` |
| `library:z.safeParse` | 1 | `dispatcher-mcp/src/backend.ts:84` |
| `library:z.object` | 1 | `dispatcher-mcp/src/backend.ts:84` |
| `library:z.string` | 1 | `dispatcher-mcp/src/backend.ts:84` |
| `library:[400, 403, 404, 409].includes` | 1 | `dispatcher-mcp/src/backend.ts:85` |
| `library:ZodType.safeParse` | 1 | `dispatcher-mcp/src/backend.ts:92` |
| `library:this.trim` | 1 | `frontend/src/app/parts-reservation/parts-reservation.component.ts:48` |
| `library:jobs.sort` | 1 | `frontend/src/app/technician-calendar/technician-calendar.component.ts:45` |
| `library:a.localeCompare` | 1 | `frontend/src/app/technician-calendar/technician-calendar.component.ts:45` |
| `http:GET /api/reservations (no matching backend endpoint)` | 1 | `dispatcher-mcp/src/index.ts:87` |

Real external boundaries by meaning: HTTP out of the Angular app (`frontend/src/app/services/reservation.service.ts:14`, `:22`), `fetch` out of the MCP server (`dispatcher-mcp/src/backend.ts:57`), the Spring runtime (`backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:13`) and the clock (`backend/src/main/java/com/serviceforge/service/ReservationService.java:46`). Not found in source code: any database, file, queue or third-party service call (the library list above contains none).

## Unresolved Dispatch Points

All 17, copied from `modernization/analyse/code-graph-raw.md:653-673`, with my reading of the real receiver type (mine, not the graph's):

| Evidence | Call | Why it is unresolved | Real receiver (agent reading) |
|---|---|---|---|
| `backend/src/main/java/com/serviceforge/controller/JobController.java:57` | `conflict.getId/0` | lambda parameter with no declared type; 2 project method(s) share this name and arity | `Job` |
| `backend/src/main/java/com/serviceforge/controller/JobController.java:57` | `conflict.getStartTime/0` | lambda parameter with no declared type; 2 project method(s) share this name and arity | `Job` |
| `backend/src/main/java/com/serviceforge/controller/JobController.java:57` | `conflict.getEndTime/0` | lambda parameter with no declared type; 2 project method(s) share this name and arity | `Job` |
| `backend/src/main/java/com/serviceforge/data/MockDataStore.java:89` | `t.getId/0` | lambda parameter with no declared type; 2 project method(s) share this name and arity | `Technician` |
| `backend/src/main/java/com/serviceforge/data/MockDataStore.java:94` | `j.getTechnicianId/0` | lambda parameter with no declared type; 2 project method(s) share this name and arity | `Job` |
| `backend/src/main/java/com/serviceforge/service/ReservationService.java:48` | `a.sku/0` | lambda parameter with no declared type; 4 project method(s) share this name and arity | `Part` |
| `backend/src/main/java/com/serviceforge/service/ReservationService.java:48` | `b.sku/0` | lambda parameter with no declared type; 4 project method(s) share this name and arity | `Part` |
| `backend/src/main/java/com/serviceforge/service/ReservationService.java:66` | `r.jobId/0` | lambda parameter with no declared type; 5 project method(s) share this name and arity | `Reservation` |
| `backend/src/main/java/com/serviceforge/service/ReservationService.java:67` | `a.createdAt/0` | lambda parameter with no declared type; 1 project method(s) share this name and arity | `Reservation` |
| `backend/src/main/java/com/serviceforge/service/ReservationService.java:67` | `b.createdAt/0` | lambda parameter with no declared type; 1 project method(s) share this name and arity | `Reservation` |
| `backend/src/main/java/com/serviceforge/service/ReservationService.java:183` | `j.getId/0` | lambda parameter with no declared type; 2 project method(s) share this name and arity | `Job` |
| `backend/src/main/java/com/serviceforge/service/ReservationService.java:285` | `original.id/0` | lambda parameter with no declared type; 1 project method(s) share this name and arity | `Reservation` |
| `backend/src/main/java/com/serviceforge/service/ReservationService.java:287` | `original.id/0` | lambda parameter with no declared type; 1 project method(s) share this name and arity | `Reservation` |
| `backend/src/main/java/com/serviceforge/service/ReservationService.java:295` | `j.getId/0` | lambda parameter with no declared type; 2 project method(s) share this name and arity | `Job` |
| `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:52` | `job.getStatus/0` | lambda parameter with no declared type; 2 project method(s) share this name and arity | `Job` |
| `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:60` | `job.getId/0` | lambda parameter with no declared type; 2 project method(s) share this name and arity | `Job` |
| `backend/src/main/java/com/serviceforge/service/TechnicianAvailabilityService.java:69` | `existing.getId/0` | lambda parameter with no declared type; 2 project method(s) share this name and arity | `Job` |

Not found: any reflection, `Class.forName`, factory or service-locator dispatch (searched: `Class.forName`, `getBean`, `newInstance` in `backend/src/main`; no hits in the files read). All 17 unresolved points are lambda receivers, so none hides a production path.

## Confidence summary

Copied from `modernization/analyse/code-graph-raw.md:10`:

| Confidence | Edges | Defend as fact? |
|---|---|---|
| EXTRACTED | 379 | yes, syntax-level |
| INFERRED | 70 | yes for DI and HTTP kinds, with the stated assumptions above |
| AMBIGUOUS | 32 | no; resolved by hand only for the 17 call sites listed above |
| **Total** | **481** | |

Entry points 31, unresolved dispatch points 17, nodes 237 (reachable 202, see `dead-code-analysis.md`).
