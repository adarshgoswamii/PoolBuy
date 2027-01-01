package app.poolbuy.sourcing;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.util.HashSet;
import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/offers")
final class OfferController {
    private final OpenCartCatalog catalog;

    OfferController(OpenCartCatalog catalog) {
        this.catalog = catalog;
    }

    record Check(@NotNull @Positive Integer productId,
                 @NotNull @Positive Integer quantity,
                 @NotNull @Positive @Max(9007199254740991L) Long budgetPaise,
                 @NotNull Boolean verifiedOnly) {}

    record Compare(@NotNull @Size(min = 2, max = 5) List<@NotNull @Positive Integer> productIds,
                   @NotNull @Positive Integer quantity,
                   @NotNull @Positive @Max(9007199254740991L) Long budgetPaise,
                   @NotNull Boolean verifiedOnly) {}

    record Result(int productId, String unit, int quantity, long totalPaise,
                  OpenCartCatalog.Verification sellerVerification, boolean eligible, List<OfferPolicy.Reason> reasons) {}

    record Comparison(List<Result> offers, boolean sameSellingUnit) {}

    @PostMapping(value = "/check", consumes = "application/json", produces = "application/json")
    ResponseEntity<Result> check(@Valid @RequestBody Check input) {
        var entry = catalog.find(input.productId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        var request = new OfferPolicy.Request(input.quantity(), input.budgetPaise(), input.verifiedOnly());
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(evaluate(input.productId(), entry, request));
    }

    @PostMapping(value = "/compare", consumes = "application/json", produces = "application/json")
    ResponseEntity<Comparison> compare(@Valid @RequestBody Compare input) {
        var ids = new HashSet<>(input.productIds());
        if (ids.size() != input.productIds().size()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        var entries = catalog.findAll(ids);
        // No partial success or estimated fallback if any selected pool disappeared.
        if (entries.size() != ids.size()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        var request = new OfferPolicy.Request(input.quantity(), input.budgetPaise(), input.verifiedOnly());
        var results = input.productIds().stream()
                .map(id -> evaluate(id, entries.get(id), request)).toList();
        var sameSellingUnit = results.stream().map(Result::unit).distinct().count() == 1;
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new Comparison(results, sameSellingUnit));
    }

    private Result evaluate(int productId, OpenCartCatalog.Entry entry, OfferPolicy.Request request) {
        var offer = entry.offer();
        var decision = OfferPolicy.evaluate(offer, request);
        if (decision.reasons().contains(OfferPolicy.Reason.INCOMPLETE_TERMS)) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY);
        }
        return new Result(productId, offer.unit(), Math.toIntExact(request.quantity()),
                decision.totalPaise().orElseThrow(), entry.verification(), decision.eligible(),
                decision.reasons().stream().sorted().toList());
    }

    @ExceptionHandler(OpenCartCatalog.Unavailable.class)
    ResponseEntity<Void> unavailable() {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).cacheControl(CacheControl.noStore()).build();
    }
}
