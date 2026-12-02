package com.serviceforge.data;

import com.serviceforge.model.Job;
import com.serviceforge.model.JobStatus;
import com.serviceforge.model.Technician;
import com.serviceforge.model.Part;
import com.serviceforge.model.Reservation;
import com.serviceforge.dto.ReservePartRequest;
import com.serviceforge.dto.ReservePartsRequest;
import jakarta.annotation.PostConstruct;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import java.util.stream.Collectors;

/**
 * In-memory mock data store. There is no real database in this repo (see AGENTS.md) —
 * everything here resets on restart, which is expected for a training boilerplate.
 */
@Component
public class MockDataStore {

    private final List<Technician> technicians = new ArrayList<>();
    private final List<Job> jobs = new ArrayList<>();
    private final AtomicLong jobIdSequence = new AtomicLong(1);
    public record RequestResult(ReservePartRequest request, Reservation original) {}
    public record BatchRequestResult(ReservePartsRequest request, List<Reservation> original) {
        public BatchRequestResult {
            original = List.copyOf(original);
        }
    }
    public record InventoryState(Map<String, Part> parts, Map<String, Reservation> reservations,
                                 Map<String, RequestResult> requests,
                                 Map<String, BatchRequestResult> batchRequests) {
        public InventoryState {
            parts = Map.copyOf(parts);
            reservations = Map.copyOf(reservations);
            requests = Map.copyOf(requests);
            batchRequests = Map.copyOf(batchRequests);
        }
    }

    // Access and replacement are performed only while synchronized on this store.
    private InventoryState inventory = new InventoryState(Map.of(), Map.of(), Map.of(), Map.of());

    public synchronized InventoryState inventory() {
        return inventory;
    }

    public synchronized void publishInventory(InventoryState state) {
        inventory = state;
    }

    @PostConstruct
    public synchronized void seed() {
        inventory = new InventoryState(Map.of(
                "FILTER-01", new Part("FILTER-01", "Air filter", 10),
                "BELT-01", new Part("BELT-01", "Drive belt", 5),
                "VALVE-01", new Part("VALVE-01", "Valve", 0)), Map.of(), Map.of(), Map.of());
        technicians.add(new Technician(1L, "Jordan Reyes", "North", List.of("HVAC", "Electrical")));
        technicians.add(new Technician(2L, "Priya Nair", "South", List.of("Plumbing", "HVAC")));
        technicians.add(new Technician(3L, "Sam Okafor", "East", List.of("Electrical", "Appliance")));

        // Seed a couple of non-overlapping jobs so the calendar isn't empty on first run.
        jobs.add(new Job(nextJobId(), 1L, "Acme Corp",
                LocalDateTime.now().withHour(9).withMinute(0).withSecond(0).withNano(0),
                LocalDateTime.now().withHour(11).withMinute(0).withSecond(0).withNano(0),
                JobStatus.SCHEDULED, "HVAC"));
        jobs.add(new Job(nextJobId(), 1L, "Northwind Traders",
                LocalDateTime.now().withHour(14).withMinute(0).withSecond(0).withNano(0),
                LocalDateTime.now().withHour(15).withMinute(30).withSecond(0).withNano(0),
                JobStatus.SCHEDULED, "Electrical"));
        jobs.add(new Job(nextJobId(), 2L, "Globex", LocalDateTime.now().withHour(10).withMinute(0).withSecond(0).withNano(0),
                LocalDateTime.now().withHour(12).withMinute(0).withSecond(0).withNano(0),
                JobStatus.SCHEDULED, "Plumbing"));
    }

    public List<Technician> getAllTechnicians() {
        return Collections.unmodifiableList(technicians);
    }

    public Optional<Technician> findTechnician(Long id) {
        return technicians.stream().filter(t -> t.getId().equals(id)).findFirst();
    }

    public synchronized List<Job> getJobsForTechnician(Long technicianId) {
        return jobs.stream()
                .filter(j -> j.getTechnicianId().equals(technicianId))
                .collect(Collectors.toList());
    }

    public synchronized List<Job> getAllJobs() {
        return List.copyOf(jobs);
    }

    public synchronized Job save(Job job) {
        jobs.add(job);
        return job;
    }

    public Long nextJobId() {
        return jobIdSequence.getAndIncrement();
    }
}
