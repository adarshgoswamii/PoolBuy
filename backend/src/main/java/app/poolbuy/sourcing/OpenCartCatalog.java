package app.poolbuy.sourcing;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
final class OpenCartCatalog {
    private final HttpClient client = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(3)).followRedirects(HttpClient.Redirect.NEVER).build();
    private final HttpRequest snapshot;
    private final ObjectMapper json;

    static final class Unavailable extends RuntimeException {}

    OpenCartCatalog(ObjectMapper json, @Value("${poolbuy.store-origin}") URI origin) {
        if (!Set.of("http", "https").contains(origin.getScheme()) || origin.getHost() == null
                || origin.getUserInfo() != null || origin.getQuery() != null || origin.getFragment() != null
                || !Set.of("", "/").contains(origin.getPath())) {
            throw new IllegalArgumentException("Expected the OpenCart origin without a path");
        }
        this.json = json;
        var url = origin.resolve("/index.php?route=extension/poolbuy/pool.sourcing&language=en-gb");
        snapshot = HttpRequest.newBuilder(url).timeout(Duration.ofSeconds(8))
                .header("Accept", "application/json").GET().build();
    }

    enum Verification { UNKNOWN, VERIFIED, UNVERIFIED }
    record Entry(OfferPolicy.Offer offer, Verification verification) {}

    Optional<Entry> find(int productId) {
        return Optional.ofNullable(findAll(Set.of(productId)).get(productId));
    }

    // All selected offers are read from one bounded response rather than
    // mixing terms from several independently fetched snapshots.
    Map<Integer, Entry> findAll(Set<Integer> productIds) {
        try {
            var response = client.send(snapshot, HttpResponse.BodyHandlers.ofByteArray());
            if (response.statusCode() != 200 || response.body().length > 1_048_576) throw new Unavailable();
            var offers = json.readTree(response.body()).path("offers");
            if (!offers.isArray() || offers.size() > 500) throw new Unavailable();
            Map<Integer, Entry> selected = new HashMap<>();
            for (var row : offers) {
                int productId = positiveInt(row.path("id"));
                if (!productIds.contains(productId)) continue;
                var price = row.path("price");
                var unit = row.path("unit");
                int min = positiveInt(row.path("min"));
                int capacity = positiveInt(row.path("capacity"));
                if (selected.containsKey(productId) || !price.isNumber() || !unit.isTextual()
                        || unit.textValue().isBlank() || min > capacity) throw new Unavailable();
                // OpenCart already folds the buyer ceiling and tracked stock into capacity.
                var badge = row.path("verifiedSeller");
                if (!badge.isMissingNode() && !badge.isBoolean()) throw new Unavailable();
                var verification = badge.isMissingNode() ? Verification.UNKNOWN
                        : badge.booleanValue() ? Verification.VERIFIED : Verification.UNVERIFIED;
                var title = row.path("title");
                if (!title.isMissingNode() && !title.isTextual()) throw new Unavailable();
                var offer = new OfferPolicy.Offer(title.asText("Product " + productId), unit.textValue(),
                        price.decimalValue().toString(), min, 0, capacity, verification == Verification.VERIFIED);
                if (!OfferPolicy.validTerms(offer)) throw new Unavailable();
                selected.put(productId, new Entry(offer, verification));
            }
            return Map.copyOf(selected);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new Unavailable();
        } catch (IOException | ArithmeticException | NumberFormatException ex) {
            throw new Unavailable();
        }
    }

    private static int positiveInt(JsonNode value) {
        if (!value.isIntegralNumber() || !value.canConvertToInt() || value.intValue() < 1) {
            throw new Unavailable();
        }
        return value.intValue();
    }
}
