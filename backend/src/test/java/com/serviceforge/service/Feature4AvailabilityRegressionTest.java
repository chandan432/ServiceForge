package com.serviceforge.service;

import com.serviceforge.data.MockDataStore;
import com.serviceforge.model.Job;
import com.serviceforge.model.JobStatus;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** Feature 4 DoD 2-3: exercise the adapter's actual shared scheduling predicate. */
class Feature4AvailabilityRegressionTest {
    private Job job(long id, long tech, LocalDateTime start, LocalDateTime end) {
        return new Job(id, tech, "fixture", start, end, JobStatus.SCHEDULED, "HVAC");
    }

    @Test
    void excludesOnlyTargetAndComparesBothHalfOpenBufferedIntervals() {
        MockDataStore store = new MockDataStore();
        TechnicianAvailabilityService service = new TechnicianAvailabilityService(store);
        LocalDateTime start = LocalDateTime.of(2030, 1, 2, 12, 0);
        Job target = job(1, 1, start, start.plusHours(1));
        store.save(target);
        store.save(job(2, 1, start.plusMinutes(15), start.plusMinutes(30)));
        store.save(job(3, 1, start.minusHours(1), start.minusMinutes(44)));
        store.save(job(4, 1, start.minusHours(2), start.minusMinutes(45)));
        store.save(job(5, 1, start.plusHours(1).plusMinutes(44), start.plusHours(2)));
        store.save(job(6, 1, start.plusHours(1).plusMinutes(45), start.plusHours(2).plusMinutes(30)));
        store.save(job(7, 2, start.plusMinutes(5), start.plusMinutes(50)));

        assertEquals(45, TechnicianAvailabilityService.TRAVEL_BUFFER_MINUTES);
        assertEquals(List.of(2L, 3L, 5L), service.conflictsForJob(target, 1L).stream().map(Job::getId).toList());
        assertEquals(List.of(7L), service.conflictsForJob(target, 2L).stream().map(Job::getId).toList());
        assertEquals(List.of(), service.conflictsForJob(target, 3L));
    }
}
