package com.serviceforge.controller;

import com.serviceforge.data.MockDataStore;
import com.serviceforge.service.TechnicianAvailabilityService;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class JobControllerTest {

    @Test
    void invalidTimeRangeReturnsBadRequestWithApiError() throws Exception {
        MockDataStore store = new MockDataStore();
        store.seed();
        JobController controller = new JobController(new TechnicianAvailabilityService(store));
        MockMvc mvc = MockMvcBuilders.standaloneSetup(controller).build();

        mvc.perform(post("/api/jobs")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"technicianId":1,"customerName":"Customer",
                         "startTime":"2030-01-15T10:00:00","endTime":"2030-01-15T09:00:00"}
                        """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("End time must be after start time"));
    }
}
