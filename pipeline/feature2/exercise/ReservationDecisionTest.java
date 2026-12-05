import java.util.concurrent.atomic.AtomicInteger;

public class ReservationDecisionTest {

    private static int failures = 0;

    private static ReservationDecision.Snapshot snapshot(boolean scheduled, int stock) {
        return new ReservationDecision.Snapshot() {
            public boolean isScheduledJob(long jobId) {
                return scheduled;
            }

            public int availableQuantity(String sku) {
                return stock;
            }
        };
    }

    private static void check(String name, boolean ok) {
        if (!ok) {
            failures++;
        }
        System.out.println((ok ? "PASS " : "FAIL ") + name);
    }

    private static void expectIae(String name, Runnable action) {
        try {
            action.run();
            check(name, false);
        } catch (IllegalArgumentException e) {
            check(name, true);
        }
    }

    public static void main(String[] args) {
        check("sufficient stock is eligible",
                ReservationDecision.decide(snapshot(true, 5), 1, "SKU-1", 2)
                        == ReservationDecision.Result.ELIGIBLE);
        check("exact stock is eligible",
                ReservationDecision.decide(snapshot(true, 3), 1, "SKU-1", 3)
                        == ReservationDecision.Result.ELIGIBLE);
        check("short stock is insufficient",
                ReservationDecision.decide(snapshot(true, 2), 1, "SKU-1", 3)
                        == ReservationDecision.Result.INSUFFICIENT_STOCK);
        check("zero stock is insufficient",
                ReservationDecision.decide(snapshot(true, 0), 1, "SKU-1", 1)
                        == ReservationDecision.Result.INSUFFICIENT_STOCK);
        check("unscheduled job",
                ReservationDecision.decide(snapshot(false, 10), 1, "SKU-1", 1)
                        == ReservationDecision.Result.JOB_NOT_SCHEDULED);

        ReservationDecision.Snapshot ok = snapshot(true, 5);
        expectIae("null snapshot", () -> ReservationDecision.decide(null, 1, "SKU-1", 1));
        expectIae("zero job id", () -> ReservationDecision.decide(ok, 0, "SKU-1", 1));
        expectIae("negative job id", () -> ReservationDecision.decide(ok, -1, "SKU-1", 1));
        expectIae("null sku", () -> ReservationDecision.decide(ok, 1, null, 1));
        expectIae("blank sku", () -> ReservationDecision.decide(ok, 1, "  ", 1));
        expectIae("zero quantity", () -> ReservationDecision.decide(ok, 1, "SKU-1", 0));
        expectIae("negative quantity", () -> ReservationDecision.decide(ok, 1, "SKU-1", -1));
        expectIae("negative stock snapshot",
                () -> ReservationDecision.decide(snapshot(true, -1), 1, "SKU-1", 1));

        AtomicInteger calls = new AtomicInteger();
        ReservationDecision.Snapshot failing = new ReservationDecision.Snapshot() {
            public boolean isScheduledJob(long jobId) {
                return true;
            }

            public int availableQuantity(String sku) {
                calls.incrementAndGet();
                throw new IllegalStateException("lookup failed");
            }
        };
        try {
            ReservationDecision.decide(failing, 1, "SKU-1", 1);
            check("lookup failure propagates", false);
        } catch (IllegalStateException e) {
            check("lookup failure propagates", calls.get() == 1);
        }

        ReservationDecision.Snapshot jobFailing = new ReservationDecision.Snapshot() {
            public boolean isScheduledJob(long jobId) {
                throw new IllegalStateException("job lookup failed");
            }

            public int availableQuantity(String sku) {
                return 5;
            }
        };
        try {
            ReservationDecision.decide(jobFailing, 1, "SKU-1", 1);
            check("job lookup failure propagates", false);
        } catch (IllegalStateException e) {
            check("job lookup failure propagates", true);
        }

        if (failures > 0) {
            System.out.println(failures + " test(s) failed");
            System.exit(1);
        }
        System.out.println("All tests passed");
    }
}
