# LLD: `com.serviceforge`

Mode: Rewrite with compliance review (routing table, total 16; wave 4; compliance 5 forces the mode although the module is one 27-line class). Container: `Backend API`. Task: T-12, T-13. Classification: design statements are [Target intention]; legacy facts carry a citation.

## Responsibilities

- Application entry and wiring: the Spring Boot main class (`backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:9-14`) and the CORS rule for `/api/**` (AC-11.7, `backend/src/main/java/com/serviceforge/ServiceForgeApplication.java:16-26`).
- Additive new scope (ADR-011, A-8): `RequestLogFilter`, a health endpoint outside `/api`, security response headers (ADR-010).
- Own NFR-06: port 8080 by default, overridable by `server.port` (`backend/src/main/resources/application.properties:2`).

## API surface

```java
@SpringBootApplication public class ServiceForgeApplication { public static void main(String[] args); }
@Configuration class CorsConfig implements WebMvcConfigurer {
    CorsConfig(@Value("${serviceforge.cors.allowed-origin:http://localhost:4200}") String origin);
    // addMapping("/api/**").allowedOrigins(origin).allowedMethods("GET","POST","PUT","DELETE","OPTIONS")
}
@Configuration class ClockConfig { @Bean Clock clock() { return Clock.systemDefaultZone(); } }
@Component class RequestLogFilter extends OncePerRequestFilter { /* logs method, path, status, correlationId */ }
```

Health: `GET /health` (the path is [ASSUMPTION], A-8; any path outside `/api` is acceptable as long as it is not under `/api`) returns 200 with a body that reports liveness only and promises no uptime (NFR-11 is NEEDS-EVIDENCE). Security headers: added by a servlet filter or the framework's header support; the set is NEEDS-EVIDENCE and chosen at build time (A-9). No `/api` body or status changes.

## Data ownership

None. The property `serviceforge.cors.allowed-origin` exists in the legacy but is never read (`backend/src/main/resources/application.properties:5`); the target reads it with the legacy default, so default behaviour is identical (ADR-011).

## Internals

- `RequestLogFilter`: reads or generates a correlation id (UUID) per request, puts it in the logging context, calls the chain, then logs one structured line with method, path, status and the id. It never reads the request or response body and never logs query strings, so no PII field (`customerName`, `owner`, `user`) can reach a log (PII-01, PII-04, `modernization/scan/compliance-map.md`, Logging). Path variables such as a reservation id are logged as part of the path; the id is a random UUID, not PII. [Target intention]
- Seed demo data is performed by `MockDataStore.seed` (module `com.serviceforge.data`), not here (AC-11.5).
- The application root declares no exception handler and no validation (AC-11.3, AC-11.6); the advice lives in the controller module.
- Concurrency: the filter is stateless.
- The application test that did not exist (test coverage 5, 0% of files referenced) is written first: context loads, CORS preflight from the configured origin, health path, filter output.

## Integration

Wires every other backend module through component scan. Inbound: browsers (CORS for the `Frontend SPA` origin), container liveness probes (health). No outbound call. Tests: `behavioral-test-scenarios/demo-data-and-cors.md` (DD-04, DD-05), `delivery-gates.md` (DG-05, DG-06).
