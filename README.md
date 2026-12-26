# PoolBuy

[OpenCart storefront](https://poolbuy-production.up.railway.app/) · [351 products](https://poolbuy-six.vercel.app/marketplace) · [AI sourcing](https://poolbuy-six.vercel.app/source) · [Local groups](https://poolbuy-six.vercel.app/groups) · [Checks](https://github.com/adarshgoswamii/PoolBuy/actions/workflows/poolbuy-sourcing.yml)

PoolBuy lets buyers pool wholesale orders, compare order costs and unlock lower prices together. The Next.js demo brings the OpenCart sample catalog into the buyer, seller and admin workflows. It includes 14 departments, 185 subcategories and 35 sample illustrations. The remaining listings use labeled category cards.

The [main entry link](https://poolbuy-six.vercel.app/) checks the OpenCart database before forwarding visitors. If the service is waking up or offline, it serves the Next.js preview. The **Features** menu links to the full-catalog AI ranker, local groups and buyer/seller simulator. Those simulations use tab-local data and do not share accounts or orders with OpenCart.

The [hosted OpenCart demo](deploy/README.md) rebuilds its sample database when the container starts. Use fictional details only. Free hosting can sleep and restart.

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
