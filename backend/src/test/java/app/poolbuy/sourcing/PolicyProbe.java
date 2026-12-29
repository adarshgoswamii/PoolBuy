package app.poolbuy.sourcing;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.stream.Collectors;

/** Test-only bridge for the Node differential suite. */
public final class PolicyProbe {
    public static void main(String[] args) throws Exception {
        for (long invalid : new long[]{0, -1, 9_007_199_254_740_992L}) {
            rejects(invalid, 1);
            rejects(1, invalid);
        }
        var reader = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        for (String line; (line = reader.readLine()) != null;) {
            String[] f = line.split("\t", -1);
            var offer = new OfferPolicy.Offer(f[0], f[1], f[2], Long.parseLong(f[3]),
                    Long.parseLong(f[4]), Long.parseLong(f[5]), Boolean.parseBoolean(f[6]));
            var request = new OfferPolicy.Request(Long.parseLong(f[7]), Long.parseLong(f[8]),
                    Boolean.parseBoolean(f[9]));
            var decision = OfferPolicy.evaluate(offer, request);
            String reasons = decision.reasons().stream().map(Enum::name).sorted()
                    .collect(Collectors.joining(","));
            System.out.println(decision.totalPaise().orElse(-1) + "|" + decision.eligible() + "|" + reasons);
        }
    }

    private static void rejects(long quantity, long budget) {
        try {
            new OfferPolicy.Request(quantity, budget, false);
            throw new AssertionError("Accepted invalid request");
        } catch (IllegalArgumentException expected) {
            // Expected validation failure.
        }
    }
}
