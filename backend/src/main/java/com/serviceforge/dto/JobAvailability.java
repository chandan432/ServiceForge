package com.serviceforge.dto;

import java.time.LocalDateTime;
import java.util.List;

public record JobAvailability(Long jobId, Long technicianId, List<Conflict> conflicts) {
    public record Conflict(Long jobId, LocalDateTime startTime, LocalDateTime endTime) {}
}
