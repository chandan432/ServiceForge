package com.serviceforge.dto;

import java.util.List;

public record BatchReservationResult(List<ReservationResult> reservations) {
    public BatchReservationResult {
        reservations = List.copyOf(reservations);
    }
}
