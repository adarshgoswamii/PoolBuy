# Demo catalog images

The supplied image register listed 351 products and 364 gallery entries. The archive lacked 93 referenced main photos and 17 gallery files. Some other filenames had plausible product descriptions but contained unrelated photos. For example, the image for pearls showed a sneaker, and the packaging tape image showed a lumber yard.

The demo uses a conservative selection of representative photos for 10 products and 29 categories, plus alternate views for two products. Product identity, material, dimensions, origin and licensing cannot be established from thumbnails. The demo makes no certification of those properties. Blank image fields deliberately leave room for verified replacements. Category assignments and pricing come from the supplied audit and CSV, with legacy subcategories moved under active parents and rings and bracelets placed in their respective jewellery categories.

The supplied register labels the following as **GENERATED — REPRESENTATIVE**.

- Footwear category 20106
- Derby shoes 2008, including both additional gallery views
- Work boots 2253, including both additional gallery views

The other selected photos are illustrative. Their original provenance was not independently established. Confirm usage rights before publishing them.

To add missing photos, place approved files under `upload/image/catalog/` and set the corresponding `image` or `gallery` paths in `seed-data/catalog.json`, relative to `upload/image/`. Use the same item in every gallery view. Run the demo installer on a new disposable database to load the revised fixtures.

An additional 25 original AI illustrations from the bundled sprite sheet are labeled **GENERATED — REPRESENTATIVE**. The assignment list and coordinates are in photos.php. This brings the local demo to 35 illustrated products. These examples do not establish an exact visual match for a supplier's stock.
