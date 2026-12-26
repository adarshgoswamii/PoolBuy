# PoolBuy sourcing review service

A buyer asks for steel bottles and rules out plastic. A valid quote such as “water bottle” can still describe the wrong material. This service asks independent models to judge product fit and shows their agreement alongside the original listing.

## Run locally

Use Node.js 20+ and a running [Ollama](https://ollama.com/) installation. From the repository root run

```sh
ollama pull qwen2.5:3b
ollama pull llama3.2:3b
ollama pull gemma2:2b
node tools/poolbuy/review/server.cjs
```

Open [the local lab](http://127.0.0.1:8012/) and choose **Get a second opinion**. The sample uses fictional offers. The OpenCart marketplace on http://localhost or http://127.0.0.1 (port 80) uses the same control and sends eligible offers from its current page. Keep the service on loopback. The existing **Find with local AI** calls Qwen directly for a faster first pass.

## Why use multiple models?

Qwen handles synonyms and multilingual requests. Llama independently checks specifications and exclusions. The third review costs another model load, so Gemma only sees listings with one positive vote after the first two attempts. For example, if Qwen selects both the steel and plastic bottles while Llama selects only steel, Gemma sees only plastic. No model sees another model’s response.

| Positive votes | Completed reviews | Buyer sees |
| --- | --- | --- |
| Two | Two or three | Suggestion with title evidence and model names |
| One | Any | Manual review |
| Zero | Fewer than two | Manual review |
| Zero | Two | No model match |

The parser drops invalid IDs and evidence missing from a title. A missing vote can reflect an omission. Agreement can still be wrong. Buyers should inspect listings. Requiring two votes may reject valid offers, particularly for multilingual queries. The service never authorizes a transaction.

## HTTP contract

```sh
curl http://127.0.0.1:8012/review -H 'Content-Type: application/json' \
  -d '{"brief":"Steel only","candidates":[{"id":0,"title":"Steel bottle","unit":"pieces"}]}'
curl http://127.0.0.1:8012/metrics
```

- POST /review accepts a brief of up to 500 characters and 1–12 unique page IDs (0–11). Only title, unit and ID enter the model request with the brief. Avoid personal details. Treat this catalog snapshot as untrusted input. OpenCart checks commitments separately.
- HTTP 200 includes decisions with supporting quotes and per-model ballots. Check ballot status for outages. Invalid input, oversized bodies and unsupported media types return 400, 413 and 415 respectively.
- A single active review bounds concurrency. Simultaneous identical normalized requests share the same promise. Other work receives 429 with Retry-After. The service discards the promise after completion. There is no persistent prompt cache.
- Inference is sequential with a 45-second deadline per call. Two consecutive failures pause a model for 30 seconds. The next eligible request after cooldown probes recovery. This state and GET /metrics counters are process-local. The service does not log request bodies or store prompts on disk.
- This is a local tool. There is no remote authentication, distributed coordination or shared state across processes. The single-model path bypasses the review service and its concurrency controls.

## Verification

```sh
node --test tools/poolbuy/sourcing.test.cjs tools/poolbuy/review/review.test.cjs
node tools/poolbuy/review/evaluate.cjs
```

The first command uses simulated responses unless LIVE_OLLAMA is enabled for the single-model smoke test. The second runs real models directly through the engine. It compares Qwen’s first ballot and the final suggestion set against eight hand-labelled English and Hindi cases. Check exact-set counts, items left for manual review, calls and elapsed time. An unavailable model aborts scoring. Inspect individual cases before claiming improvement. This small fixture cannot establish production accuracy.
