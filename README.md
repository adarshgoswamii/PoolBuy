# PoolBuy

[Run the restored OpenCart demo](START-HERE.md) · [Product page](docs/storefront/shirt.jpg)

![PoolBuy storefront](docs/storefront/home.jpg)

The restored OpenCart storefront is a **local, disposable portfolio demo** using reconstructed sample data and mock payments. It is not a live marketplace. The Next.js prototype is separate.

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
