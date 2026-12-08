package com.serviceforge.controller;

import com.serviceforge.dto.ApiError;
import com.serviceforge.dto.ReservePartItem;
import com.serviceforge.dto.ReservePartRequest;
import com.serviceforge.dto.ReservePartsRequest;
import com.serviceforge.service.ReservationException;
import com.serviceforge.service.ReservationService;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.util.ArrayList;
import java.util.List;

@RestController
public class ReservationController {
    private final ReservationService service;

    public ReservationController(ReservationService service) {
        this.service = service;
    }

    @GetMapping("/api/parts")
    public ResponseEntity<?> catalogue() {
        return ResponseEntity.ok(service.catalogue());
    }

    @GetMapping("/api/parts/below-threshold")
    public ResponseEntity<?> belowThreshold(@RequestParam(name = "threshold", required = false) String threshold) {
        return ResponseEntity.ok(service.belowThreshold(threshold));
    }

    @GetMapping("/api/parts/{sku}")
    public ResponseEntity<?> availability(@PathVariable String sku) {
        return ResponseEntity.ok(service.availability(sku));
    }

    @GetMapping("/api/jobs/{jobId}/reservations")
    public ResponseEntity<?> reservations(@PathVariable Long jobId) {
        return ResponseEntity.ok(service.forJob(jobId));
    }

    @PostMapping("/api/reservations")
    public ResponseEntity<?> reserve(@RequestBody JsonNode body) {
        if (!body.isObject()) throw invalid();
        JsonNode job = body.get("jobId");
        JsonNode quantity = body.get("quantity");
        if (job == null || !job.isIntegralNumber() || !job.canConvertToLong()
                || quantity == null || !quantity.isIntegralNumber() || !quantity.canConvertToInt()) throw invalid();
        ReservePartRequest request = new ReservePartRequest(
                text(body, "requestId", false), job.longValue(), text(body, "sku", false),
                quantity.intValue(), text(body, "user", false), text(body, "notes", true));
        ReservationService.ReserveOutcome outcome = service.reserve(request);
        return ResponseEntity.status(outcome.created() ? 201 : 200).body(outcome.result());
    }

    @PostMapping("/api/reservations/batch")
    public ResponseEntity<?> reserveBatch(@RequestBody JsonNode body) {
        if (!body.isObject()) throw invalid();
        JsonNode job = body.get("jobId");
        JsonNode itemsNode = body.get("items");
        if (job == null || !job.isIntegralNumber() || !job.canConvertToLong()
                || itemsNode == null || !itemsNode.isArray()) throw invalid();
        List<ReservePartItem> items = new ArrayList<>();
        for (JsonNode item : itemsNode) {
            if (!item.isObject()) throw invalid();
            JsonNode quantity = item.get("quantity");
            if (quantity == null || !quantity.isIntegralNumber() || !quantity.canConvertToInt()) throw invalid();
            items.add(new ReservePartItem(text(item, "sku", false), quantity.intValue()));
        }
        ReservePartsRequest request = new ReservePartsRequest(
                text(body, "requestId", false), job.longValue(), items, text(body, "user", false),
                text(body, "notes", true));
        ReservationService.BatchReserveOutcome outcome = service.reserveBatch(request);
        return ResponseEntity.status(outcome.created() ? 201 : 200).body(outcome.result());
    }

    @PostMapping("/api/reservations/{id}/confirm")
    public ResponseEntity<?> confirm(@PathVariable String id) {
        return ResponseEntity.ok(service.confirm(id));
    }

    @PostMapping("/api/reservations/{id}/release")
    public ResponseEntity<?> release(@PathVariable String id, @RequestBody JsonNode body) {
        if (!body.isObject()) throw invalid();
        return ResponseEntity.ok(service.release(id, text(body, "user", false)));
    }

    private static String text(JsonNode body, String name, boolean optional) {
        JsonNode value = body.get(name);
        if (value == null || value.isNull()) {
            if (optional) return null;
            throw invalid();
        }
        if (!value.isTextual()) throw invalid();
        return value.textValue();
    }

    private static ReservationException invalid() {
        return new ReservationException(HttpStatus.BAD_REQUEST, "Invalid request");
    }

    @ExceptionHandler(ReservationException.class)
    public ResponseEntity<ApiError> reservationError(ReservationException e) {
        return ResponseEntity.status(e.getStatus()).body(new ApiError(e.getMessage()));
    }

    @ExceptionHandler({HttpMessageNotReadableException.class, MethodArgumentTypeMismatchException.class,
            MethodArgumentNotValidException.class})
    public ResponseEntity<ApiError> invalidInput(Exception e) {
        return ResponseEntity.badRequest().body(new ApiError("Invalid request"));
    }
}
