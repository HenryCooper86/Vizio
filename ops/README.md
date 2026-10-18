# Lightsail deployment

Target: `ubuntu@18.220.202.124`; public URL: **https://vizio.bionicloud.net/**.

The Lightsail instance `Vizio` in `us-east-2` has static IP `Vizio-static-ip` (`18.220.202.124`). The `vizio` A record in the existing Lightsail DNS zone `bionicloud.net` points to it. The apex domain record is unchanged. The prior ephemeral address `3.147.52.84` is retired.

The server hosts the static application and a loopback AI provider relay. The repository and SSH private key remain local/private. Designs are stored in each visitor’s browser; using the optional AI assistant sends current project context and chat through the relay to the selected provider. No provider key is configured on the server. The domain redirects HTTP to HTTPS. Browser storage is specific to an origin: import your exported JSON backups at the new HTTPS domain to transfer existing designs. The user confirmed backups before the static IP switch.

## Server setup

Nginx was installed from Ubuntu's package repository after inspection confirmed no existing web app. `ops/nginx-vizio.conf` is installed at `/etc/nginx/sites-available/vizio` and linked from `sites-enabled`. Its site root is `/var/www/vizio/current`. The Ubuntu default site can coexist because the Vizio configuration explicitly matches its static IP and domain. A direct HTTP IP endpoint is retained for deployment health checks.

`/var/www/vizio`, `/var/www/vizio/releases`, and `/var/www/vizio/shared/assets` are owned by `ubuntu`. The AI relay uses a verified Node.js 24.21.0 runtime at `/opt/node-v24.21.0-linux-x64`, linked at `/usr/local/bin/node`. Releases use sudo only to restart or stop `vizio-ai.service`; see [relay setup](../server/README.md). Fingerprint-named files from every release are copied into `/var/www/vizio/shared/assets` before switching HTML. Nginx serves this append-only directory so existing tabs can still load their original 3D/export chunks, including after rollback. Do not prune shared files while their release may still be open in a browser. Nginx serves fingerprinted assets with long cache lifetimes and revalidates the HTML entry point.

Asset locations explicitly retain the standard Nginx MIME map and add `.mjs` as `application/javascript`; the PDF module worker cannot run with an octet-stream response under `nosniff`. Apply changed site configuration with `sudo nginx -t` before reloading Nginx. The worker URL uses a `?module` cache key so browsers that cached the original incorrect MIME response do not require a hard refresh.

## HTTPS and renewal

Ubuntu's `certbot` package obtained a Let's Encrypt certificate using webroot validation. The public HTTP challenge path `/.well-known/acme-challenge/` serves `/var/www/letsencrypt`; all other domain HTTP requests redirect to HTTPS. TLS permits versions 1.2 and 1.3. In Lightsail, TCP 443 is allowed for public IPv4 traffic. There is no AAAA record.

Certificate files remain on the server under `/etc/letsencrypt/live/vizio.bionicloud.net/`. `certbot.timer` renews automatically. Install `ops/renew-nginx.sh` at `/etc/letsencrypt/renewal-hooks/deploy/reload-nginx` (mode 755) so Nginx reloads a renewed certificate. Test renewal with:

```sh
sudo certbot renew --dry-run --run-deploy-hooks --no-random-sleep-on-renew
```

For a fresh server, first serve the domain over port 80 with the challenge location above and create `/var/www/letsencrypt`. Obtain the certificate before installing the final TLS configuration:

```sh
sudo certbot certonly --webroot -w /var/www/letsencrypt -d vizio.bionicloud.net \
  --non-interactive --agree-tos --register-unsafely-without-email
```

The ACME account has no notification email. Renewal is handled by the system timer. After installing the final Nginx config, run `sudo nginx -t` before reloading. The pre-domain configuration backup is `/etc/nginx/vizio-before-domain.conf`; it references the retired IP and needs updating if used for recovery.

## Release

Commit the code first. From the repository root:

```sh
VIZIO_SSH_KEY=/absolute/path/to/your-key.pem ./ops/deploy-lightsail.sh
```

The script requires a clean working tree, runs all frontend tests with two workers plus the relay tests and production build, uploads `dist` plus the relay server, creates a timestamped release directory, switches the current symlink atomically, restarts the relay, checks its no-key health endpoint, and compares the server response against the uploaded index. A failed health check restores the preceding release and restarts its relay, or stops the relay if the preceding release predates it. On a first deployment it removes the current link. Set `VIZIO_HOST` only when intentionally deploying to a different configured host. Keep the SSH key outside this repository.

## Rollback

Inspect the releases and current link over SSH. After choosing an existing release directory:

```sh
ln -s /var/www/vizio/releases/CHOSEN_RELEASE /var/www/vizio/next
mv -Tf /var/www/vizio/next /var/www/vizio/current
sudo systemctl restart vizio-ai.service
```

Run these commands on the server as `ubuntu`, replacing `CHOSEN_RELEASE` with an actual retained directory. If rolling back to a release without `server/index.js`, stop `vizio-ai.service` instead of restarting it. Old release assets remain available for rollback. This does not alter browser-local project data.

## Deployment regression check

On Linux with GNU coreutils, run `python3 ops/test-release.py`. It uses temporary directories and a stub HTTP response to test asset retention and rollback without changing the running site.
