package com.serviceforge.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.serviceforge.data.MockDataStore;
import com.serviceforge.data.MockDataStore.InventoryState;
import com.serviceforge.dto.ReservePartRequest;
import com.serviceforge.model.Reservation;
import com.serviceforge.service.ReservationCritic;
import com.serviceforge.service.ReservationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** One test per Definition-of-Done item of Feature 5, in spec order (DOD-01 .. DOD-15). */
class Feature5LowStockDefinitionOfDoneTest {
    private static final String PATH = "/api/parts/below-threshold";
    private final ObjectMapper json = new ObjectMapper();
    private MockDataStore store;
    private ReservationService service;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        store = new MockDataStore();
        store.seed();
        service = new ReservationService(store, new ReservationCritic());
        mvc = MockMvcBuilders.standaloneSetup(new ReservationController(service)).build();
    }

    private JsonNode query(String threshold) throws Exception {
        MvcResult result = mvc.perform(get(PATH).param("threshold", threshold))
                .andExpect(status().isOk()).andReturn();
        return json.readTree(result.getResponse().getContentAsString());
    }

    private List<String> skus(JsonNode array) {
        List<String> skus = new ArrayList<>();
        array.forEach(n -> skus.add(n.get("sku").asText()));
        return skus;
    }

    private Reservation reserve(String id, int quantity) {
        return service.reserve(new ReservePartRequest(id, 1L, "FILTER-01", quantity, "owner", null))
                .result().originalResult();
    }

    // DOD-01
    @Test
    void seededCatalogueBelowSixReturnsBeltAndValveSortedWithExactFields() throws Exception {
        JsonNode body = query("6");
        assertTrue(body.isArray());
        assertEquals(List.of("BELT-01", "VALVE-01"), skus(body));
        assertEquals(5, body.get(0).get("availableQuantity").asInt());
        assertEquals("Drive belt", body.get(0).get("name").asText());
        assertEquals(0, body.get(1).get("availableQuantity").asInt());
        assertEquals("Valve", body.get(1).get("name").asText());
        for (JsonNode item : body) {
            Set<String> fields = new TreeSet<>();
            item.fieldNames().forEachRemaining(fields::add);
            assertEquals(Set.of("availableQuantity", "name", "sku"), fields);
        }
    }

    // DOD-02
    @Test
    void comparisonIsStrict() throws Exception {
        assertEquals(List.of("VALVE-01"), skus(query("5")));
        assertEquals(List.of("BELT-01", "FILTER-01", "VALVE-01"), skus(query("11")));
    }

    // DOD-03
    @Test
    void thresholdZeroAndThresholdNoPartIsBelowReturnEmptyArray() throws Exception {
        mvc.perform(get(PATH).param("threshold", "0")).andExpect(status().isOk())
                .andExpect(content().json("[]", true));
        // Stock can never be negative, so even after draining FILTER-01 no part is below 0.
        reserve("drain", 10);
        mvc.perform(get(PATH).param("threshold", "0")).andExpect(status().isOk())
                .andExpect(content().json("[]", true));
    }

    // DOD-04
    @Test
    void zeroQuantityPartIsListedWhenThresholdPositive() throws Exception {
        JsonNode body = query("1");
        assertEquals(List.of("VALVE-01"), skus(body));
        assertEquals(0, body.get(0).get("availableQuantity").asInt());
    }

    // DOD-05
    @Test
    void reservationReducesAndReleaseRestoresListing() throws Exception {
        Reservation held = reserve("six", 6);
        JsonNode during = query("5");
        assertEquals(List.of("FILTER-01", "VALVE-01"), skus(during));
        assertEquals(4, during.get(0).get("availableQuantity").asInt());
        service.release(held.id(), "owner");
        assertEquals(List.of("VALVE-01"), skus(query("5")));
    }

    // DOD-06
    @Test
    void expiredHoldRestoresQuantityOnceOnNextQuery() throws Exception {
        Reservation held = reserve("expiring", 6);
        // Hold still live (expires in the future): FILTER-01 is listed at 4.
        setExpiry(held.id(), Instant.now().plus(Duration.ofMinutes(5)));
        assertEquals(List.of("FILTER-01", "VALVE-01"), skus(query("5")));
        // Hold now due: the next query restores stock once.
        setExpiry(held.id(), Instant.now().minusSeconds(1));
        assertEquals(List.of("VALVE-01"), skus(query("5")));
        assertEquals(List.of("VALVE-01"), skus(query("5")));
        assertEquals(10, service.availability("FILTER-01").availableQuantity());
        assertEquals(List.of("BELT-01", "VALVE-01"), skus(query("6")));
        assertEquals(10, service.availability("FILTER-01").availableQuantity());
        assertEquals(com.serviceforge.model.ReservationStatus.EXPIRED,
                store.inventory().reservations().get(held.id()).status());
    }

    // Test fixture adjustment (same technique as Feature 2's tests): change only the hold's timestamps.
    private void setExpiry(String id, Instant expiresAt) {
        synchronized (store) {
            InventoryState state = store.inventory();
            Reservation r = state.reservations().get(id);
            Reservation adjusted = new Reservation(r.id(), r.jobId(), r.sku(), r.quantity(), r.owner(),
                    r.requestId(), expiresAt.minus(Duration.ofMinutes(15)), expiresAt, r.notes(), r.status());
            Map<String, Reservation> reservations = new HashMap<>(state.reservations());
            reservations.put(id, adjusted);
            store.publishInventory(new InventoryState(state.parts(), reservations, state.requests(),
                    state.batchRequests()));
        }
    }

    // DOD-07
    @Test
    void missingBlankNonNumericDecimalOrNegativeThresholdIsBadRequestNamingParameter() throws Exception {
        InventoryState before = store.inventory();
        reserve("pre", 2);
        InventoryState snapshot = store.inventory();
        String[] invalid = {"", " ", "abc", "1.5", "-1", "1e3", "5 6"};
        for (String value : invalid) {
            mvc.perform(get(PATH).param("threshold", value)).andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("threshold")));
        }
        mvc.perform(get(PATH)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("threshold")));
        assertSame(snapshot, store.inventory());
        assertEquals(snapshot, store.inventory());
        assertNotEquals(before, snapshot); // sanity: the pre-reservation did change state
        assertEquals(1, store.inventory().requests().size());
        assertEquals(1, store.inventory().reservations().size());
        assertEquals(8, service.availability("FILTER-01").availableQuantity());
    }

    // DOD-08
    @Test
    void thresholdAboveIntegerRangeIsBadRequestNotServerError() throws Exception {
        for (String value : new String[] {"2147483648", "99999999999", "99999999999999999999999"}) {
            mvc.perform(get(PATH).param("threshold", value)).andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.message").isString());
        }
        // The largest valid int still works and lists every part.
        assertEquals(3, query("2147483647").size());
    }

    // DOD-09
    @Test
    void repeatedQueriesAreIdenticalAndHaveNoSideEffects() throws Exception {
        reserve("fixture", 3);
        InventoryState before = store.inventory();
        String first = mvc.perform(get(PATH).param("threshold", "8")).andReturn().getResponse().getContentAsString();
        for (int i = 0; i < 50; i++) {
            String again = mvc.perform(get(PATH).param("threshold", "8")).andReturn().getResponse().getContentAsString();
            assertEquals(first, again);
        }
        InventoryState after = store.inventory();
        assertEquals(before, after);
        assertEquals(1, after.reservations().size());
        assertEquals(1, after.requests().size());
        assertTrue(after.batchRequests().isEmpty());
        assertEquals(7, service.availability("FILTER-01").availableQuantity());
    }

    // DOD-10
    @Test
    void quantitiesEqualSingleSkuEndpointAtSameMoment() throws Exception {
        reserve("held", 4);
        JsonNode body = query("1000");
        assertEquals(3, body.size());
        for (JsonNode item : body) {
            String sku = item.get("sku").asText();
            mvc.perform(get("/api/parts/" + sku)).andExpect(status().isOk())
                    .andExpect(jsonPath("$.availableQuantity").value(item.get("availableQuantity").asInt()))
                    .andExpect(jsonPath("$.name").value(item.get("name").asText()));
        }
    }

    // DOD-11
    @Test
    void concurrentQueriesDuringConcurrentReservationsNeverSeeNegativeOrInconsistentStock() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(6);
        try {
            List<Future<?>> futures = new ArrayList<>();
            for (int i = 0; i < 12; i++) {
                final int n = i;
                futures.add(pool.submit((Callable<Void>) () -> {
                    try {
                        service.reserve(new ReservePartRequest("c-" + n, 1L, "FILTER-01", 1, "owner", null));
                    } catch (com.serviceforge.service.ReservationException expected) {
                        // The 11th and 12th request legitimately find no stock.
                    }
                    return null;
                }));
            }
            for (int i = 0; i < 3; i++) {
                futures.add(pool.submit((Callable<Void>) () -> {
                    for (int j = 0; j < 100; j++) {
                        JsonNode body = json.readTree(mvc.perform(get(PATH).param("threshold", "1000"))
                                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
                        assertEquals(3, body.size());
                        for (JsonNode item : body) {
                            int q = item.get("availableQuantity").asInt();
                            assertTrue(q >= 0 && q <= 10, "inconsistent quantity " + q);
                        }
                    }
                    return null;
                }));
            }
            for (Future<?> f : futures) f.get(30, TimeUnit.SECONDS);
        } finally {
            pool.shutdownNow();
        }
        assertEquals(0, service.availability("FILTER-01").availableQuantity());
        assertEquals(10, store.inventory().reservations().size());
    }

    // DOD-12
    @Test
    void literalPathDoesNotShadowSingleSkuLookup() throws Exception {
        mvc.perform(get("/api/parts/FILTER-01")).andExpect(status().isOk())
                .andExpect(jsonPath("$.sku").value("FILTER-01"))
                .andExpect(jsonPath("$.availableQuantity").value(10));
        mvc.perform(get("/api/parts/UNKNOWN-99")).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").isString());
    }

    // DOD-13
    @Test
    void onlyGetIsAllowedAndOtherMethodsChangeNothing() throws Exception {
        InventoryState before = store.inventory();
        mvc.perform(post(PATH).param("threshold", "6").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isMethodNotAllowed());
        mvc.perform(put(PATH).param("threshold", "6").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isMethodNotAllowed());
        mvc.perform(patch(PATH).param("threshold", "6").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isMethodNotAllowed());
        mvc.perform(delete(PATH).param("threshold", "6")).andExpect(status().isMethodNotAllowed());
        assertEquals(before, store.inventory());
    }

    // DOD-14
    @Test
    void existingResponsesUnchanged() throws Exception {
        // Existing endpoint shapes and statuses are unchanged (the full Feature 1-4 suites are run by the orchestrator).
        String catalogue = mvc.perform(get("/api/parts")).andExpect(status().isOk()).andReturn()
                .getResponse().getContentAsString();
        JsonNode parts = json.readTree(catalogue);
        assertEquals(List.of("BELT-01", "FILTER-01", "VALVE-01"), skus(parts));
        for (JsonNode part : parts) {
            Set<String> fields = new TreeSet<>();
            part.fieldNames().forEachRemaining(fields::add);
            assertEquals(Set.of("availableQuantity", "name", "sku"), fields);
        }
        mvc.perform(post("/api/parts").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isMethodNotAllowed());
    }

    // DOD-15
    @Test
    void noBufferOrSchedulingCodeUsedForStock() throws Exception {
        // No scheduling / travel-buffer code is used by the stock code path.
        for (String file : new String[] {
                "src/main/java/com/serviceforge/service/ReservationService.java",
                "src/main/java/com/serviceforge/controller/ReservationController.java"}) {
            String source = readSource(file);
            assertFalse(source.contains("TRAVEL_BUFFER"), file + " must not reference the travel buffer");
            assertFalse(source.contains("TechnicianAvailabilityService"), file + " must not use scheduling");
            assertFalse(source.contains("45"), file + " must not use the 45-minute buffer value");
        }
    }

    private static String readSource(String relative) throws IOException {
        return Files.readString(Path.of(relative));
    }
}
