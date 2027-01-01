# PoolBuy backend

## Hosted demo

Run `node backend/check-store.cjs --railway` with Node 24 from the repository root to compare the [live offer contract](https://poolbuy-production.up.railway.app/openapi.json) and responses with OpenCart. Use `--release-local` for the combined Docker image on port 8309. Without a flag the check expects separate local services.

[Apache](../deploy/site.conf) proxies selected routes to Spring Boot on loopback. The [demo launcher](../deploy/launch.sh) enables both membership profiles. A signed-in buyer can POST to `/index.php?route=extension/poolbuy/auth.buyerToken` with the session cookie and `X-PoolBuy-Request: nearby` header. OpenCart issues a short-lived bearer token for the nearby API. Keep tokens out of logs. Demo keys and both databases are disposable.

## Local offer API

Run these commands from the repository root with Java 21, Maven, Node 24 and Docker Compose. Use the disposable local demo only. Starting the demo seeds a fresh database.

```sh
docker compose -f compose.demo.yaml up -d --build
mvn -B -f backend/pom.xml verify
java -jar backend/target/poolbuy-backend-*.jar
```

Once both services are ready, run these checks in a second terminal.

```sh
node --test backend/parity.test.cjs tools/poolbuy/sourcing.test.cjs
node backend/check-store.cjs
```

The first suite compares the domain rules with the storefront. Live Ollama requires a separately configured model. The second checks the running jar, served OpenAPI schema and sample products against the disposable store. Stop Java with Ctrl+C. Remove the local demo with `docker compose -f compose.demo.yaml down`. The demo loses its temporary data when stopped.

## Try one offer

View [the contract](src/main/resources/static/openapi.json) or open http://127.0.0.1:8080/openapi.json. Find a current product ID and minimum quantity in the [local pool snapshot](http://127.0.0.1:8309/index.php?route=extension/poolbuy/pool.sourcing&language=en-gb). Replace the sample ID and quantity below with those values.

```sh
curl -i http://127.0.0.1:8080/api/v1/offers/check \
  -H 'Content-Type: application/json' \
  -d '{"productId":7,"quantity":20,"budgetPaise":450000,"verifiedOnly":false}'
```

₹4,500 is 450,000 paise. A successful evaluation returns HTTP 200 even if the offer exceeds the budget. Read `eligible` and `reasons`. The calculation rounds the full line up to a whole paise. Taxes, delivery and potential future tier changes are excluded.

## Compare a shortlist

Use the read-only batch endpoint on a local build of Spring Boot. Supply two to five distinct product IDs, a common quantity and a merchandise budget per offer. Each product is evaluated independently from the same freshly fetched catalog response; one HTTP catalog read replaces up to five separate reads.

```sh
curl -i http://127.0.0.1:8080/api/v1/offers/compare \
  -H 'Content-Type: application/json' \
  -d '{"productIds":[7,8],"quantity":20,"budgetPaise":450000,"verifiedOnly":false}'
```

Use product IDs returned by the local store. The response `offers` preserves request order and contains the same eligibility, verification and merchandise total fields as a single check. `sameSellingUnit` reports whether every listing has the same selling-unit label; it does not certify equivalent pack sizes, product fit or final landed cost. There is no automatically calculated savings claim or purchase action. Missing selected offers return 404 for the whole comparison, inconsistent terms or source failures return 503, and out-of-range line totals return 422. No stale quotes or sample prices are substituted.

This endpoint is a shared foundation for the storefront shortlist and a future independent frontend. The existing storefront still uses its own fee/GST estimate; the Java API excludes these amounts and should not replace that total directly.

## Boundaries

- The API listens on loopback. The server reads from the configured `POOLBUY_STORE_ORIGIN` (default http://127.0.0.1:8309). Each check fetches a fresh snapshot without passing browser credentials. Review request limits before scaling public access.
- OpenCart selects current open offers from up to 500 recent pools. A missing offer returns 404. Buyer limits and stock are already combined in capacity. The API cannot distinguish which constraint was exceeded.
- The store supplies the marketplace verified-seller badge independently of GST status. Older snapshots without a badge return UNKNOWN. Only VERIFIED passes a verified-only filter.
- There is no reservation, checkout, account change or database write. Revalidate stock and price transactionally at purchase time. An unavailable source returns 503. No sample prices are substituted.
- The storefront continues using its original implementation. The combined demo supervises both processes and exits if either fails.

## Nearby membership

The opt-in `nearby` profile adds a Spring service for anonymous interest in a product, area and buying window. The default application still starts without a database. The nearby profile alone registers no membership routes. The live OpenCart controller remains the single writer to its own MariaDB table. No interest records move between stores.

- The internal service accepts a UUID and a catalogue item. The optional buyer API derives the UUID from the access token and checks the item against the OpenCart catalogue. A six-digit PIN becomes a three-digit area such as IN-226 before storage.
- The composite primary key makes concurrent joins converge on one membership. A repeat join renews its 24-hour lifetime. A late retry cannot shorten it. Leaving twice is safe.
- Counts below three remain hidden. Only an active member of a group of five or more gets the quote-ready flag. This never creates a quotation or reserves inventory.
- Reads ignore expired rows. The cleanup method deletes at most 100 expired rows per transaction and skips locked rows. No automatic cleanup schedule is active.

### Reproduce the database checks

Use a disposable PostgreSQL 16 container with Docker and Maven from the repository root. The test class connects to the local test port and database below independently of the application database settings.

```bash
(
  set -eu
  db=$(docker run -d --rm -p 127.0.0.1::5432 -e POSTGRES_USER=nearby_test \
    -e POSTGRES_PASSWORD=temporary_ci_only -e POSTGRES_DB=nearby_test postgres:16)
  trap 'docker stop "$db" >/dev/null' EXIT
  export NEARBY_TEST_PORT=$(docker port "$db" 5432/tcp | cut -d: -f2)
  for attempt in {1..30}; do
    if docker exec "$db" pg_isready -q -U nearby_test -d nearby_test; then break; fi
    sleep 1
  done
  mvn -B -ntp -f backend/pom.xml -Dtest=NearbyIT,NearbyApiIT test
)
```

CI additionally compares the rows after a PostgreSQL restart and a custom-format backup restored into a fresh database. This rehearsal covers the isolated membership schema only.

### Application configuration

To enable the service locally, supply `POOLBUY_NEARBY_URL` (PostgreSQL JDBC URL), `POOLBUY_NEARBY_USER` and `POOLBUY_NEARBY_PASSWORD` for a separate development database and activate the `nearby` Spring profile. Flyway creates the poolbuy_nearby schema and applies versioned migrations. Keep credentials out of source control. To disable it, restart without the profile. The schema remains intact.

### Authenticated buyer API

The [membership contract](nearby.openapi.json) describes the optional endpoints. Enable both `nearby` and `membership-api` only with a dedicated staging database. Specify `poolbuy.buyer.issuer` as the expected issuer and `poolbuy.buyer.public-key` as a trusted local Spring resource such as `file:/etc/poolbuy/buyer-public.pem` containing the issuer's RSA public key in X.509 PEM format. Keep private keys at the issuer. The API validates RS256 bearer tokens with audience `poolbuy-nearby`, expiration and a stable pseudonymous UUID subject. Keep one issuer per database because memberships use the subject as their identifier. Changing issuer requires a separate mapping review.

| POST path | Scope | Effect |
| --- | --- | --- |
| `/api/v1/nearby/status` | `nearby.read` | Read the signed-in buyer's status |
| `/api/v1/nearby/join` | `nearby.write` | Join or renew for 24 hours |
| `/api/v1/nearby/leave` | `nearby.write` | Leave the selected group |

Send a bearer access token and JSON such as `{"zone":"IN-226","item":"Tata","period":"now"}`. Extra fields including a member ID are rejected. Exact counts below three are withheld. The service does not issue tokens, accept OpenCart cookies or merge anonymous interest into buyer accounts. Before using persistent customer data, integrate a durable identity provider, test key rotation and rate limits, and agree how anonymous sessions should transition.

Run `node backend/check-nearby-catalog.cjs` from the repository root to compare the API and documentation with the 42 OpenCart selections. Integration tests generate ephemeral signing keys and need no real credentials.
