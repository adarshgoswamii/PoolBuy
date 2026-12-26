# PoolBuy

**[Explore the live storefront](https://poolbuy-storefront-adarsh.beneficialdish16.chatgpt.site)**

Browse categories and product pages in the read-only demo. Some product images are AI-generated illustrations. Sign-in, checkout and payments are disabled.

PoolBuy is a wholesale marketplace built on OpenCart. Buyers combine smaller orders to reach a seller’s minimum quantity. When a pool locks, the best unlocked price tier applies to everyone in the pool.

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
