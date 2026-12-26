# PoolBuy

**[Try AI sourcing](https://poolbuy-six.vercel.app/source)** · [Marketplace demo](https://poolbuy-six.vercel.app/marketplace) · [Real-model test run](https://github.com/adarshgoswamii/PoolBuy/actions/runs/51642753954)

**[Explore the live storefront](https://poolbuy-storefront-adarsh.beneficialdish16.chatgpt.site)**

Browse categories and product pages in the read-only demo. Some product images are AI-generated illustrations. Sign-in, checkout and payments are disabled.

PoolBuy is a wholesale marketplace built on OpenCart. Buyers combine smaller orders to reach a seller’s minimum quantity. When a pool locks, the best unlocked price tier applies to everyone in the pool.

## Public AI sourcing demo

A print shop needs 50 black T-shirts for ₹25,000. Sorting by cost puts a USB-C cable first. Open the [sourcing lab](https://poolbuy-six.vercel.app/source), choose **Print shop** and select **Rank with AI**. Compare the top offer with its original listing. Lower the budget to ₹20,399 and the ₹20,400 offer drops out regardless of its model score.

The public Next.js app uses sample data. The first AI run downloads roughly 150 MB from Hugging Face and jsDelivr. A browser worker runs quantized SmolLM2-135M-Instruct locally via Transformers.js and WebAssembly. No API key, account or Ollama installation is required for this demo. The app sends no brief to a hosted inference endpoint. Price comparison works independently if inference is cancelled or unavailable.

### How an offer earns its rank

1. [Eligibility and costing](src/lib/sourcing.ts) check status, expiry, stock, buyer limits, remaining capacity and total budget. The comparison and join page share one fee and tax calculation.
2. [The worker](public/poolbuy-ranker.js) scores the same buyer request after each eligible catalog passage. It averages the log probability assigned by the causal language model to each request token. Higher scores place a product earlier. Using the model as a ranker keeps product IDs and commercial terms under application control.
3. [The interface](src/app/source/page.tsx) rejects duplicate, unknown or missing IDs, shows literal catalog evidence and flags unsupported wording. A relative ranking cannot certify suitability. Exclusions and missing specifications need buyer review.

### Measured behavior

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

For the integrated version, follow [local store setup](POOLBUY.md) and expand **Compare wholesale offers** on the marketplace. AI runs only from localhost or 127.0.0.1. The linked hosted storefront is a separate read-only demo. This feature was added independently after the internship.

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
