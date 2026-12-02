package com.serviceforge.controller;

import com.serviceforge.data.MockDataStore;
import com.serviceforge.service.ReservationCritic;
import com.serviceforge.service.ReservationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class Feature2RestDefinitionOfDoneTest {
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        MockDataStore store = new MockDataStore();
        store.seed();
        mvc = MockMvcBuilders.standaloneSetup(new ReservationController(
                new ReservationService(store, new ReservationCritic()))).build();
    }

    @Test
    void apiErrorsForInvalidUnknownAndInsufficientRequests() throws Exception {
        String[] invalid = {
                "{", "[]", "null", "{}",
                "{\"requestId\":\"x\",\"jobId\":1,\"sku\":\"FILTER-01\",\"quantity\":1.5,\"user\":\"u\"}",
                "{\"requestId\":\"x\",\"jobId\":1,\"sku\":\"FILTER-01\",\"quantity\":0,\"user\":\"u\"}",
                "{\"requestId\":42,\"jobId\":1,\"sku\":\"FILTER-01\",\"quantity\":1,\"user\":\"u\"}",
                "{\"requestId\":\"x\",\"jobId\":1,\"sku\":\"FILTER-01\",\"quantity\":2147483648,\"user\":\"u\"}"
        };
        for (String body : invalid) {
            mvc.perform(post("/api/reservations").contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").isString());
        }
        mvc.perform(post("/api/reservations").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"requestId\":\"x\",\"jobId\":999,\"sku\":\"FILTER-01\",\"quantity\":1,\"user\":\"u\"}"))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.message").isString());
        mvc.perform(post("/api/reservations").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"requestId\":\"x\",\"jobId\":1,\"sku\":\"MISSING\",\"quantity\":1,\"user\":\"u\"}"))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.message").isString());
        mvc.perform(post("/api/reservations").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"requestId\":\"x\",\"jobId\":1,\"sku\":\"FILTER-01\",\"quantity\":12,\"user\":\"u\"}"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.message", containsString("available quantity: 10")))
                .andExpect(jsonPath("$.message", containsString("short quantity: 2")));
        mvc.perform(post("/api/reservations").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"requestId\":\"x\",\"jobId\":1,\"sku\":\"VALVE-01\",\"quantity\":1,\"user\":\"u\"}"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.message", containsString("unavailable")));
        mvc.perform(get("/api/parts/MISSING")).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").isString());
        mvc.perform(get("/api/jobs/not-a-number/reservations")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").isString());
    }

    @Test
    void apiCatalogueReservationAndJobListReflectSameInventory() throws Exception {
        mvc.perform(get("/api/parts"))
                .andExpect(status().isOk()).andExpect(jsonPath("$[?(@.sku == 'FILTER-01')].name").value("Air filter"))
                .andExpect(jsonPath("$[?(@.sku == 'VALVE-01')].availableQuantity").value(0));
        mvc.perform(post("/api/parts").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isMethodNotAllowed());
        String request = "{\"requestId\":\"http\",\"jobId\":1,\"sku\":\"FILTER-01\",\"quantity\":2,\"user\":\"u\"}";
        mvc.perform(post("/api/reservations").contentType(MediaType.APPLICATION_JSON).content(request))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.originalResult.quantity").value(2))
                .andExpect(jsonPath("$.currentStatus").value("HELD"));
        mvc.perform(post("/api/reservations").contentType(MediaType.APPLICATION_JSON).content(request))
                .andExpect(status().isOk()).andExpect(jsonPath("$.currentStatus").value("HELD"));
        mvc.perform(get("/api/parts/FILTER-01")).andExpect(status().isOk())
                .andExpect(jsonPath("$.availableQuantity").value(8));
        mvc.perform(get("/api/jobs/1/reservations")).andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1)).andExpect(jsonPath("$[0].requestId").value("http"));
    }

    @Test
    void batchEndpointReturnsAllReservationsAndDoesNotPartiallyMutateOnFailure() throws Exception {
        String batch = "{\"requestId\":\"batch-http\",\"jobId\":1,\"user\":\"u\","
                + "\"items\":[{\"sku\":\"FILTER-01\",\"quantity\":2},"
                + "{\"sku\":\"BELT-01\",\"quantity\":1}]}";
        mvc.perform(post("/api/reservations/batch").contentType(MediaType.APPLICATION_JSON).content(batch))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.reservations.length()").value(2))
                .andExpect(jsonPath("$.reservations[0].currentStatus").value("HELD"));
        mvc.perform(post("/api/reservations/batch").contentType(MediaType.APPLICATION_JSON).content(batch))
                .andExpect(status().isOk()).andExpect(jsonPath("$.reservations.length()").value(2));

        String failure = "{\"requestId\":\"batch-failure\",\"jobId\":1,\"user\":\"u\","
                + "\"items\":[{\"sku\":\"FILTER-01\",\"quantity\":2},"
                + "{\"sku\":\"VALVE-01\",\"quantity\":1}]}";
        mvc.perform(post("/api/reservations/batch").contentType(MediaType.APPLICATION_JSON).content(failure))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.message", containsString("VALVE-01")));
        mvc.perform(get("/api/parts/FILTER-01")).andExpect(status().isOk())
                .andExpect(jsonPath("$.availableQuantity").value(8));
        mvc.perform(get("/api/jobs/1/reservations")).andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));
    }

    @Test
    void batchEndpointRejectsMalformedAndDuplicateSkuItems() throws Exception {
        String[] invalid = {
                "[]", "{}", "{\"requestId\":\"x\",\"jobId\":1,\"user\":\"u\",\"items\":[]}",
                "{\"requestId\":\"x\",\"jobId\":1,\"user\":\"u\",\"items\":[{\"sku\":\"FILTER-01\",\"quantity\":1.5}]}"
        };
        for (String body : invalid) {
            mvc.perform(post("/api/reservations/batch").contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").isString());
        }
        String duplicate = "{\"requestId\":\"x\",\"jobId\":1,\"user\":\"u\",\"items\":["
                + "{\"sku\":\"FILTER-01\",\"quantity\":1},{\"sku\":\"FILTER-01\",\"quantity\":2}]}";
        mvc.perform(post("/api/reservations/batch").contentType(MediaType.APPLICATION_JSON).content(duplicate))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message", containsString("Duplicate SKU")));
    }
}
