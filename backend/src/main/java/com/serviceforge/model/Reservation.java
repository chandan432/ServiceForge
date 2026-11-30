package com.serviceforge.model;

import java.time.Instant;

public record Reservation(String id, Long jobId, String sku, int quantity, String owner,
                          String requestId, Instant createdAt, Instant expiresAt,
                          String notes, ReservationStatus status) {
    public Reservation withStatus(ReservationStatus next) {
        return new Reservation(id, jobId, sku, quantity, owner, requestId, createdAt, expiresAt, notes, next);
    }
}
