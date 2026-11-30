package com.serviceforge.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.serviceforge.data.MockDataStore;
import com.serviceforge.model.JobStatus;
import com.serviceforge.service.TechnicianAvailabilityService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.BEFORE_EACH_TEST_METHOD)
class Feature3DispatchDefinitionOfDoneTest {
    private final ObjectMapper json = new ObjectMapper();
    @Autowired
    private MockDataStore store;
    @Autowired
    private MockMvc mvc;
    private LocalDate seedDate;

    @BeforeEach
    void setUp() {
        seedDate = LocalDate.now();
    }

    // DoD 1: the original technician identities and regions plus seed skills.
    @Test
    void technicianSeedMappingsAndUnknownId() throws Exception {
        JsonNode all = read("/api/technicians");
        assertEquals(3, all.size());
        String[][] expected = {
                {"1", "Jordan Reyes", "North", "HVAC", "Electrical"},
                {"2", "Priya Nair", "South", "Plumbing", "HVAC"},
                {"3", "Sam Okafor", "East", "Electrical", "Appliance"}
        };
        for (String[] row : expected) {
            long id = Long.parseLong(row[0]);
            JsonNode technician = oneWithId(all, id);
            assertEquals(id, technician.path("id").longValue());
            assertEquals(row[1], technician.path("name").asText());
            assertEquals(row[2], technician.path("region").asText());
            assertEquals(List.of(row[3], row[4]), strings(technician.path("skills")));
            assertEquals(technician, read("/api/technicians/" + id));
        }
        assertError("/api/technicians/999", "No technician with id 999");
    }

    // DoD 2 and 6: scheduled list, detail, unknown, non-scheduled and empty cases.
    @Test
    void jobSeedMappingsScheduledListAndDetail() throws Exception {
        JsonNode all = read("/api/jobs");
        assertEquals(3, all.size());
        assertSeedJob(all, 1, "Acme Corp", 1, "09:00", "11:00", "HVAC");
        assertSeedJob(all, 2, "Northwind Traders", 1, "14:00", "15:30", "Electrical");
        assertSeedJob(all, 3, "Globex", 2, "10:00", "12:00", "Plumbing");
        for (JsonNode job : all) {
            assertEquals(job, read("/api/jobs/" + job.path("id").asLong()));
        }
        assertError("/api/jobs/999", "No job with id 999");

        store.getAllJobs().get(0).setStatus(JobStatus.COMPLETED);
        store.getAllJobs().get(1).setStatus(JobStatus.CANCELLED);
        JsonNode remaining = read("/api/jobs");
        assertEquals(1, remaining.size());
        assertEquals(3, remaining.get(0).path("id").asLong());
        assertEquals("COMPLETED", read("/api/jobs/1").path("status").asText());
        assertEquals("CANCELLED", read("/api/jobs/2").path("status").asText());
        store.getAllJobs().get(2).setStatus(JobStatus.COMPLETED);
        assertTrue(read("/api/jobs").isEmpty());
    }

    // DoD 3: seed and newly booked jobs are the same records across both read paths.
    @Test
    void technicianJobsAndDispatchReadsAgreeWithoutDuplicates() throws Exception {
        JsonNode all = read("/api/jobs");
        for (JsonNode job : all) {
            long technicianId = job.path("technicianId").asLong();
            JsonNode technicianJobs = read("/api/technicians/" + technicianId + "/jobs");
            assertEquals(job, oneWithId(technicianJobs, job.path("id").asLong()));
            assertAliasesAgree(job);
        }
        JsonNode booked = book(3, "New customer", "2035-01-15T10:00:00",
                "2035-01-15T11:00:00", ",\"requiredSkill\":\"Plumbing\"", 201);
        long id = booked.path("id").asLong();
        assertEquals(booked, oneWithId(read("/api/jobs"), id));
        assertEquals(booked, read("/api/jobs/" + id));
        assertEquals(booked, oneWithId(read("/api/technicians/3/jobs"), id));
        assertAliasesAgree(booked);
        assertEquals(4, read("/api/jobs").size());
        assertEquals(1, read("/api/technicians/3/jobs").size());
    }

    // DoD 4 and 6: omission is unknown and does not impose skill eligibility.
    @Test
    void legacyAndEnrichedBookingsPreserveOptionalSkill() throws Exception {
        JsonNode legacy = book(3, "Legacy", "2035-02-01T10:00:00",
                "2035-02-01T11:00:00", "", 201);
        assertTrue(legacy.has("requiredSkill"));
        assertTrue(legacy.get("requiredSkill").isNull());
        assertEquals(legacy, read("/api/jobs/" + legacy.path("id").asLong()));
        assertEquals(legacy, oneWithId(read("/api/jobs"), legacy.path("id").asLong()));
        JsonNode enriched = book(3, "Enriched", "2035-02-01T12:00:00",
                "2035-02-01T13:00:00", ",\"requiredSkill\":\"Plumbing\"", 201);
        assertEquals("Plumbing", enriched.path("requiredSkill").asText());
        assertEquals(enriched, read("/api/jobs/" + enriched.path("id").asLong()));
        assertEquals(enriched, oneWithId(read("/api/jobs"), enriched.path("id").asLong()));
    }

    // DoD 5: prior success/error behavior and different-start overlap in the new request path.
    // Feature 1's TechnicianAvailabilityServiceTest covers both buffer boundaries, invalid
    // windows and the shared-store concurrent check-and-save; it is run with this suite.
    @Test
    void existingBookingErrorsAndSchedulingRulesSurviveDispatchReads() throws Exception {
        assertError("/api/technicians/999/jobs", "No technician with id 999");
        assertTrue(read("/api/technicians/3/jobs").isEmpty());
        read("/api/jobs");
        read("/api/technicians/1");
        JsonNode initial = book(1, "First", "2035-03-01T10:00:00",
                "2035-03-01T11:00:00", "", 201);
        assertEquals("First", initial.path("customerName").asText());
        assertEquals(1, initial.path("technicianId").asLong());
        assertEquals("2035-03-01T10:00:00", initial.path("startTime").asText());
        assertEquals("2035-03-01T11:00:00", initial.path("endTime").asText());
        assertEquals("SCHEDULED", initial.path("status").asText());
        JsonNode overlap = book(1, "Overlap", "2035-03-01T10:30:00",
                "2035-03-01T11:30:00", ",\"requiredSkill\":\"HVAC\"", 409);
        assertTrue(overlap.path("message").asText().contains("conflicting"));
        JsonNode buffer = book(1, "Buffer", "2035-03-01T11:44:00",
                "2035-03-01T12:00:00", "", 409);
        assertTrue(buffer.path("message").asText().contains("conflicting"));
        book(1, "Boundary", "2035-03-01T11:45:00",
                "2035-03-01T12:30:00", ",\"requiredSkill\":\"HVAC\"", 201);
        JsonNode invalid = book(1, "Invalid", "2035-03-02T10:00:00",
                "2035-03-02T10:00:00", "", 400);
        assertEquals("End time must be after start time", invalid.path("message").asText());
        JsonNode backwards = book(1, "Backwards", "2035-03-02T10:00:00",
                "2035-03-02T09:00:00", ",\"requiredSkill\":\"HVAC\"", 400);
        assertEquals("End time must be after start time", backwards.path("message").asText());
        mvc.perform(post("/api/jobs").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest());
        JsonNode unknown = book(999, "Unknown", "2035-03-02T10:00:00",
                "2035-03-02T11:00:00", "", 404);
        assertEquals("No technician with id 999", unknown.path("message").asText());
        assertEquals(5, read("/api/jobs").size());
        assertEquals(45, TechnicianAvailabilityService.TRAVEL_BUFFER_MINUTES);
    }

    private void assertSeedJob(JsonNode all, long id, String customer, long technician,
                               String start, String end, String skill) {
        JsonNode job = oneWithId(all, id);
        assertTrue(job.path("id").isIntegralNumber());
        assertEquals(customer, job.path("customerName").asText());
        assertEquals(technician, job.path("technicianId").asLong());
        assertEquals("SCHEDULED", job.path("status").asText());
        assertEquals(LocalDateTime.parse(seedDate + "T" + start),
                LocalDateTime.parse(job.path("startTime").asText()));
        assertEquals(LocalDateTime.parse(seedDate + "T" + end),
                LocalDateTime.parse(job.path("endTime").asText()));
        assertEquals(skill, job.path("requiredSkill").asText());
        assertAliasesAgree(job);
    }

    private void assertAliasesAgree(JsonNode job) {
        if (job.has("windowStart")) assertEquals(job.get("startTime"), job.get("windowStart"));
        if (job.has("windowEnd")) assertEquals(job.get("endTime"), job.get("windowEnd"));
        if (job.has("assignedTechnicianId")) assertEquals(job.get("technicianId"), job.get("assignedTechnicianId"));
        if (job.has("jobId")) assertEquals(job.get("id"), job.get("jobId"));
    }

    private JsonNode read(String path) throws Exception {
        return body(mvc.perform(get(path)).andExpect(status().isOk()).andReturn());
    }

    private void assertError(String path, String message) throws Exception {
        JsonNode error = body(mvc.perform(get(path)).andExpect(status().isNotFound()).andReturn());
        assertEquals(message, error.path("message").asText());
    }

    private JsonNode book(long technician, String customer, String start, String end,
                          String extra, int expectedStatus) throws Exception {
        String request = "{\"technicianId\":" + technician + ",\"customerName\":\"" + customer
                + "\",\"startTime\":\"" + start + "\",\"endTime\":\"" + end + "\"" + extra + "}";
        return body(mvc.perform(post("/api/jobs").contentType(MediaType.APPLICATION_JSON).content(request))
                .andExpect(status().is(expectedStatus)).andReturn());
    }

    private JsonNode body(MvcResult result) throws Exception {
        return json.readTree(result.getResponse().getContentAsString());
    }

    private JsonNode oneWithId(JsonNode array, long id) {
        assertTrue(array.isArray());
        List<JsonNode> matches = new ArrayList<>();
        array.forEach(node -> { if (node.path("id").asLong() == id) matches.add(node); });
        assertEquals(1, matches.size(), "expected exactly one job/technician with id " + id);
        return matches.get(0);
    }

    private List<String> strings(JsonNode array) {
        assertTrue(array.isArray());
        List<String> values = new ArrayList<>();
        array.forEach(value -> values.add(value.asText()));
        return values;
    }
}
