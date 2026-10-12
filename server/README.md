# Vizio AI relay

The relay forwards a visitor's provider key for the duration of their request. It has no server credentials, credential environment variables, persistence, dependencies, or request logging. Run Node.js 20 or newer. No provider request is made by startup or health checks.

For local development, run `npm run ai:serve` and `npm run dev` in separate terminals. Vite proxies `/api/ai` to loopback port 3001. Local frontend origins are exactly `http://127.0.0.1:5173` and `http://localhost:5173`; Vite fails if port 5173 is unavailable. Public deployments require the exact HTTPS origin in `PUBLIC_ORIGIN` and `NODE_ENV=production`.

`POST /api/ai` requires JSON, `Origin`, `x-vizio-client: 1`, and `x-vizio-provider` (one of the 16 presets in `shared/assistant-providers.js`), and optional `x-vizio-base-url`. OpenAI-compatible providers require `Authorization: Bearer …`; Anthropic requires `x-api-key` and `anthropic-version: 2023-06-01`. Keys are forwarded only to a preset’s approved HTTPS base or an exact operator-configured base. `GET /api/ai/models` supports discovery for presets that declare it; the same authentication, origin, timeout and byte limits apply. The server derives provider paths itself. No redirect following or streaming is supported. Requests are limited to 1 MiB, replies to 2 MiB, concurrent requests to 8, and total request time to 90 seconds. Client disconnects cancel upstream work. Provider error bodies are replaced with safe messages.

`GET /api/ai/health` returns `{"enabled":true,"keyConfigured":false}` with `Cache-Control: no-store`. It verifies relay availability, not credentials or provider connectivity.

## First installation on the existing Lightsail host

These steps install the relay without creating or configuring any API keys.

1. Install a verified Node.js LTS distribution at an operator-managed location and link its executable to `/usr/local/bin/node`. Verify `/usr/local/bin/node --version` reports v20 or newer. The service's dynamic user must be able to traverse that path. Avoid installing the runtime under a user's home directory because `ProtectHome=yes` hides it.
2. Upload `ops/vizio-ai.service` and `ops/nginx-vizio.conf` to temporary files on the server, then run:

```sh
sudo install -m 0644 /tmp/vizio-ai.service /etc/systemd/system/vizio-ai.service
sudo systemctl daemon-reload
sudo systemctl enable vizio-ai.service
sudo cp /etc/nginx/sites-available/vizio /etc/nginx/vizio-before-ai.conf
sudo install -m 0644 /tmp/nginx-vizio.conf /etc/nginx/sites-available/vizio
sudo nginx -t
sudo systemctl reload nginx
```

3. Commit the release and run `VIZIO_SSH_KEY=/absolute/path/to/key.pem ./ops/deploy-lightsail.sh` locally. The deploy user needs noninteractive permission for `systemctl restart vizio-ai.service` and `systemctl stop vizio-ai.service` (the existing Ubuntu account's sudo policy may already provide it). The script runs frontend/relay tests and build, uploads the static build plus `server/index.js`, its ESM package marker, the shared provider registry and its ESM marker, switches the current symlink, restarts the service, and checks health without keys. It restores the previous release and service on failure. A pre-relay rollback stops the service.
4. Check the installation without credentials:

```sh
sudo systemctl status vizio-ai.service --no-pager
curl -fsS http://127.0.0.1:3001/api/ai/health
curl -fsS https://vizio.bionicloud.net/api/ai/health
```

Only Nginx exposes HTTPS; the relay binds `127.0.0.1:3001`. Do not open port 3001 in the Lightsail firewall. Nginx disables buffering and API access logs so bodies and keys are not written to disk; `/server/` is denied on the HTTP IP and HTTPS endpoints.

For a manual rollback, switch `/var/www/vizio/current` using the existing atomic symlink procedure, then run `sudo systemctl restart vizio-ai.service`. If the selected release predates the relay, run `sudo systemctl stop vizio-ai.service` instead. Browser project data remains local.

## Verification

`npm run test:server` starts ephemeral loopback servers and mocks all provider fetches. `python3 ops/test-release.py` tests the release switch and relay rollback with isolated files and mocked systemd/HTTP. Neither test uses real provider keys or makes provider calls.

## Custom Base URLs

Set `AI_BASE_URLS` to a comma-separated list of exact HTTPS bases, for example `https://ollama.com/v1,https://compatible.example/v1`. This operator setting grants those destinations permission to receive visitors’ selected provider keys. Each base must omit credentials, query, fragment and final request path. No wildcards or hostname-suffix matching are accepted. A user-entered URL is rejected until approved by this list. Use a systemd override to configure it, then restart the service.

Qwen’s workspace-specific regional URLs also require this exact configuration. The presets include shared regional bases and never silently switch regions or billing routes. See [provider instructions](../docs/assistant-providers.md).
