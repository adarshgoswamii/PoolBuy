# Disposable hosted demo

This configuration is separate from the public static preview. It needs a Docker host, a dedicated hostname pointing to that host, and ports 80 and 443 available to Caddy. Do not attach an existing database, customer export or live payment credentials.

After approval, run from the project root with a hostname you control in place of the example.

```sh
export PB_HOST=demo.example.invalid
export PB_ROOT_PASSWORD="$(openssl rand -hex 32)"
export PB_DEMO_PASSWORD="$(openssl rand -hex 24)"
docker compose -f compose.hosted.yaml up -d --build
```

Open the HTTPS hostname and choose **Sign in**, then **Sign in as demo buyer**. The shared sample account uses OpenCart’s normal login token. The demo includes a seeded catalog and simulated buying volume. The PoolBuy gateway is set to mock. Public checkout, payment endpoints, registration, profile changes and admin routes are blocked. No card details are needed.

Caddy forwards requests to a single PHP entry point. PHP and MariaDB are on an internal network with no published ports. The demo disables mail delivery and admin accounts. Only the TLS certificate volume persists. To reset, run `docker compose -f compose.hosted.yaml down` in the same shell, then repeat the startup steps. Never commit the generated environment values.

## Railway demo

Use a new service on the Free plan with branch `demo/railway-opencart` and the root `railway.json`. Generate a Railway public domain and redeploy once it is available. No database service, volume or credentials are needed. Railway handles HTTPS. The container seeds an isolated MariaDB database on startup, so restarts reset accounts and sample data. The service can sleep or stop when the free allowance runs out.
