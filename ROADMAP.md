# PoolBuy migration roadmap

## Baseline and first audit pass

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
- [ ] Benchmark repeated reads and review access controls before any public routing.
- [ ] Compare results in staging and retain the OpenCart path for rollback. Scope parity to offer eligibility, excluding retrieval, ranking, taxes, shipping and inventory reservation.

## P2 — Transactional workflows

- [x] Add [PostgreSQL group membership](backend/README.md#nearby-membership) with Flyway, concurrent retries, expiry, threshold and isolated recovery tests. OpenCart remains the only live writer.
- [x] Add the opt-in [buyer membership API](backend/nearby.openapi.json) with scoped bearer authentication and catalogue checks.
- [ ] Connect the real identity provider, decide how anonymous sessions transition, schedule cleanup and test the single-writer cutover in staging.
- [ ] Test quote acceptance and reservation under retries, stock contention and cancellation. Document seller permissions, performance measurements and recovery procedures.
- [ ] Complete feature parity and a rollback rehearsal. Obtain approval before retiring OpenCart.
