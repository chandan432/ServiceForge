package com.serviceforge.controller;

import com.serviceforge.dto.ApiError;
import com.serviceforge.dto.BookJobRequest;
import com.serviceforge.dto.JobAvailability;
import com.serviceforge.model.Job;
import com.serviceforge.model.JobStatus;
import com.serviceforge.service.InvalidBookingException;
import com.serviceforge.service.TechnicianAvailabilityService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/jobs")
public class JobController {

    private final TechnicianAvailabilityService availabilityService;

    public JobController(TechnicianAvailabilityService availabilityService) {
        this.availabilityService = availabilityService;
    }

    @GetMapping
    public ResponseEntity<List<Job>> getScheduledJobs() {
        return ResponseEntity.ok(availabilityService.getScheduledJobs());
    }

    @GetMapping("/{id}")
    public ResponseEntity<?> getJob(@PathVariable Long id) {
        return availabilityService.findJob(id)
                .<ResponseEntity<?>>map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.status(404).body(new ApiError("No job with id " + id)));
    }

    @GetMapping("/{id}/availability/{technicianId}")
    public ResponseEntity<?> availability(@PathVariable Long id, @PathVariable Long technicianId) {
        var job = availabilityService.findJob(id);
        if (job.isEmpty()) {
            return ResponseEntity.status(404).body(new ApiError("No job with id " + id));
        }
        if (availabilityService.findTechnician(technicianId).isEmpty()) {
            return ResponseEntity.status(404).body(new ApiError("No technician with id " + technicianId));
        }
        if (job.get().getStatus() != JobStatus.SCHEDULED) {
            return ResponseEntity.badRequest().body(new ApiError("Job is not scheduled"));
        }
        var conflicts = availabilityService.conflictsForJob(job.get(), technicianId).stream()
                .map(conflict -> new JobAvailability.Conflict(
                        conflict.getId(), conflict.getStartTime(), conflict.getEndTime()))
                .toList();
        return ResponseEntity.ok(new JobAvailability(id, technicianId, conflicts));
    }

    @PostMapping
    public ResponseEntity<?> bookJob(@Valid @RequestBody BookJobRequest request) {
        try {
            Job job = availabilityService.bookJob(
                    request.getTechnicianId(),
                    request.getCustomerName(),
                    request.getStartTime(),
                    request.getEndTime(),
                    request.getRequiredSkill());
            return ResponseEntity.status(201).body(job);
        } catch (InvalidBookingException e) {
            return ResponseEntity.badRequest().body(new ApiError(e.getMessage()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(404).body(new ApiError(e.getMessage()));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(409).body(new ApiError(e.getMessage()));
        }
    }
}
