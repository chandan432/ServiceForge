package com.serviceforge.service;

import com.serviceforge.data.MockDataStore.InventoryState;
import com.serviceforge.model.Job;
import com.serviceforge.model.JobStatus;
import com.serviceforge.model.Part;
import com.serviceforge.model.Reservation;
import com.serviceforge.model.ReservationStatus;
import org.springframework.stereotype.Component;

/** Local, deterministic check; notes are deliberately not interpreted. */
@Component
public class ReservationCritic {
    public boolean passes(Reservation reservation, Job job, InventoryState state) {
        Part part = state.parts().get(reservation.sku());
        return reservation.status() == ReservationStatus.HELD
                && job != null && job.getStatus() == JobStatus.SCHEDULED
                && part != null && part.availableQuantity() >= 0
                && reservation.quantity() > 0;
    }
}
