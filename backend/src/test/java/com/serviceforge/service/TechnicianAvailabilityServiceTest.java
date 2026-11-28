package com.serviceforge.service;

import com.serviceforge.data.MockDataStore;
import com.serviceforge.model.Job;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Unit tests for technician booking and availability conflicts. */
class TechnicianAvailabilityServiceTest {

    private MockDataStore dataStore;
    private TechnicianAvailabilityService service;

    @BeforeEach
    void setUp() {
        dataStore = new MockDataStore();
        dataStore.seed();
        service = new TechnicianAvailabilityService(dataStore);
    }

    @Test
    void booksAJobForAnAvailableTechnician() {
        LocalDateTime start = LocalDateTime.now().withHour(16).withMinute(30).withSecond(0).withNano(0);
        LocalDateTime end = start.plusHours(1);

        Job job = service.bookJob(1L, "New Customer", start, end);

        assertEquals("New Customer", job.getCustomerName());
        assertEquals(1L, job.getTechnicianId());
    }

    @Test
    void rejectsABookingAtAnIdenticalStartTimeAsAnExistingJob() {
        LocalDateTime start = LocalDateTime.now().withHour(9).withMinute(0).withSecond(0).withNano(0);
        LocalDateTime end = start.plusHours(1);
        // Technician 1 already has a seeded job starting at 09:00 (see MockDataStore.seed()).

        assertThrows(IllegalStateException.class, () -> service.bookJob(1L, "Conflicting Customer", start, end));
    }

    @Test
    void rejectsBookingWhenJobIntervalsOverlapEvenIfStartTimesDiffer() {
        LocalDateTime start = LocalDateTime.now().withHour(10).withMinute(0).withSecond(0).withNano(0);
        LocalDateTime end = start.plusHours(2);

        assertThrows(IllegalStateException.class, () -> service.bookJob(1L, "Overlapping Customer", start, end));
    }

    @Test
    void rejectsBookingWithinTravelBufferAfterExistingJob() {
        LocalDateTime start = LocalDateTime.now().withHour(11).withMinute(30).withSecond(0).withNano(0);
        LocalDateTime end = start.plusHours(1);

        assertThrows(IllegalStateException.class, () -> service.bookJob(1L, "Travel Buffer Customer", start, end));
    }

    @Test
    void rejectsBookingThatEndsInsideTravelBufferBeforeExistingJob() {
        LocalDateTime start = LocalDateTime.now().withHour(12).withMinute(30).withSecond(0).withNano(0);
        LocalDateTime end = start.plusHours(1);

        assertThrows(IllegalStateException.class, () -> service.bookJob(1L, "Before Existing Job Customer", start, end));
    }

    @Test
    void allowsBookingWhenExistingJobsTravelBufferHasExpired() {
        LocalDateTime start = LocalDateTime.now().withHour(11).withMinute(45).withSecond(0).withNano(0);
        LocalDateTime end = start.plusHours(1);

        Job job = service.bookJob(1L, "Available Customer", start, end);

        assertEquals("Available Customer", job.getCustomerName());
    }

    @Test
    void throwsForAnUnknownTechnician() {
        LocalDateTime start = LocalDateTime.now().plusDays(1);
        LocalDateTime end = start.plusHours(1);

        assertThrows(IllegalArgumentException.class, () -> service.bookJob(999L, "Nobody", start, end));
    }

    @Test
    void rejectsZeroLengthAndBackwardsBookingsWithoutSaving() {
        LocalDateTime start = LocalDateTime.now().plusDays(2);
        int originalCount = dataStore.getAllJobs().size();

        assertThrows(InvalidBookingException.class, () -> service.bookJob(1L, "Zero length", start, start));
        assertThrows(InvalidBookingException.class, () -> service.bookJob(1L, "Backwards", start, start.minusHours(1)));
        assertEquals(originalCount, dataStore.getAllJobs().size());
    }

    @Test
    void competingBookingsForTheSameTechnicianCreateOnlyOneJob() throws Exception {
        int attempts = 16;
        ExecutorService executor = Executors.newFixedThreadPool(attempts);
        CountDownLatch ready = new CountDownLatch(attempts);
        CountDownLatch start = new CountDownLatch(1);
        LocalDateTime slot = LocalDateTime.now().plusDays(2);
        int originalCount = dataStore.getAllJobs().size();
        TechnicianAvailabilityService anotherService = new TechnicianAvailabilityService(dataStore);
        List<Future<Boolean>> results = new ArrayList<>();

        try {
            for (int i = 0; i < attempts; i++) {
                TechnicianAvailabilityService caller = i % 2 == 0 ? service : anotherService;
                results.add(executor.submit(() -> {
                    ready.countDown();
                    if (!start.await(5, TimeUnit.SECONDS)) {
                        throw new IllegalStateException("Timed out waiting to start booking");
                    }
                    try {
                        caller.bookJob(1L, "Concurrent customer", slot, slot.plusHours(1));
                        return true;
                    } catch (IllegalStateException conflict) {
                        return false;
                    }
                }));
            }
            assertTrue(ready.await(5, TimeUnit.SECONDS));
            start.countDown();
            int successful = 0;
            for (Future<Boolean> result : results) {
                if (result.get(10, TimeUnit.SECONDS)) {
                    successful++;
                }
            }
            assertEquals(1, successful);
            assertEquals(originalCount + 1, dataStore.getAllJobs().size());
        } finally {
            start.countDown();
            executor.shutdownNow();
        }
    }
}
