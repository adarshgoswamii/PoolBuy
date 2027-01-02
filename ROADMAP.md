# PoolBuy migration roadmap

## Hosted demo

[Release #17](https://github.com/adarshgoswamii/PoolBuy/pull/17) exposed Java offer checks and signed-in nearby membership alongside OpenCart. The browser still uses OpenCart for anonymous groups. Keep those counts separate until there is a migration policy. Both databases reset on restart.

## Historical baseline

The starting point is commit 4ade2a5 on backup/pre-java-4ade2a5. OpenCart still owns accounts, seller access, catalogue, nearby demand, quotes and checkout. The Next.js simulation uses separate tab data. The hosted demo rebuilds MariaDB on restart. Never attach durable data to its reset scripts.

The seller PR's earlier lint failure was followed by a passing lint run on 63c7cf3. The demo acceptance workflow runs navigation (including nearby groups) and registration but does not explicitly run tools/demo/seller-access.cjs. Verify this scenario against an isolated store before enabling it in CI.

## P0 — Reliability before cutover

- [ ] Finish mapping database writes, redirects, background tasks, dependency versions and deployment health checks. Verify the seller receipt, session isolation and draft access on a fresh container.
- [ ] Separate disposable seed data from persistent storage. Rehearse backup, restart, restore and rollback before changing hosting.
- [ ] Check mobile and desktop buyer journeys, including slow startup and unavailable AI.

## P1 — Read-only sourcing

- [x] Port the OpenCart comparison rules into a Java 21 domain class. Keep production traffic on the existing implementation.
- [x] Compare 963 fixture combinations for integer paise totals, eligibility and all exclusion reasons. Run `node --test backend/parity.test.cjs tools/poolbuy/sourcing.test.cjs` with Node 24 and JDK 21. Live Ollama is optional.
- [x] Add a [Spring Boot adapter](backend/README.md) with input validation, OpenAPI and tests. Read current terms from OpenCart and reject client prices and verification flags.
- [x] Use the same verified-seller badge as the marketplace and exclude unknown sellers from verified-only results.
- [x] Add a bounded Java batch shortlist recheck. Two to five selected offers use one fresh catalog response, retaining per-offer eligibility and rejecting incomplete comparisons.
- [x] Connect the saved shortlist to the same-origin batch recheck with an explicit merchandise cap, seller verification filter, exact paise totals, expiry and failure invalidation.
- [ ] Verify the integrated shortlist on the release image and hosted deployment. Benchmark repeated reads and review access controls before increasing traffic.
- [ ] Compare results in staging and retain the OpenCart path for rollback. Scope parity to offer eligibility, excluding retrieval, ranking, taxes, shipping and inventory reservation.

## P2 — Transactional workflows

- [x] Add [PostgreSQL group membership](backend/README.md#nearby-membership) with Flyway, concurrent retries, expiry, threshold and isolated recovery tests. OpenCart owns anonymous groups and Java owns signed-in memberships.
- [x] Add the opt-in [buyer membership API](backend/nearby.openapi.json) with scoped bearer authentication and catalogue checks.
- [x] Exchange demo buyer sessions for scoped tokens and exercise join, status and leave in the release image.
- [ ] Connect the real identity provider, decide how anonymous sessions transition, schedule cleanup and test the single-writer cutover in staging.
- [ ] Test quote acceptance and reservation under retries, stock contention and cancellation. Document seller permissions, performance measurements and recovery procedures.
- [ ] Complete feature parity and a rollback rehearsal. Obtain approval before retiring OpenCart.
