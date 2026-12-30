package app.poolbuy.sourcing;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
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

    record Result(int productId, String unit, int quantity, long totalPaise,
                  OpenCartCatalog.Verification sellerVerification, boolean eligible, List<OfferPolicy.Reason> reasons) {}

    @PostMapping(value = "/check", consumes = "application/json", produces = "application/json")
    ResponseEntity<Result> check(@Valid @RequestBody Check input) {
        var entry = catalog.find(input.productId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        var offer = entry.offer();
        var request = new OfferPolicy.Request(input.quantity(), input.budgetPaise(), input.verifiedOnly());
        var decision = OfferPolicy.evaluate(offer, request);
        if (decision.reasons().contains(OfferPolicy.Reason.INCOMPLETE_TERMS)) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY);
        }
        var result = new Result(input.productId(), offer.unit(), input.quantity(),
                decision.totalPaise().orElseThrow(), entry.verification(), decision.eligible(),
                decision.reasons().stream().sorted().toList());
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(result);
    }

    @ExceptionHandler(OpenCartCatalog.Unavailable.class)
    ResponseEntity<Void> unavailable() {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).cacheControl(CacheControl.noStore()).build();
    }
}
