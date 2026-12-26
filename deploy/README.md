# Single-service OpenCart demo

Use the repository root as build context. Use `.railway/railway.ts` for Railway infrastructure as code. For manual setup, set `RAILWAY_DOCKERFILE_PATH=deploy/Dockerfile` and the health check path `/healthz` before deploying. Enable sleeping when available. Choose one setup method to avoid duplicate services. Use a generated Railway domain targeting the injected PORT. Redeploy after generating a domain if the first build started without RAILWAY_PUBLIC_DOMAIN. Check /healthz for ready and verify that links use the public HTTPS origin.

This container starts a fresh private MariaDB on loopback and seeds the sample catalog on each start. Sleep or restart can clear sessions, orders and registrations. Use fictional data only. No separate database, volume, paid provider or API key is needed. The root railway.json targets the separate MySQL setup and is unsuitable for this disposable demo.
