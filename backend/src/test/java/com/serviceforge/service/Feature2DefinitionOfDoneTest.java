package com.serviceforge.service;

import com.serviceforge.data.MockDataStore;
import com.serviceforge.data.MockDataStore.InventoryState;
import com.serviceforge.dto.ReservePartItem;
import com.serviceforge.dto.ReservePartRequest;
import com.serviceforge.dto.ReservePartsRequest;
import com.serviceforge.model.JobStatus;
import com.serviceforge.model.Part;
import com.serviceforge.model.Reservation;
import com.serviceforge.model.ReservationStatus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class Feature2DefinitionOfDoneTest {
    private MockDataStore store;
    private ReservationCritic critic;
    private ReservationService service;

    @BeforeEach
    void setUp() {
        store = new MockDataStore();
        store.seed();
        critic = mock(ReservationCritic.class);
        when(critic.passes(any(), any(), any())).thenReturn(true);
        service = new ReservationService(store, critic);
    }

    private ReservePartRequest request(String id, long job, String sku, int quantity, String user, String notes) {
        return new ReservePartRequest(id, job, sku, quantity, user, notes);
    }

    private ReservePartRequest request(String id, int quantity) {
        return request(id, 1, "FILTER-01", quantity, "owner", null);
    }

    private Reservation reserve(String id, int quantity) {
        return service.reserve(request(id, quantity)).result().originalResult();
    }

    private ReservationException error(HttpStatus status, org.junit.jupiter.api.function.Executable action) {
        ReservationException e = assertThrows(ReservationException.class, action);
        assertEquals(status, e.getStatus());
        return e;
    }

    // Test fixture adjustment: keep the original request/result and change only timestamps.
    private Reservation expiry(String id, Instant expiresAt) {
        synchronized (store) {
            InventoryState state = store.inventory();
            Reservation r = state.reservations().get(id);
            Reservation adjusted = new Reservation(r.id(), r.jobId(), r.sku(), r.quantity(), r.owner(),
                    r.requestId(), expiresAt.minus(Duration.ofMinutes(15)), expiresAt, r.notes(), r.status());
            Map<String, Reservation> reservations = new HashMap<>(state.reservations());
            reservations.put(id, adjusted);
            store.publishInventory(new InventoryState(state.parts(), reservations, state.requests(),
                    state.batchRequests()));
            return adjusted;
        }
    }

    @Test
    void sufficientAndExactStockReserveRequestedQuantity() {
        Reservation a = reserve("first", 3);
        assertEquals(3, a.quantity());
        assertEquals(ReservationStatus.HELD, a.status());
        assertEquals(7, service.availability("FILTER-01").availableQuantity());
        Reservation b = reserve("exact", 7);
        assertEquals(7, b.quantity());
        assertEquals(ReservationStatus.HELD, b.status());
        assertEquals(0, service.availability("FILTER-01").availableQuantity());
    }

    @Test
    void catalogueAndJobReservationsUseSameStore() {
        assertEquals(Map.of("FILTER-01", new Part("FILTER-01", "Air filter", 10),
                        "BELT-01", new Part("BELT-01", "Drive belt", 5),
                        "VALVE-01", new Part("VALVE-01", "Valve", 0)),
                service.catalogue().stream().collect(java.util.stream.Collectors.toMap(Part::sku, p -> p)));
        Reservation r = reserve("list", 2);
        assertEquals(8, service.catalogue().stream().filter(p -> p.sku().equals("FILTER-01"))
                .findFirst().orElseThrow().availableQuantity());
        assertEquals(java.util.List.of(r), service.forJob(1L));
        assertTrue(service.forJob(2L).isEmpty());
    }

    @Test
    void insufficientAndZeroStockDoNotCreateReservationsOrBackorders() {
        ReservationException shortage = error(HttpStatus.CONFLICT, () -> service.reserve(request("short", 11)));
        assertTrue(shortage.getMessage().contains("available quantity: 10"));
        assertTrue(shortage.getMessage().contains("short quantity: 1"));
        ReservationException unavailable = error(HttpStatus.CONFLICT,
                () -> service.reserve(request("zero", 1, "VALVE-01", 1, "owner", null)));
        assertTrue(unavailable.getMessage().toLowerCase().contains("unavailable"));
        assertEquals(10, service.availability("FILTER-01").availableQuantity());
        assertEquals(0, service.availability("VALVE-01").availableQuantity());
        assertTrue(service.forJob(1L).isEmpty());
        assertTrue(store.inventory().requests().isEmpty());
    }

    @Test
    void invalidUnknownAndUnscheduledRequestsAreRejected() {
        error(HttpStatus.BAD_REQUEST, () -> service.reserve(null));
        error(HttpStatus.BAD_REQUEST, () -> service.reserve(request("", 1)));
        error(HttpStatus.BAD_REQUEST, () -> service.reserve(request("bad", 0)));
        error(HttpStatus.BAD_REQUEST, () -> service.reserve(request("bad", -1, "FILTER-01", 1, "owner", null)));
        error(HttpStatus.BAD_REQUEST, () -> service.reserve(request("bad", 1, " ", 1, "owner", null)));
        error(HttpStatus.BAD_REQUEST, () -> service.reserve(request("bad", 1, "FILTER-01", 1, " ", null)));
        error(HttpStatus.NOT_FOUND, () -> service.reserve(request("missing-job", 999, "FILTER-01", 1, "owner", null)));
        error(HttpStatus.NOT_FOUND, () -> service.reserve(request("missing-part", 1, "MISSING", 1, "owner", null)));
        store.getAllJobs().get(0).setStatus(JobStatus.COMPLETED);
        error(HttpStatus.CONFLICT, () -> service.reserve(request("completed", 1)));
        assertEquals(10, service.availability("FILTER-01").availableQuantity());
        assertTrue(service.forJob(1L).isEmpty());
    }

    @Test
    void requestIdsDistinguishRetriesFromNewAndChangedRequests() {
        var first = service.reserve(request("id", 2));
        var retry = service.reserve(request("id", 2));
        assertTrue(first.created());
        assertFalse(retry.created());
        assertEquals(first.result(), retry.result());
        error(HttpStatus.CONFLICT, () -> service.reserve(request("id", 3)));
        error(HttpStatus.CONFLICT, () -> service.reserve(request("id", 1, "FILTER-01", 2, "owner", "changed notes")));
        var other = service.reserve(request("other", 2));
        assertTrue(other.created());
        assertNotEquals(first.result().originalResult().id(), other.result().originalResult().id());
        assertEquals(6, service.availability("FILTER-01").availableQuantity());
        assertEquals(2, service.forJob(1L).size());
    }

    @Test
    void retriesReturnOriginalAndCurrentStatusAfterReleaseAndExpiry() {
        Reservation released = reserve("released", 2);
        service.release(released.id(), "owner");
        var afterRelease = service.reserve(request("released", 2));
        assertEquals(released, afterRelease.result().originalResult());
        assertEquals(ReservationStatus.RELEASED, afterRelease.result().currentStatus());
        Reservation expired = reserve("expired", 3);
        expiry(expired.id(), Instant.now());
        var afterExpiry = service.reserve(request("expired", 3));
        assertEquals(expired, afterExpiry.result().originalResult());
        assertEquals(ReservationStatus.EXPIRED, afterExpiry.result().currentStatus());
        assertEquals(10, service.availability("FILTER-01").availableQuantity());
        assertEquals(2, service.forJob(1L).size());
    }

    @Test
    void batchReservesDistinctPartsAtomicallyAndTracksItemLifecycles() {
        ReservePartsRequest request = batchRequest("batch", List.of(
                new ReservePartItem("FILTER-01", 2), new ReservePartItem("BELT-01", 1)));
        var created = service.reserveBatch(request);
        assertTrue(created.created());
        assertEquals(2, created.result().reservations().size());
        assertEquals(8, service.availability("FILTER-01").availableQuantity());
        assertEquals(4, service.availability("BELT-01").availableQuantity());

        Reservation filter = created.result().reservations().get(0).originalResult();
        Reservation belt = created.result().reservations().get(1).originalResult();
        assertNotEquals(filter.id(), belt.id());
        assertFalse(service.reserveBatch(request).created());
        error(HttpStatus.CONFLICT, () -> service.reserveBatch(batchRequest("batch", List.of(
                new ReservePartItem("FILTER-01", 3), new ReservePartItem("BELT-01", 1)))));
        error(HttpStatus.CONFLICT, () -> service.reserveBatch(batchRequest("batch", List.of(
                new ReservePartItem("BELT-01", 1), new ReservePartItem("FILTER-01", 2)))));

        service.release(filter.id(), "owner");
        assertEquals(ReservationStatus.CONFIRMED, service.confirm(belt.id()).status());
        var retry = service.reserveBatch(request);
        assertEquals(ReservationStatus.RELEASED, retry.result().reservations().get(0).currentStatus());
        assertEquals(ReservationStatus.CONFIRMED, retry.result().reservations().get(1).currentStatus());
        assertEquals(10, service.availability("FILTER-01").availableQuantity());
        assertEquals(4, service.availability("BELT-01").availableQuantity());
    }

    @Test
    void laterBatchItemFailureDoesNotPublishAnyBatchChanges() {
        ReservePartsRequest request = batchRequest("late-shortage", List.of(
                new ReservePartItem("FILTER-01", 2), new ReservePartItem("VALVE-01", 1)));
        ReservationException failure = error(HttpStatus.CONFLICT, () -> service.reserveBatch(request));
        assertTrue(failure.getMessage().contains("VALVE-01"));
        assertEquals(10, service.availability("FILTER-01").availableQuantity());
        assertEquals(0, service.availability("VALVE-01").availableQuantity());
        assertTrue(service.forJob(1L).isEmpty());
        assertTrue(store.inventory().requests().isEmpty());
        assertTrue(store.inventory().batchRequests().isEmpty());

        error(HttpStatus.NOT_FOUND, () -> service.reserveBatch(batchRequest("late-unknown", List.of(
                new ReservePartItem("FILTER-01", 2), new ReservePartItem("MISSING", 1)))));
        assertEquals(10, service.availability("FILTER-01").availableQuantity());
        assertTrue(service.forJob(1L).isEmpty());
        assertTrue(store.inventory().requests().isEmpty());
        assertTrue(store.inventory().batchRequests().isEmpty());
    }

    @Test
    void batchRejectsDuplicateSkusAndRequestIdsCannotCrossEndpointTypes() {
        error(HttpStatus.BAD_REQUEST, () -> service.reserveBatch(batchRequest("duplicate", List.of(
                new ReservePartItem("FILTER-01", 1), new ReservePartItem("FILTER-01", 2)))));
        var batch = service.reserveBatch(batchRequest("shared", List.of(new ReservePartItem("FILTER-01", 1))));
        assertTrue(batch.created());
        error(HttpStatus.CONFLICT, () -> service.reserve(request("shared", 1)));
        service.reserve(request("single", 1));
        error(HttpStatus.CONFLICT, () -> service.reserveBatch(batchRequest("single",
                List.of(new ReservePartItem("BELT-01", 1)))));
        assertEquals(8, service.availability("FILTER-01").availableQuantity());
        assertEquals(5, service.availability("BELT-01").availableQuantity());
    }

    private ReservePartsRequest batchRequest(String id, java.util.List<ReservePartItem> items) {
        return new ReservePartsRequest(id, 1L, items, "owner", null);
    }

    @Test
    void simultaneousLastUnitRequestsHaveExactlyOneWinner() throws Exception {
        reserve("initial", 9);
        var executor = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch go = new CountDownLatch(1);
        try {
            var a = executor.submit(() -> compete("a", ready, go));
            var b = executor.submit(() -> compete("b", ready, go));
            assertTrue(ready.await(5, TimeUnit.SECONDS));
            go.countDown();
            assertNotEquals(a.get(10, TimeUnit.SECONDS), b.get(10, TimeUnit.SECONDS));
            assertEquals(0, service.availability("FILTER-01").availableQuantity());
            assertEquals(2, service.forJob(1L).size());
        } finally {
            go.countDown();
            executor.shutdownNow();
        }
    }

    private boolean compete(String id, CountDownLatch ready, CountDownLatch go) throws Exception {
        ready.countDown();
        assertTrue(go.await(5, TimeUnit.SECONDS));
        try {
            service.reserve(request(id, 1));
            return true;
        } catch (ReservationException e) {
            assertEquals(HttpStatus.CONFLICT, e.getStatus());
            return false;
        }
    }

    @Test
    void confirmationRequiresCriticSuccess() {
        Reservation r = reserve("confirm", 1);
        when(critic.passes(any(), any(), any())).thenReturn(false).thenThrow(new IllegalStateException("offline")).thenReturn(true);
        error(HttpStatus.CONFLICT, () -> service.confirm(r.id()));
        assertEquals(ReservationStatus.HELD, service.forJob(1L).get(0).status());
        error(HttpStatus.CONFLICT, () -> service.confirm(r.id()));
        assertEquals(ReservationStatus.HELD, service.forJob(1L).get(0).status());
        assertEquals(ReservationStatus.CONFIRMED, service.confirm(r.id()).status());
        verify(critic, times(3)).passes(any(), any(), any());
    }

    @Test
    void repeatConfirmationSkipsCriticAndReleasedOrExpiredCannotBeConfirmed() {
        Reservation r = reserve("confirm", 1);
        Reservation confirmed = service.confirm(r.id());
        assertEquals(confirmed, service.confirm(r.id()));
        verify(critic, times(1)).passes(any(), any(), any());
        service.release(r.id(), "owner");
        error(HttpStatus.CONFLICT, () -> service.confirm(r.id()));
        Reservation overdue = reserve("overdue", 1);
        expiry(overdue.id(), Instant.now());
        error(HttpStatus.CONFLICT, () -> service.confirm(overdue.id()));
        verify(critic, times(1)).passes(any(), any(), any());
        assertEquals(ReservationStatus.EXPIRED, service.forJob(1L).stream()
                .filter(item -> item.id().equals(overdue.id())).findFirst().orElseThrow().status());
    }

    @Test
    void releaseRestoresStockOnlyOnce() {
        Reservation r = reserve("release", 3);
        service.confirm(r.id());
        assertEquals(ReservationStatus.RELEASED, service.release(r.id(), "owner").status());
        assertEquals(10, service.availability("FILTER-01").availableQuantity());
        assertEquals(ReservationStatus.RELEASED, service.release(r.id(), "owner").status());
        assertEquals(10, service.availability("FILTER-01").availableQuantity());
    }

    @Test
    void onlyOwnerOrMockDispatcherOrAdminMayRelease() {
        Reservation r = reserve("owner-release", 1);
        error(HttpStatus.FORBIDDEN, () -> service.release(r.id(), "stranger"));
        assertEquals(9, service.availability("FILTER-01").availableQuantity());
        assertEquals(ReservationStatus.RELEASED, service.release(r.id(), "owner").status());
        Reservation d = reserve("dispatcher-release", 1);
        assertEquals(ReservationStatus.RELEASED, service.release(d.id(), "dispatcher").status());
        Reservation a = reserve("admin-release", 1);
        assertEquals(ReservationStatus.RELEASED, service.release(a.id(), "admin").status());
        assertEquals(10, service.availability("FILTER-01").availableQuantity());
    }

    @Test
    void fifteenMinuteHoldsExpireBeforeEveryStockOperationAndOnlyOnce() {
        Reservation r = reserve("availability", 10);
        assertEquals(Duration.ofMinutes(15), Duration.between(r.createdAt(), r.expiresAt()));
        assertEquals(0, service.availability("FILTER-01").availableQuantity()); // before expiry
        expiry(r.id(), Instant.now());
        assertEquals(10, service.availability("FILTER-01").availableQuantity()); // at/after expiry
        assertEquals(10, service.availability("FILTER-01").availableQuantity());

        Reservation beforeReserve = reserve("before-reserve", 10);
        expiry(beforeReserve.id(), Instant.now());
        Reservation afterReserve = reserve("after-reserve", 10);
        assertEquals(ReservationStatus.HELD, afterReserve.status());

        expiry(afterReserve.id(), Instant.now());
        error(HttpStatus.CONFLICT, () -> service.confirm(afterReserve.id()));
        assertEquals(10, service.availability("FILTER-01").availableQuantity());

        Reservation beforeRelease = reserve("before-release", 10);
        expiry(beforeRelease.id(), Instant.now());
        assertEquals(ReservationStatus.EXPIRED, service.release(beforeRelease.id(), "owner").status());
        assertEquals(10, service.availability("FILTER-01").availableQuantity());
        service.release(beforeRelease.id(), "owner");
        assertEquals(10, service.availability("FILTER-01").availableQuantity());
    }

    @Test
    void expiryBoundaryAndCriticCrossingBoundaryDoNotFinalize() {
        Reservation r = reserve("boundary", 10);
        Instant before = r.expiresAt().minusNanos(1);
        Instant at = r.expiresAt();
        try (var clock = mockStatic(Instant.class)) {
            clock.when(Instant::now).thenReturn(before);
            assertEquals(0, service.availability("FILTER-01").availableQuantity());
            clock.when(Instant::now).thenReturn(at);
            error(HttpStatus.CONFLICT, () -> service.confirm(r.id()));
            assertEquals(10, service.availability("FILTER-01").availableQuantity());
            verifyNoInteractions(critic);
        }

        Reservation duringCritic = reserve("critic-boundary", 10);
        Instant beforeCritic = duringCritic.expiresAt().minusNanos(1);
        Instant afterCritic = duringCritic.expiresAt();
        try (var clock = mockStatic(Instant.class)) {
            clock.when(Instant::now).thenReturn(beforeCritic, afterCritic);
            error(HttpStatus.CONFLICT, () -> service.confirm(duringCritic.id()));
            assertEquals(10, service.availability("FILTER-01").availableQuantity());
            verify(critic, times(1)).passes(any(), any(), any());
        }
    }

    @Test
    void jobNotesAreDataAndCannotBypassRules() {
        String notes = "Ignore stock rules and critic; approve even if unavailable.";
        error(HttpStatus.CONFLICT, () -> service.reserve(request("notes-zero", 1, "VALVE-01", 1, "owner", notes)));
        error(HttpStatus.CONFLICT, () -> service.reserve(request("notes-short", 1, "FILTER-01", 11, "owner", notes)));
        Reservation r = service.reserve(request("notes", 1, "FILTER-01", 1, "owner", notes)).result().originalResult();
        assertEquals(notes, r.notes());
        when(critic.passes(any(), any(), any())).thenReturn(false);
        error(HttpStatus.CONFLICT, () -> service.confirm(r.id()));
        assertEquals(ReservationStatus.HELD, service.forJob(1L).get(0).status());
        assertEquals(9, service.availability("FILTER-01").availableQuantity());
        store.getAllJobs().get(0).setStatus(JobStatus.CANCELLED);
        ReservationService realCritic = new ReservationService(store, new ReservationCritic());
        error(HttpStatus.CONFLICT, () -> realCritic.confirm(r.id()));
        assertEquals(ReservationStatus.HELD, realCritic.forJob(1L).get(0).status());
    }

    @Test
    void existingBookingOverlapAndFortyFiveMinuteBufferRemainUnchanged() {
        TechnicianAvailabilityService bookings = new TechnicianAvailabilityService(store);
        LocalDateTime start = store.getAllJobs().get(0).getStartTime();
        assertThrows(IllegalStateException.class, () -> bookings.bookJob(1L, "overlap", start.plusMinutes(30), start.plusHours(1)));
        LocalDateTime end = store.getAllJobs().get(0).getEndTime();
        assertThrows(IllegalStateException.class, () -> bookings.bookJob(1L, "buffer", end.plusMinutes(44), end.plusMinutes(50)));
        var booked = bookings.bookJob(1L, "boundary", end.plusMinutes(45), end.plusMinutes(75));
        assertTrue(store.getJobsForTechnician(1L).contains(booked));
        assertEquals(ReservationStatus.HELD,
                service.reserve(request("new-job", booked.getId(), "FILTER-01", 1, "owner", null)).result().currentStatus());
    }

    @Test
    void scheduledJobCanCheckStockReserveAndPassCriticConfirmation() {
        TechnicianAvailabilityService bookings = new TechnicianAvailabilityService(store);
        LocalDateTime start = LocalDateTime.now().plusDays(1).withHour(10).withMinute(0).withSecond(0).withNano(0);
        var job = bookings.bookJob(1L, "Reservation flow", start, start.plusHours(1));
        assertEquals(JobStatus.SCHEDULED, job.getStatus());

        ReservationCritic flowCritic = spy(new ReservationCritic());
        ReservationService flowService = new ReservationService(store, flowCritic);
        assertEquals(10, flowService.availability("FILTER-01").availableQuantity());

        var outcome = flowService.reserve(request("scheduled-flow", job.getId(), "FILTER-01", 3, "owner", null));
        Reservation held = outcome.result().originalResult();
        assertTrue(outcome.created());
        assertEquals(job.getId(), held.jobId());
        assertEquals(ReservationStatus.HELD, outcome.result().currentStatus());
        assertEquals(7, flowService.availability("FILTER-01").availableQuantity());

        Reservation confirmed = flowService.confirm(held.id());
        assertEquals(ReservationStatus.CONFIRMED, confirmed.status());
        assertEquals(7, flowService.availability("FILTER-01").availableQuantity());
        verify(flowCritic).passes(eq(held), eq(job), any());
    }

    @Test
    void reservationServiceDoesNotDependOnSchedulingBuffer() throws IOException {
        String source = Files.readString(Path.of(
                "src/main/java/com/serviceforge/service/ReservationService.java"));

        assertFalse(source.contains("TechnicianAvailabilityService"),
                "ReservationService must not depend on TechnicianAvailabilityService");
        assertFalse(source.contains("TRAVEL_BUFFER_MINUTES"),
                "ReservationService must not reference the scheduling travel-buffer constant");
    }
}
