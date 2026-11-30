package com.serviceforge.dto;

import com.serviceforge.model.Reservation;
import com.serviceforge.model.ReservationStatus;

public record ReservationResult(Reservation originalResult, ReservationStatus currentStatus) {}
