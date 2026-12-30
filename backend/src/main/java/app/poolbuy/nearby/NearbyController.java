package app.poolbuy.nearby;

import app.poolbuy.nearby.NearbyMembership.Group;
import app.poolbuy.nearby.NearbyMembership.Status;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@Profile("nearby & membership-api")
@RequestMapping(value = "/api/v1/nearby", consumes = "application/json", produces = "application/json")
class NearbyController {
    private static final Set<String> ITEMS = Set.of(
            "Tata", "Hyundai", "Maruti Suzuki", "Mahindra", "Kia", "Toyota", "Honda", "Other car",
            "Honda scooter", "TVS", "Hero", "Bajaj", "Electric scooter",
            "Air conditioner", "Refrigerator", "Washing machine", "Water purifier",
            "Android phone", "iPhone", "Laptop", "Tablet",
            "Monthly groceries", "Rice", "Cooking oil", "Pulses",
            "Apartment", "Residential plot",
            "Rooftop solar", "Solar inverter",
            "Office chair", "Desk", "Sofa", "Bed",
            "Domestic flight", "International flight",
            "Dental check-up", "Fitness membership", "School supplies",
            "Cotton T-shirts", "Steel utensils", "Packaging", "Workwear"
    );

    private final NearbyMembership memberships;

    NearbyController(NearbyMembership memberships) {
        this.memberships = memberships;
    }

    record Selection(@NotBlank @Size(max = 12) String zone, @NotBlank @Size(max = 80) String item,
                     @NotBlank @Size(max = 8) String period) {
        Group group() {
            if (!ITEMS.contains(item)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
            try {
                return new Group(zone, item, period);
            } catch (IllegalArgumentException invalid) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
            }
        }
    }

    @PostMapping("/status")
    Status status(@AuthenticationPrincipal Jwt buyer, @RequestBody @Valid Selection input) {
        return memberships.status(UUID.fromString(buyer.getSubject()), input.group());
    }

    @PostMapping("/join")
    Status join(@AuthenticationPrincipal Jwt buyer, @RequestBody @Valid Selection input) {
        return memberships.join(UUID.fromString(buyer.getSubject()), input.group());
    }

    @PostMapping("/leave")
    Status leave(@AuthenticationPrincipal Jwt buyer, @RequestBody @Valid Selection input) {
        return memberships.leave(UUID.fromString(buyer.getSubject()), input.group());
    }
}
