# PoolBuy

**[Explore the live storefront](https://poolbuy-storefront-adarsh.beneficialdish16.chatgpt.site)**

Browse categories and product pages in the read-only demo. Some product images are AI-generated illustrations. Sign-in, checkout and payments are disabled.

PoolBuy is a wholesale group-buying project built on OpenCart 4.1.0.4.

## Verified features

- Browse categories and product pages in the read-only storefront demo.
- Check wholesale pricing tiers for gaps, overlaps and invalid prices.
- Calculate the unlocked unit price and progress toward the minimum order quantity from the combined quantity.
- Calculate price adjustments for earlier reservations when a better tier becomes available.

The [PHP tests](tests/poolbuy/) verify the pricing and quantity rules. The public demo uses sample data from a separate storefront build.

## My internship work

At Click Microsystem I worked on the product catalog, category navigation, search filters and cart and checkout flows. My work spanned PHP controllers, MySQL queries and Twig storefront templates.

## Explore the implementation

| Area | Start here |
| --- | --- |
| Storefront and buyer flows | [Catalog extension](upload/extension/poolbuy/catalog/) |
| Marketplace administration | [Admin extension](upload/extension/poolbuy/admin/) |
| Local setup and checks | [PoolBuy guide](POOLBUY.md) and [verification scripts](tools/poolbuy/) |

The guide uses Docker Compose and PowerShell to set up a local sample store. Keep the sample credentials and database ports confined to an isolated development environment.

## Credits

PoolBuy was created by [Adarsh Goswami](https://github.com/adarshgoswamii).
Adarsh developed the original PoolBuy extension, storefront customizations, tests and setup scripts.

Shreyas Gupta contributed to the OpenCart extension, administration screens and storefront, and developed the Next.js and Supabase implementation in this repository.

PoolBuy is built on [OpenCart](https://github.com/opencart/opencart/tree/4.1.0.4), licensed under the GNU General Public License, version 3 or later (GPL-3.0-or-later).
Third-party components including Twig, CKEditor and Font Awesome retain their own licenses and notices.

See the [original OpenCart documentation](OPENCART.md) and [license](LICENSE.md).

Copyright (c) 2026 Adarsh Goswami (PoolBuy documentation).
