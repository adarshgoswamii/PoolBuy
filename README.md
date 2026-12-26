# PoolBuy

**[Explore the live storefront](https://poolbuy-storefront-adarsh.beneficialdish16.chatgpt.site)**

Browse categories and product pages in the read-only demo. Some product images are AI-generated illustrations. Sign-in, checkout and payments are disabled.

PoolBuy is a wholesale marketplace built on OpenCart. Buyers combine smaller orders to reach a seller’s minimum quantity. When a pool locks, the best unlocked price tier applies to everyone in the pool.

## Buyer sourcing assistant · portfolio extension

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
