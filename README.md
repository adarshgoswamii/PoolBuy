# PoolBuy

[Try PoolBuy](https://poolbuy-production.up.railway.app/) · [Offer API](https://poolbuy-production.up.railway.app/openapi.json) · [Backend guide](backend/README.md) · [Release tests](https://github.com/adarshgoswamii/PoolBuy/actions/workflows/railway-release.yml) · [Roadmap](ROADMAP.md)

PoolBuy helps small businesses combine wholesale demand. A buyer can compare suppliers, check minimum quantities and see how much an order costs before committing stock.

## Try the hosted demo

1. Open a product and note the minimum order and unit price. Use fictional buyer details only. The demo resets on restart.
2. Explore [nearby demand](#shared-local-demand) to see how buyers in the same area can prepare a joint quotation request.
3. From a checkout of this repository with Node 24, run `node backend/check-store.cjs --railway`. This read-only check samples the first, middle and last open offers. It compares Spring Boot with storefront calculations at the exact budget, one paise below budget, with seller verification required and above capacity.

After you choose **Check live pools**, that page hides prices and quote actions while refreshing, after a failed check or when the 60-second check expires. Retry to restore available offers. Saved selections remain in the browser. A successful check does not reserve stock.

In the header’s smart sourcing assistant, try `cotton T-shirts 50 pieces under ₹500 per piece` and apply the request. Quantity, selling unit and whole-order/per-piece budget remain editable. The piece cap includes estimated fees and GST, only matches listings sold in units, and excludes shipping. Unsupported budget units are rejected rather than treated as order totals. Search recognises exact SKU codes and common measurements such as `5 HP`, `7.5HP` and `240 GSM`, matching the measurement against listing titles before ranking. Try `मुझे 5 HP का पंप चाहिए` or `sooti T-shirts 240 GSM`. The supported bilingual vocabulary is limited; exclusions and measurement ranges are rejected rather than treated as positive terms or exact specifications. Other unconfirmed terms are labelled, and the optional model can only reorder eligible listings within the same count of unconfirmed terms. Stronger title/SKU evidence stays first in search and saved comparison. Matching category suggestions use the category names rendered by OpenCart and the sample catalog category assignments. Counts include all eligible keyword matches, not just the five displayed offers. Choose a category or **All matches** without changing quantity, budget or selling unit; the remaining categories are in the dropdown. Live refresh failures and expiry clear stale counts. Run `node --test tools/demo/assistant-search.test.cjs` for catalog-grounded regression checks.

### Check local AI relevance and latency

In **Compare saved offers**, save two to five listings in the same subcategory, selling unit and quantity. Enter a whole-order merchandise budget for each offer and choose **Recheck saved offers**. The Spring Boot API checks one OpenCart snapshot for all selected products, including verification if requested. Exact paise totals exclude GST, fees and shipping. A check is read-only and expires after one minute. A changed shortlist or failed recheck clears the comparison; changed pool terms hide older estimates and quote actions until a fresh live pool check. Availability depends on the deployed API version. No identities, free-text requirements or drafts are submitted to this endpoint.

Run the OpenCart assistant benchmark against the checked-in sample catalog, using a loopback page and the same browser worker as the storefront. It has six hand-labelled English, Hindi and Hinglish requests, including semantic cases where keyword search is imperfect. It also checks budget and stock follow-ups.

```sh
npm install --prefix /tmp/poolbuy-browser --ignore-scripts --no-audit --no-fund playwright@1.56.1
NODE_PATH=/tmp/poolbuy-browser/node_modules node tools/demo/assistant-model.cjs --keyword-only
NODE_PATH=/tmp/poolbuy-browser/node_modules node tools/demo/assistant-model.cjs
```

Use Chrome or set `CHROMIUM_PATH` to a compatible Chromium executable. The first command after installation needs no model download; it exercises deterministic search, simulated reranking, saved comparison and invalid-response fallback. The second downloads the model from the normal CDN/model registry; only synthetic requests enter local inference. An unavailable model fails the benchmark explicitly and is never counted as successful inference.

On 1 January 2027, the six-request comparison before constraining model ranks gave keyword top-1 **4/6** (MRR 0.83, median 2.05 ms) and real SmolLM2 top-1 **3/6** (MRR 0.72, median 4.39 s; first request 37.65 s including setup). In particular, polyester ranked above both cotton T-shirts. The evidence constraint keeps exact matches ahead of partial matches, while the model can still choose among equally supported candidates. After constraining the ranking, the same six requests gave model top-1 **4/6** (MRR 0.83, median 4.13 s; first request 35.60 s), versus keyword top-1 **4/6** (MRR 0.83, median 2.80 ms). Keyword search stays the default because it is fast and the model showed no relevance gain on this fixture. These are hand-labelled sample results, not production accuracy or a guarantee of product suitability. Each inference uses a new worker; later timings can reuse cached model assets.

## How the demo works

| Component | Responsibility |
| --- | --- |
| [OpenCart, PHP and MariaDB](upload/) | Accounts, catalogue, browser sourcing, anonymous groups, quotes and checkout |
| [Java 21 and Spring Boot](backend/) | Recheck offer terms against the current catalogue and return eligibility, totals in paise and exclusion reasons |
| [Spring Security, PostgreSQL and Flyway](backend/nearby.openapi.json) | Track signed-in buyer membership separately from anonymous groups |
| [Railway demo](deploy/launch.sh) | Run the storefront and Java API behind one origin with disposable databases |

The Java offer check does not reserve stock. The storefront still handles checkout and uses its own comparison logic. The [release test](tools/demo/railway-release.cjs) exercises the combined image, including buyer sign-in credentials issued through OpenCart and authenticated join, status and leave requests.

## Shared local demand

[Nearby groups](https://poolbuy-production.up.railway.app/index.php?route=extension/poolbuy/nearby&language=en-gb) stores aggregate demand in the demo MariaDB. Share the same link with separate browsers to check the threshold. Each anonymous session can register once per area, product and purchase window. No names, phone numbers or budget are saved with the registration. Exact counts start at three. At five, registered buyers can prefill a request for quotation and check it before submission. Counted sessions are not verified identities. Membership expires after 24 hours or on a demo reset. The separate dealer simulator has its own sample buyers.

## Run the OpenCart application

The original PHP and Twig storefront, RFQ workflows and seller tools live in [upload](upload/). Use Docker Compose to start the isolated demo with MariaDB, product variants and tier pricing.

```sh
docker compose -f compose.demo.yaml up --build
```

Open [PoolBuy on port 8309](http://127.0.0.1:8309/). Choose **Features → Compare offers with AI**. Open a product to request a prefilled quote. Use the Features menu to return to recently viewed items in this tab. Browser inference is optional. For Qwen, Llama and Gemma, run the [review server](tools/poolbuy/review/) separately on port 8012. Only the filtered listings on the current OpenCart page enter the comparison.

This container binds to loopback, disables outbound mail and uses a disposable database. Use synthetic information only. Stop it with `docker compose -f compose.demo.yaml down`. Stopping the database clears demo data. Never point the demo installer at an existing store. [OpenCart acceptance checks](.github/workflows/poolbuy-demo.yml) cover the database, product options, navigation, registration and responsive layouts.

## Public preview walkthrough

The separate [Next.js simulator](https://poolbuy-six.vercel.app/marketplace) stores sample activity in the browser tab. Its accounts, admin controls and orders are independent of the hosted OpenCart demo.

1. Search for `TX-240-TSHIRT`. Select a size and reserve 25 units. The sample pool crosses 50 units, triggering the next price tier. Check Orders and switch to Admin to export the settlement CSV.
2. In Local deals, enter a model and register. Switch to seller, submit a discount and switch back to book. Choose a simulated refund or complete the purchase and download a sample receipt.
3. Run locally with Node 24, `npm ci` and `npm run dev`. For optional model voting, also start the [review service](tools/poolbuy/review/) on port 8012. The extra review button appears at [localhost](http://localhost:3000/source).

The public demo stores transactions in the current browser tab. Closing it resets the simulation. The role selector is for demonstrations. Local groups use four sample buyers per area and brand. Invitations prefill a scenario and do not sync sessions. No live location tracking, dealer onboarding, delivery, messaging, credit approval, escrow or payment processing is connected. Use fictional details.

## Public AI sourcing demo

Choose **Print shop** and select **Rank with AI**. Search first scores product keywords across the catalog. At most four eligible offers reach the model, with up to two exclusions shown separately. A 50-unit quote for the oversized blank totals ₹22,872 at its starting tier including 5% GST and a 2% fee, rounded to whole rupees. Lower the budget by one rupee to remove it from consideration.

The public Next.js app uses sample data. After SmolLM2 ranking, choose **Compare with Qwen** for an independent ranking from Qwen2.5-0.5B-Instruct (an additional ~512 MB of model weights). Both models score the same eligible passages in separate browser workers. The interface shows both ranks, flags disagreement and retains the first ranking if the second model fails. The first AI run downloads roughly 150 MB from Hugging Face and jsDelivr. A browser worker runs quantized SmolLM2-135M-Instruct locally via Transformers.js and WebAssembly. No API key, account or Ollama installation is required for this demo. The app sends no brief to a hosted inference endpoint. Price comparison works independently if inference is cancelled or unavailable.

### How an offer earns its rank

1. [Eligibility and costing](src/lib/sourcing.ts) check status, expiry, stock, buyer limits, remaining capacity and total budget. The comparison and join page share one fee and tax calculation.
2. [The worker](public/poolbuy-ranker.js) scores the same buyer request after each eligible catalog passage. It averages the log probability assigned by the causal language model to each request token. Higher scores place a product earlier. Using the model as a ranker keeps product IDs and commercial terms under application control.
3. [The interface](src/app/source/page.tsx) rejects duplicate, unknown or missing IDs, shows literal catalog evidence and flags unsupported wording. A relative ranking cannot certify suitability. Exclusions and missing specifications need buyer review.

### Historical four-listing benchmark

In [this Chrome run](https://github.com/adarshgoswamii/PoolBuy/actions/runs/51642753954/job/159629209319), the expected item ranked first on 6 of 6 hand-labelled requests. Sorting the same eligible offers by lowest price would have placed the expected item first on 2 of 6. The first model request took 8.17 seconds including setup. Subsequent requests took 1.43–2.37 seconds on that runner. These are small regression fixtures across three eligible products, not a production accuracy estimate. Browser speed, networking and cache state vary.

Run the [browser evaluation](tools/poolbuy/browser-model.cjs) using the **PoolBuy sourcing** workflow's manual run. On Node 24, run `node --test tools/poolbuy/public-sourcing.test.mjs` for deterministic checks.

## Local OpenCart sourcing assistant · portfolio extension

[Multi-model backend and quickstart](tools/poolbuy/review/) · [Sample source](tools/poolbuy/sourcing.html) · [Matching code](upload/extension/poolbuy/catalog/view/javascript/sourcing.js) · [Tests](tools/poolbuy/sourcing.test.cjs)

A buyer needs 20 reusable steel bottles for ₹5,000. A plastic bottle fits the budget, a premium flask costs too much, and one steel offer only has 12 units left. Which listings deserve a closer look?

1. **Filter** open INR offers on the current marketplace page by buyer limits, remaining capacity, optional seller verification and merchandise budget. The comparison uses the displayed price with four-decimal precision and rounds each line up to the nearest paise.
2. **Match** the buyer’s product brief against eligible titles using Qwen 2.5 3B through local Ollama. Only the brief, temporary IDs, titles and unit labels enter the model request. Leave personal information out of the brief.
3. **Review** suggested listings alongside all other offers. The client discards unknown IDs, duplicates and evidence missing from the title. A matching substring cannot prove suitability. Check the product, unit and current terms before joining.

### Optional second opinion

Run `node tools/poolbuy/review/server.cjs` and open [the local lab](http://127.0.0.1:8012/). Install the [three local models](tools/poolbuy/review/README.md) to compare Qwen and Llama and request a Gemma review only for offers with one supporting vote. Suggestions require two votes with catalog evidence. Without inference the lab still shows budget and capacity checks.

The [Node.js service](tools/poolbuy/review/engine.cjs) shares concurrent duplicate requests, limits competing work and isolates model failures with deadlines and per-model circuit breakers. [HTTP tests](tools/poolbuy/review/review.test.cjs) exercise failure and recovery paths. A [bilingual evaluation](tools/poolbuy/review/evaluate.cjs) compares the single-model and multi-model decisions.

### Single-model alternative without OpenCart

Use the same local lab and choose **Find with local AI**. Four fictional offers exercise the same JavaScript as the marketplace. Limit checks work without a model.

For semantic matching, start [Ollama](https://ollama.com/), run `ollama pull qwen2.5:3b` and choose **Find with local AI**. Try changing the brief to “स्कूल के लिए स्टील की पानी की बोतलें चाहिए, प्लास्टिक नहीं”. Then lower the budget to ₹4,000 and check why none of the steel offers qualify.

For the integrated version, use the Docker demo above and expand **Compare wholesale offers** on the marketplace. Ollama voting runs only on loopback. The Next.js demo uses the same local voting service when run on port 3000. This feature was added independently after the internship.

Estimates exclude freight, taxes and possible future tier changes. Each offer is evaluated individually. This tool never reserves inventory, changes a price or places an order. Server-side checks at commitment remain authoritative.

Run with Node.js 20 or later. The default suite uses simulated model responses. The opt-in check exercises real English and Hindi prompts against a running model.

```sh
node --test tools/poolbuy/sourcing.test.cjs
LIVE_OLLAMA=1 node --test tools/poolbuy/sourcing.test.cjs
```

## My internship work

At Click Microsystem I worked on the product catalog, category navigation, search filters and cart and checkout flows. My work spanned PHP controllers, MySQL queries and Twig storefront templates.

## Explore the implementation

| Area | Start here |
| --- | --- |
| Storefront and buyer flows | [Catalog extension](upload/extension/poolbuy/catalog/) |
| Marketplace administration | [Admin extension](upload/extension/poolbuy/admin/) |
| Local setup and checks | [PoolBuy guide](POOLBUY.md) and [verification scripts](tools/poolbuy/) |

The guide uses Docker Compose and PowerShell to set up a local sample store. Keep the sample credentials and database ports confined to an isolated development environment.

## Attribution

This repository includes the OpenCart platform alongside the PoolBuy extension. See the [original OpenCart documentation](OPENCART.md) and [license](LICENSE.md).
