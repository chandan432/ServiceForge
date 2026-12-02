public final class ReservationDecision {
    private ReservationDecision() {
    }

    public interface Snapshot {
        boolean isScheduledJob(long jobId);

        int availableQuantity(String sku);
    }

    public enum Decision {
        ELIGIBLE,
        JOB_NOT_SCHEDULED,
        INSUFFICIENT_STOCK
    }

    public static Decision decide(Snapshot snapshot, long jobId, String sku, int quantity) {
        if (snapshot == null) {
            throw new IllegalArgumentException("snapshot must not be null");
        }
        if (jobId <= 0) {
            throw new IllegalArgumentException("jobId must be positive");
        }
        if (sku == null || sku.isBlank()) {
            throw new IllegalArgumentException("sku must not be blank");
        }
        if (quantity <= 0) {
            throw new IllegalArgumentException("quantity must be positive");
        }

        if (!snapshot.isScheduledJob(jobId)) {
            return Decision.JOB_NOT_SCHEDULED;
        }

        int availableQuantity = snapshot.availableQuantity(sku);
        if (availableQuantity < 0) {
            throw new IllegalArgumentException("available stock must not be negative");
        }
        return availableQuantity >= quantity
                ? Decision.ELIGIBLE
                : Decision.INSUFFICIENT_STOCK;
    }
}
