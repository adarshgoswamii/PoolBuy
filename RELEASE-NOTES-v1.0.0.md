# PoolBuy v1.0.0 (draft)

PoolBuy is a wholesale group-buying project built on OpenCart 4.1.0.4.

## What the pricing engine does

- Checks that quantity tiers have valid prices and no gaps or overlaps.
- Uses the combined quantity to select the best unlocked unit price.
- Calculates progress toward the minimum order quantity and limits each buyer’s quantity to the remaining capacity.
- Calculates price adjustments for earlier reservations when a pool reaches a better tier.

## Verification and limits

The PHP unit suite passed 164 tests with 463 assertions on PHP 8.4.28.
These tests cover application rules. They do not establish that checkout, payment processing or deployment works end to end.

The [public demo](https://poolbuy-storefront-adarsh.beneficialdish16.chatgpt.site) is a separate, read-only storefront preview with sample data. It does not accept orders.

## Credits

Created by Adarsh Goswami. See the [project credits](README.md#credits) for contributors and the OpenCart license.
