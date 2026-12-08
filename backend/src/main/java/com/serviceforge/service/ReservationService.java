package com.serviceforge.service;

import com.serviceforge.data.MockDataStore;
import com.serviceforge.data.MockDataStore.BatchRequestResult;
import com.serviceforge.data.MockDataStore.InventoryState;
import com.serviceforge.data.MockDataStore.RequestResult;
import com.serviceforge.dto.BatchReservationResult;
import com.serviceforge.dto.ReservePartItem;
import com.serviceforge.dto.ReservationResult;
import com.serviceforge.dto.ReservePartRequest;
import com.serviceforge.dto.ReservePartsRequest;
import com.serviceforge.model.Job;
import com.serviceforge.model.JobStatus;
import com.serviceforge.model.Part;
import com.serviceforge.model.Reservation;
import com.serviceforge.model.ReservationStatus;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class ReservationService {
    private static final Duration HOLD_DURATION = Duration.ofMinutes(15);
    // Training identities only: callers can impersonate these users.
    private static final Map<String, String> MOCK_ROLES = Map.of(
            "dispatcher", "DISPATCHER", "admin", "ADMIN");
    private final MockDataStore store;
    private final ReservationCritic critic;

    public ReservationService(MockDataStore store, ReservationCritic critic) {
        this.store = store;
        this.critic = critic;
    }

    public List<Part> catalogue() {
        synchronized (store) {
            expireDue(Instant.now());
            return store.inventory().parts().values().stream()
                    .sorted((a, b) -> a.sku().compareTo(b.sku())).toList();
        }
    }

    public List<Part> belowThreshold(String rawThreshold) {
        int threshold = parseThreshold(rawThreshold);
        synchronized (store) {
            expireDue(Instant.now());
            return store.inventory().parts().values().stream()
                    .filter(p -> p.availableQuantity() < threshold)
                    .sorted((a, b) -> a.sku().compareTo(b.sku())).toList();
        }
    }

    private static int parseThreshold(String raw) {
        if (raw == null || raw.isBlank()) throw bad("threshold is required");
        if (!raw.matches("[0-9]{1,10}")) throw bad("threshold must be a whole number of 0 or more");
        try {
            return Integer.parseInt(raw);
        } catch (NumberFormatException e) {
            throw bad("threshold is too large");
        }
    }

    public Part availability(String sku) {
        requireText(sku, "SKU");
        synchronized (store) {
            expireDue(Instant.now());
            return findPart(store.inventory(), sku);
        }
    }

    public List<Reservation> forJob(Long jobId) {
        requireId(jobId);
        synchronized (store) {
            expireDue(Instant.now());
            findJob(jobId);
            return store.inventory().reservations().values().stream()
                    .filter(r -> r.jobId().equals(jobId))
                    .sorted((a, b) -> a.createdAt().compareTo(b.createdAt())).toList();
        }
    }

    public record ReserveOutcome(ReservationResult result, boolean created) {}

    public ReserveOutcome reserve(ReservePartRequest request) {
        if (request == null) throw bad("Request is required");
        requireText(request.requestId(), "Request ID");
        requireId(request.jobId());
        requireText(request.sku(), "SKU");
        requireText(request.user(), "User");
        if (request.quantity() == null || request.quantity() <= 0) throw bad("Quantity must be positive");
        synchronized (store) {
            Instant now = Instant.now();
            expireDue(now);
            InventoryState state = store.inventory();
            if (state.batchRequests().containsKey(request.requestId())) {
                throw conflict("Request ID was already used for a batch reservation");
            }
            RequestResult prior = state.requests().get(request.requestId());
            if (prior != null) {
                if (!prior.request().equals(request)) throw conflict("Request ID was already used with different content");
                Reservation current = state.reservations().get(prior.original().id());
                return new ReserveOutcome(new ReservationResult(prior.original(), current.status()), false);
            }
            Job job = findJob(request.jobId());
            Part part = findPart(state, request.sku());
            if (job.getStatus() != JobStatus.SCHEDULED) throw conflict("Job is not scheduled");
            if (part.availableQuantity() < request.quantity()) {
                if (part.availableQuantity() == 0) throw conflict("Part unavailable; available quantity: 0");
                throw conflict("Insufficient stock; available quantity: " + part.availableQuantity()
                        + ", short quantity: " + (request.quantity() - part.availableQuantity()));
            }
            Reservation reservation = new Reservation(UUID.randomUUID().toString(), request.jobId(),
                    request.sku(), request.quantity(), request.user(), request.requestId(), now,
                    now.plus(HOLD_DURATION), request.notes(), ReservationStatus.HELD);
            Map<String, Part> parts = new HashMap<>(state.parts());
            parts.put(part.sku(), new Part(part.sku(), part.name(), part.availableQuantity() - request.quantity()));
            Map<String, Reservation> reservations = new HashMap<>(state.reservations());
            reservations.put(reservation.id(), reservation);
            Map<String, RequestResult> requests = new HashMap<>(state.requests());
            requests.put(request.requestId(), new RequestResult(request, reservation));
            InventoryState next = new InventoryState(parts, reservations, requests, state.batchRequests());
            ReservationResult result = new ReservationResult(reservation, reservation.status());
            store.publishInventory(next);
            return new ReserveOutcome(result, true);
        }
    }

    public record BatchReserveOutcome(BatchReservationResult result, boolean created) {}

    public BatchReserveOutcome reserveBatch(ReservePartsRequest request) {
        ReservePartsRequest validated = validateBatch(request);
        synchronized (store) {
            Instant now = Instant.now();
            expireDue(now);
            InventoryState state = store.inventory();
            if (state.requests().containsKey(validated.requestId())) {
                throw conflict("Request ID was already used for a single-part reservation");
            }
            BatchRequestResult prior = state.batchRequests().get(validated.requestId());
            if (prior != null) {
                if (!prior.request().equals(validated)) {
                    throw conflict("Request ID was already used with different content");
                }
                return new BatchReserveOutcome(batchResult(prior.original(), state), false);
            }

            Job job = findJob(validated.jobId());
            if (job.getStatus() != JobStatus.SCHEDULED) throw conflict("Job is not scheduled");

            Map<String, Part> parts = new HashMap<>(state.parts());
            Map<String, Reservation> reservations = new HashMap<>(state.reservations());
            List<Reservation> originals = new ArrayList<>();
            for (ReservePartItem item : validated.items()) {
                Part part = parts.get(item.sku());
                if (part == null) {
                    throw new ReservationException(HttpStatus.NOT_FOUND, "Part not found: " + item.sku());
                }
                if (part.availableQuantity() < item.quantity()) {
                    if (part.availableQuantity() == 0) {
                        throw conflict("Part unavailable for " + item.sku() + "; available quantity: 0");
                    }
                    throw conflict("Insufficient stock for " + item.sku() + "; available quantity: "
                            + part.availableQuantity() + ", short quantity: "
                            + (item.quantity() - part.availableQuantity()));
                }

                Reservation reservation = new Reservation(UUID.randomUUID().toString(), validated.jobId(),
                        item.sku(), item.quantity(), validated.user(), validated.requestId(), now,
                        now.plus(HOLD_DURATION), validated.notes(), ReservationStatus.HELD);
                parts.put(part.sku(), new Part(part.sku(), part.name(),
                        part.availableQuantity() - item.quantity()));
                reservations.put(reservation.id(), reservation);
                originals.add(reservation);
            }

            Map<String, BatchRequestResult> batchRequests = new HashMap<>(state.batchRequests());
            batchRequests.put(validated.requestId(), new BatchRequestResult(validated, originals));
            InventoryState next = new InventoryState(parts, reservations, state.requests(), batchRequests);
            BatchReservationResult result = batchResult(originals, next);
            store.publishInventory(next);
            return new BatchReserveOutcome(result, true);
        }
    }

    public Reservation confirm(String id) {
        requireText(id, "Reservation ID");
        synchronized (store) {
            expireDue(Instant.now());
            InventoryState state = store.inventory();
            Reservation reservation = findReservation(state, id);
            if (reservation.status() == ReservationStatus.CONFIRMED) return reservation;
            if (reservation.status() != ReservationStatus.HELD) throw conflict("Reservation is not held");
            Long jobId = reservation.jobId();
            Job job = store.getAllJobs().stream().filter(j -> j.getId().equals(jobId))
                    .findFirst().orElse(null);
            boolean passed;
            try {
                passed = critic.passes(reservation, job, state);
            } catch (RuntimeException e) {
                expireDue(Instant.now());
                throw conflict("Reservation critic unavailable");
            }
            // The critic and publication may straddle the expiry boundary.
            expireDue(Instant.now());
            state = store.inventory();
            reservation = findReservation(state, id);
            if (reservation.status() != ReservationStatus.HELD) throw conflict("Reservation has expired");
            if (!passed) throw conflict("Reservation critic rejected confirmation");
            Reservation confirmed = reservation.withStatus(ReservationStatus.CONFIRMED);
            Map<String, Reservation> reservations = new HashMap<>(state.reservations());
            reservations.put(confirmed.id(), confirmed);
            InventoryState next = new InventoryState(state.parts(), reservations, state.requests(),
                    state.batchRequests());
            Instant finalizedAt = Instant.now();
            if (!finalizedAt.isBefore(reservation.expiresAt())) {
                expireDue(finalizedAt);
                throw conflict("Reservation has expired");
            }
            store.publishInventory(next);
            return confirmed;
        }
    }

    public Reservation release(String id, String user) {
        requireText(id, "Reservation ID");
        requireText(user, "User");
        synchronized (store) {
            expireDue(Instant.now());
            InventoryState state = store.inventory();
            Reservation reservation = findReservation(state, id);
            if (!reservation.owner().equals(user) && !MOCK_ROLES.containsKey(user)) {
                throw new ReservationException(HttpStatus.FORBIDDEN, "User is not authorized to release this reservation");
            }
            if (reservation.status() == ReservationStatus.RELEASED || reservation.status() == ReservationStatus.EXPIRED) {
                return reservation;
            }
            Reservation released = reservation.withStatus(ReservationStatus.RELEASED);
            publishRelease(state, released);
            return released;
        }
    }

    private void expireDue(Instant now) {
        InventoryState state = store.inventory();
        Map<String, Part> parts = new HashMap<>(state.parts());
        Map<String, Reservation> reservations = new HashMap<>(state.reservations());
        boolean changed = false;
        for (Reservation reservation : state.reservations().values()) {
            if (reservation.status() == ReservationStatus.HELD && !now.isBefore(reservation.expiresAt())) {
                Part part = parts.get(reservation.sku());
                parts.put(part.sku(), new Part(part.sku(), part.name(),
                        Math.addExact(part.availableQuantity(), reservation.quantity())));
                reservations.put(reservation.id(), reservation.withStatus(ReservationStatus.EXPIRED));
                changed = true;
            }
        }
        if (changed) store.publishInventory(new InventoryState(parts, reservations, state.requests(),
                state.batchRequests()));
    }

    private void publishRelease(InventoryState state, Reservation reservation) {
        Map<String, Part> parts = new HashMap<>(state.parts());
        Part part = parts.get(reservation.sku());
        parts.put(part.sku(), new Part(part.sku(), part.name(),
                Math.addExact(part.availableQuantity(), reservation.quantity())));
        Map<String, Reservation> reservations = new HashMap<>(state.reservations());
        reservations.put(reservation.id(), reservation);
        store.publishInventory(new InventoryState(parts, reservations, state.requests(), state.batchRequests()));
    }

    private static ReservePartsRequest validateBatch(ReservePartsRequest request) {
        if (request == null) throw bad("Request is required");
        requireText(request.requestId(), "Request ID");
        requireId(request.jobId());
        requireText(request.user(), "User");
        if (request.items() == null || request.items().isEmpty()) {
            throw bad("At least one part item is required");
        }
        Set<String> skus = new HashSet<>();
        List<ReservePartItem> items = new ArrayList<>();
        for (ReservePartItem item : request.items()) {
            if (item == null) throw bad("Part item is required");
            requireText(item.sku(), "SKU");
            if (item.quantity() == null || item.quantity() <= 0) {
                throw bad("Quantity for " + item.sku() + " must be positive");
            }
            if (!skus.add(item.sku())) throw bad("Duplicate SKU in batch: " + item.sku());
            items.add(item);
        }
        return new ReservePartsRequest(request.requestId(), request.jobId(), List.copyOf(items),
                request.user(), request.notes());
    }

    private static BatchReservationResult batchResult(List<Reservation> originals, InventoryState state) {
        List<ReservationResult> results = originals.stream().map(original -> {
            Reservation current = state.reservations().get(original.id());
            if (current == null) {
                throw new IllegalStateException("Batch reservation is missing an item: " + original.id());
            }
            return new ReservationResult(original, current.status());
        }).toList();
        return new BatchReservationResult(results);
    }

    private Job findJob(Long id) {
        return store.getAllJobs().stream().filter(j -> j.getId().equals(id)).findFirst()
                .orElseThrow(() -> new ReservationException(HttpStatus.NOT_FOUND, "Job not found: " + id));
    }

    private Part findPart(InventoryState state, String sku) {
        Part part = state.parts().get(sku);
        if (part == null) throw new ReservationException(HttpStatus.NOT_FOUND, "Part not found: " + sku);
        return part;
    }

    private Reservation findReservation(InventoryState state, String id) {
        Reservation reservation = state.reservations().get(id);
        if (reservation == null) throw new ReservationException(HttpStatus.NOT_FOUND, "Reservation not found: " + id);
        return reservation;
    }

    private static void requireText(String value, String name) {
        if (value == null || value.isBlank()) throw bad(name + " is required");
    }

    private static void requireId(Long id) {
        if (id == null || id <= 0) throw bad("Job ID must be positive");
    }

    private static ReservationException bad(String message) {
        return new ReservationException(HttpStatus.BAD_REQUEST, message);
    }

    private static ReservationException conflict(String message) {
        return new ReservationException(HttpStatus.CONFLICT, message);
    }
}
