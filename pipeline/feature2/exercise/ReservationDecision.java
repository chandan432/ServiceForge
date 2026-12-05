/**
 * Isolated decision-only exercise for plan T-03. Reserves nothing and mutates
 * nothing; the caller must hold the application's shared lock across lookup,
 * decision, preparation, and publication.
 */
public final class ReservationDecision {

    public enum Result {
        ELIGIBLE,
        JOB_NOT_SCHEDULED,
        INSUFFICIENT_STOCK
    }

    /** Current, already-locked view supplied by the caller. */
    public interface Snapshot {
        boolean isScheduledJob(long jobId);

        int availableQuantity(String sku);
    }

    private ReservationDecision() {
    }

    public static Result decide(Snapshot snapshot, long jobId, String sku, int quantity) {
        if (snapshot == null) {
            throw new IllegalArgumentException("snapshot is required");
        }
        if (jobId <= 0) {
            throw new IllegalArgumentException("jobId must be positive");
        }
        if (sku == null || sku.isBlank()) {
            throw new IllegalArgumentException("sku is required");
        }
        if (quantity <= 0) {
            throw new IllegalArgumentException("quantity must be positive");
        }

        if (!snapshot.isScheduledJob(jobId)) {
            return Result.JOB_NOT_SCHEDULED;
        }

        int available = snapshot.availableQuantity(sku);
        if (available < 0) {
            throw new IllegalArgumentException("available stock must not be negative");
        }
        return available >= quantity ? Result.ELIGIBLE : Result.INSUFFICIENT_STOCK;
    }
}
