# Read-only offer API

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

## Boundaries

- The API listens on loopback. The server reads from the configured `POOLBUY_STORE_ORIGIN` (default http://127.0.0.1:8309). Each check fetches a fresh snapshot without passing browser credentials. Keep this internal until access controls and request limits have been reviewed.
- OpenCart selects current open offers from up to 500 recent pools. A missing offer returns 404. Buyer limits and stock are already combined in capacity. The API cannot distinguish which constraint was exceeded.
- The store supplies the marketplace verified-seller badge independently of GST status. Older snapshots without a badge return UNKNOWN. Only VERIFIED passes a verified-only filter.
- There is no reservation, checkout, account change or database write. Revalidate stock and price transactionally at purchase time. An unavailable source returns 503. No sample prices are substituted.
- The storefront continues using its original implementation. Stopping the Java process leaves OpenCart unchanged.
