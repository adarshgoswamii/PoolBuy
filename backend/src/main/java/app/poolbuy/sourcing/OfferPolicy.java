package app.poolbuy.sourcing;

import java.math.BigDecimal;
import java.util.EnumSet;
import java.util.Objects;
import java.util.OptionalLong;
import java.util.Set;
import java.util.regex.Pattern;

/** Read-only eligibility for the OpenCart offer comparison. No stock reservation. */
public final class OfferPolicy {
    private OfferPolicy() {}

    // Keep scaled line amounts exactly representable by the storefront.
    private static final long MAX_SAFE = 9_007_199_254_740_991L;
    private static final Pattern PRICE = Pattern.compile("[0-9]{1,10}(?:\\.[0-9]{1,4})?");

    public record Offer(String title, String unit, String unitPrice, long minimum,
                        long maximum, long remaining, boolean verified) {}

    public record Request(long quantity, long budgetPaise, boolean verifiedOnly) {
        public Request {
            if (!positive(quantity) || !positive(budgetPaise)) {
                throw new IllegalArgumentException("Quantity and budget must be positive safe integers");
            }
        }
    }

    public enum Reason {
        INCOMPLETE_TERMS, BELOW_MINIMUM, ABOVE_BUYER_LIMIT,
        INSUFFICIENT_CAPACITY, SELLER_VERIFICATION_REQUIRED, OVER_BUDGET
    }

    public record Decision(OptionalLong totalPaise, Set<Reason> reasons) {
        public Decision {
            Objects.requireNonNull(totalPaise);
            reasons = Set.copyOf(reasons);
        }

        public boolean eligible() {
            return totalPaise.isPresent() && reasons.isEmpty();
        }
    }

    static boolean validTerms(Offer offer) {
        return validFields(offer) && linePaise(offer.unitPrice(), 1).isPresent();
    }

    private static boolean validFields(Offer offer) {
        return !blank(offer.title()) && !blank(offer.unit()) && positive(offer.minimum())
                && positive(offer.remaining()) && (offer.maximum() == 0 || positive(offer.maximum()));
    }

    public static Decision evaluate(Offer offer, Request request) {
        long quantity = request.quantity();
        var total = linePaise(offer.unitPrice(), quantity);
        var reasons = EnumSet.noneOf(Reason.class);
        if (!validFields(offer) || total.isEmpty()) {
            reasons.add(Reason.INCOMPLETE_TERMS);
        }
        if (quantity < offer.minimum()) reasons.add(Reason.BELOW_MINIMUM);
        if (offer.maximum() != 0 && quantity > offer.maximum()) reasons.add(Reason.ABOVE_BUYER_LIMIT);
        if (quantity > offer.remaining()) reasons.add(Reason.INSUFFICIENT_CAPACITY);
        if (request.verifiedOnly() && !offer.verified()) reasons.add(Reason.SELLER_VERIFICATION_REQUIRED);
        if (total.isPresent() && total.getAsLong() > request.budgetPaise()) reasons.add(Reason.OVER_BUDGET);
        return new Decision(total, reasons);
    }

    private static OptionalLong linePaise(String price, long quantity) {
        if (price == null || !PRICE.matcher(price).matches()) return OptionalLong.empty();
        long scaled = new BigDecimal(price).movePointRight(4).longValueExact();
        if (scaled == 0 || scaled > MAX_SAFE / quantity) return OptionalLong.empty();
        // Round up once on the entire line, never on individual units.
        return OptionalLong.of(Math.ceilDiv(scaled * quantity, 100L));
    }

    private static boolean positive(long value) {
        return value > 0 && value <= MAX_SAFE;
    }

    private static boolean blank(String value) {
        return value == null || value.codePoints().allMatch(c -> Character.isSpaceChar(c)
                || (c >= 9 && c <= 13) || c == 0xfeff);
    }
}
