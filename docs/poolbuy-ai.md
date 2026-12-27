# OpenCart sourcing checks

Use the storefront's **Find products with AI** control. The catalog snapshot supplies prices, taxes, quantities, titles and SKUs. The optional local model only reorders eligible candidates. It cannot verify colour, delivery or inventory.

## Reproduce on mobile and desktop

1. Enter “Find 50 cotton T-shirts under ₹25,000” and press Enter. Require “240 GSM”. The sample total is ₹22,872.
2. Change the search to “black cotton T-shirts”. The listing omits black. Require every search term to exclude the unconfirmed match before ranking.
3. Remove “black”, save the offer and reload. Confirm that the quote preserves quantity 50. Clear saved offers.

The strict filter uses normalized words, including singular forms. A title match is evidence from a listing, never independent supplier verification. Recheck all terms with the seller.

## Remaining work

- Compare the snapshot against current OpenCart pool stock and tier prices. Revalidate before ordering.
- Measure multilingual retrieval quality and latency with and without the local worker.
- Bring evidence and editable quote drafts to product, nearby and comparison views.
- Verify buyer and seller permissions in isolated signed-in fixtures before adding account-specific suggestions.
