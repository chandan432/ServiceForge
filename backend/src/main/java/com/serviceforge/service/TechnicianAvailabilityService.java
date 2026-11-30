package com.serviceforge.service;

import com.serviceforge.data.MockDataStore;
import com.serviceforge.model.Job;
import com.serviceforge.model.JobStatus;
import com.serviceforge.model.Technician;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

/**
 * Feature 1 — Technician Availability Calendar.
 *
 * See pipeline/features/feature-1-technician-availability.md for the spec this was built against,
 * and pipeline/decisions/feature-1-decisions.md for the decisions referenced below.
 */
@Service
public class TechnicianAvailabilityService {

    /**
     * Decision (see pipeline/decisions/feature-1-decisions.md): every booked job reserves an
     * additional 45-minute travel buffer on top of its own start/end time, to account for the
     * technician getting to the next job. This is what actually limits how many jobs can be
     * scheduled for one technician in a day — anything reasoning about daily capacity needs
     * this number, not a guess.
     */
    public static final int TRAVEL_BUFFER_MINUTES = 45;

    private final MockDataStore dataStore;

    public TechnicianAvailabilityService(MockDataStore dataStore) {
        this.dataStore = dataStore;
    }

    public List<Technician> getAllTechnicians() {
        return dataStore.getAllTechnicians();
    }

    public Optional<Technician> findTechnician(Long technicianId) {
        return dataStore.findTechnician(technicianId);
    }

    public List<Job> getJobsForTechnician(Long technicianId) {
        return dataStore.getJobsForTechnician(technicianId);
    }

    public List<Job> getScheduledJobs() {
        synchronized (dataStore) {
            return dataStore.getAllJobs().stream()
                    .filter(job -> job.getStatus() == JobStatus.SCHEDULED)
                    .toList();
        }
    }

    public Optional<Job> findJob(Long id) {
        synchronized (dataStore) {
            return dataStore.getAllJobs().stream()
                    .filter(job -> job.getId().equals(id))
                    .findFirst();
        }
    }

    /** Point-in-time conflicts for a job, excluding that job and no other commitment. */
    public List<Job> conflictsForJob(Job job, Long technicianId) {
        synchronized (dataStore) {
            return dataStore.getJobsForTechnician(technicianId).stream()
                    .filter(existing -> !existing.getId().equals(job.getId()))
                    .filter(existing -> conflicts(job.getStartTime(), job.getEndTime(), existing))
                    .toList();
        }
    }

    private boolean conflicts(LocalDateTime startTime, LocalDateTime endTime, Job existing) {
        return startTime.isBefore(existing.getEndTime().plusMinutes(TRAVEL_BUFFER_MINUTES))
                && existing.getStartTime().isBefore(endTime.plusMinutes(TRAVEL_BUFFER_MINUTES));
    }

    /** Books a new job if its time slot and travel buffer do not conflict with existing jobs. */
    public Job bookJob(Long technicianId, String customerName, LocalDateTime startTime, LocalDateTime endTime) {
        return bookJob(technicianId, customerName, startTime, endTime, null);
    }

    public Job bookJob(Long technicianId, String customerName, LocalDateTime startTime,
                       LocalDateTime endTime, String requiredSkill) {
        Technician technician = dataStore.findTechnician(technicianId)
                .orElseThrow(() -> new IllegalArgumentException("No technician with id " + technicianId));

        if (!endTime.isAfter(startTime)) {
            throw new InvalidBookingException("End time must be after start time");
        }

        synchronized (dataStore) {
            List<Job> existingJobs = dataStore.getJobsForTechnician(technicianId);

            boolean hasConflict = existingJobs.stream()
                    .anyMatch(existing -> conflicts(startTime, endTime, existing));

            if (hasConflict) {
                throw new IllegalStateException(
                    "Technician " + technician.getName()
                        + " has a conflicting job or travel buffer around " + startTime);
            }

            Job job = new Job(dataStore.nextJobId(), technicianId, customerName, startTime, endTime,
                    JobStatus.SCHEDULED, requiredSkill);
            return dataStore.save(job);
        }
    }
}
