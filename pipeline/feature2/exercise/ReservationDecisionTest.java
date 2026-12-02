public final class ReservationDecisionTest {
    private ReservationDecisionTest() {
    }

    public static void main(String[] args) {
        exactStockIsEligible();
        shortStockIsInsufficient();
        unscheduledJobIsRejectedBeforeStockLookup();
        invalidInputsAreRejected();
        lookupFailurePropagates();
        System.out.println("All ReservationDecision tests passed.");
    }

    private static void exactStockIsEligible() {
        ReservationDecision.Decision result = ReservationDecision.decide(
                snapshot(true, 3), 12, "FILTER-1", 3);
        assertEquals(ReservationDecision.Decision.ELIGIBLE, result, "exact stock");
    }

    private static void shortStockIsInsufficient() {
        ReservationDecision.Decision result = ReservationDecision.decide(
                snapshot(true, 2), 12, "FILTER-1", 3);
        assertEquals(ReservationDecision.Decision.INSUFFICIENT_STOCK, result, "short stock");
    }

    private static void unscheduledJobIsRejectedBeforeStockLookup() {
        ReservationDecision.Snapshot unscheduled = new ReservationDecision.Snapshot() {
            @Override
            public boolean isScheduledJob(long jobId) {
                return false;
            }

            @Override
            public int availableQuantity(String sku) {
                throw new AssertionError("stock must not be looked up for an unscheduled job");
            }
        };
        ReservationDecision.Decision result = ReservationDecision.decide(
                unscheduled, 12, "FILTER-1", 1);
        assertEquals(ReservationDecision.Decision.JOB_NOT_SCHEDULED, result, "unscheduled job");
    }

    private static void invalidInputsAreRejected() {
        expectIllegalArgument(() -> ReservationDecision.decide(null, 12, "FILTER-1", 1));
        expectIllegalArgument(() -> ReservationDecision.decide(snapshot(true, 1), 0, "FILTER-1", 1));
        expectIllegalArgument(() -> ReservationDecision.decide(snapshot(true, 1), -1, "FILTER-1", 1));
        expectIllegalArgument(() -> ReservationDecision.decide(snapshot(true, 1), 12, null, 1));
        expectIllegalArgument(() -> ReservationDecision.decide(snapshot(true, 1), 12, " \t ", 1));
        expectIllegalArgument(() -> ReservationDecision.decide(snapshot(true, 1), 12, "FILTER-1", 0));
        expectIllegalArgument(() -> ReservationDecision.decide(snapshot(true, 1), 12, "FILTER-1", -1));
        expectIllegalArgument(() -> ReservationDecision.decide(snapshot(true, -1), 12, "FILTER-1", 1));
    }

    private static void lookupFailurePropagates() {
        IllegalStateException failure = new IllegalStateException("snapshot lookup failed");
        ReservationDecision.Snapshot brokenSnapshot = new ReservationDecision.Snapshot() {
            @Override
            public boolean isScheduledJob(long jobId) {
                return true;
            }

            @Override
            public int availableQuantity(String sku) {
                throw failure;
            }
        };

        try {
            ReservationDecision.decide(brokenSnapshot, 12, "FILTER-1", 1);
            throw new AssertionError("expected lookup failure");
        } catch (IllegalStateException actual) {
            if (actual != failure) {
                throw new AssertionError("lookup failure was replaced", actual);
            }
        }
    }

    private static ReservationDecision.Snapshot snapshot(boolean scheduled, int availableQuantity) {
        return new ReservationDecision.Snapshot() {
            @Override
            public boolean isScheduledJob(long jobId) {
                return scheduled;
            }

            @Override
            public int availableQuantity(String sku) {
                return availableQuantity;
            }
        };
    }

    private static void expectIllegalArgument(Runnable action) {
        try {
            action.run();
        } catch (IllegalArgumentException expected) {
            return;
        }
        throw new AssertionError("expected IllegalArgumentException");
    }

    private static void assertEquals(
            ReservationDecision.Decision expected,
            ReservationDecision.Decision actual,
            String description) {
        if (expected != actual) {
            throw new AssertionError(description + ": expected " + expected + " but was " + actual);
        }
    }
}
