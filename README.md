# PoolBuy

PoolBuy is a wholesale marketplace. Buyers combine orders to meet a supplier’s minimum quantity and unlock volume prices.

[Browse the public demo](https://poolbuy-storefront-adarsh.beneficialdish16.chatgpt.site)

Open **Browse Categories**, choose **Fashion & Accessories**, then **Footwear**. Select a product to see its price tiers and pool progress. The public preview is read-only and uses sample data.

## Run locally

With Docker Compose installed, run this from the repository root.

```sh
docker compose -f compose.demo.yaml up --build
```

Open [the local store](http://127.0.0.1:8309/). Sign in with `buyer@example.invalid` and `DemoBuyer!42`. This shared account is for sample data only. Stopping the database clears the demo data.

## Stack and credits

PoolBuy uses OpenCart 4.1.0.4, PHP 8.4, MariaDB, Twig and JavaScript.
See the [hosted demo setup](tools/demo/HOSTING.md), [OpenCart documentation](OPENCART.md) and [GNU GPL v3 or later](LICENSE.md). Third-party components retain their own notices.
