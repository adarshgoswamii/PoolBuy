# PoolBuy local storefront

This build restores the OpenCart storefront from the December project archive. The Next.js prototype, static HTML and older screenshots are separate from this demo.

## Start on Windows

1. Extract the ZIP to a new folder and start Docker Desktop in Linux containers mode.
2. In that folder open PowerShell and run the command below.

```powershell
docker compose -f compose.demo.yaml up --build
```

3. Wait for the PHP development server message, then open [PoolBuy](http://127.0.0.1:8309/). The first build needs internet access to download PHP, MariaDB and build packages.
4. Try [footwear](http://127.0.0.1:8309/index.php?route=product/category&path=201_20106), [T-shirt options](http://127.0.0.1:8309/index.php?route=product/product&product_id=42) and [the cart](http://127.0.0.1:8309/index.php?route=checkout/cart).

Stop with Ctrl+C and run `docker compose -f compose.demo.yaml down`. This preview uses disposable data. Stopping the database removes demo edits. Start both services together. To reset a partial startup, run the down command before starting again.

## Release scope

This is a localhost-only portfolio preview, not a live marketplace. All suppliers, stock, contact details, prices, GST claims, terms and policies are demonstration content. Do not publicly deploy this PHP demo, enable real payment or mail services, or collect customer data. Photos with unverified rights must be removed or replaced before public distribution. The separate Next.js preview is not evidence that the OpenCart demo works.

## What is included

- The store uses a separate, temporary database. No Windows database, tunnel, paid hosting or real payment provider is required. The web server only binds to local port 8309 on the host. Avoid entering real customer or payment data.
- The reconstructed catalog uses the supplied product CSV and image audit. It includes 351 products, 199 categories and demo pool volumes. Stock, supplier, descriptions and options are sample data. The original database was missing.
- [Image inventory](tools/demo/photos.md) explains the 35 illustrated products. Other products have placeholders. Replace illustrative images, sample contacts, homepage marketing figures and demo terms before public use.
- The demo includes the OpenCart 4.1.0.4 CLI installer and English sample SQL from the official OpenCart release. See [license](LICENSE.md).
- No live order, email, shipping, payment or third-party postal service was tested. The local PHP/MariaDB stack was tested directly. The Docker image still needs a Docker Desktop build.

## Verification

Startup validates every active pool and tier ladder, then checks historical pool preservation in a rolled-back transaction. The PHP suite runs with `php tools/phpunit.phar` using PHP 8.4. Browser checks need Node.js and Playwright with Chromium. With the server running, set `POOLBUY_URL` to `http://127.0.0.1:8309/` and run the five scripts below. Auth layout checks simulate the postal lookup.

```powershell
$env:POOLBUY_URL = "http://127.0.0.1:8309/"
node tools/verify_entire_catalogue_suite.js
node tools/verify_product_options_suite.js
node tools/verify_pdp_redesign.js
node tools/verify_auth_overlap.js
node tools/demo/verify-registration.js
```

## Preview

![Homepage](docs/storefront/home.jpg)

![Options and group pricing](docs/storefront/shirt.jpg)

![Footwear](docs/storefront/shoes.jpg)

[Mobile homepage](docs/storefront/mobile.jpg)
