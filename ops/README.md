# Lightsail deployment

Target: `ubuntu@13.125.192.196`; public URL: **https://vizio.bionicloud.net/**.

The Lightsail instance `Vizio` in `ap-northeast-2` (Seoul) has static IP `Vizio-static-ip-seoul` (`13.125.192.196`). The `vizio` A record in the Lightsail DNS zone `bionicloud.net` points to it. The apex domain record is unchanged. The instance firewall allows TCP 22, 80 and 443. SSH uses the Lightsail default key for the Seoul region (download it from the instance's Connect page; keep it outside this repository).

The earlier instance in `us-east-2` (`18.220.202.124`, with the AI relay) is no longer referenced by DNS and can be deleted.

The server hosts only the static application; there is no server-side code, relay or service. The repository and SSH private key remain local/private. Designs are stored in each visitor’s browser. The domain redirects HTTP to HTTPS. Browser storage is specific to an origin: import your exported JSON backups at the new HTTPS domain to transfer existing designs.

## Server setup

Nginx 1.24 and certbot were installed from Ubuntu 24.04's package repository on a fresh instance (2026-11-02). `ops/nginx-vizio.conf` is installed at `/etc/nginx/sites-available/vizio` and linked from `sites-enabled`; the Ubuntu default site link was removed. The pre-certificate (plain-HTTP) config is kept at `/etc/nginx/vizio-stage1.conf`. Its site root is `/var/www/vizio/current`. The Ubuntu default site can coexist because the Vizio configuration explicitly matches its static IP and domain. The plain-HTTP IP endpoint answers only the deploy health check made on the server itself (`/` from 127.0.0.1 or ::1); every other request to it redirects to https://vizio.bionicloud.net/.

`/var/www/vizio`, `/var/www/vizio/releases`, and `/var/www/vizio/shared/assets` are owned by `ubuntu`. Releases need no sudo. Fingerprint-named files from every release are copied into `/var/www/vizio/shared/assets` before switching HTML. Nginx serves this append-only directory so existing tabs can still load their original chunks, including after rollback. Do not prune shared files while their release may still be open in a browser. Nginx serves fingerprinted assets with long cache lifetimes and revalidates the HTML entry point. Apply changed site configuration with `sudo nginx -t` before reloading Nginx.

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

The ACME account has no notification email. Renewal is handled by the system timer, and the deploy hook is installed and passes `certbot renew --dry-run`. After installing the final Nginx config, run `sudo nginx -t` before reloading. Note: Nginx 1.24 needs `listen 443 ssl http2;`; the newer `http2 on;` directive is unknown to it.

## Release

Commit the code first. The deploy script runs the unit tests and the build, not the browser smoke tests: while CI is not there to run them on the push, run `npm run verify` first (`ops/verify.sh`: everything CI's `test` job runs). From the repository root:

```sh
VIZIO_SSH_KEY=/absolute/path/to/LightsailDefaultKey-ap-northeast-2.pem ./ops/deploy-lightsail.sh
```

The script requires a clean working tree, runs all tests with two workers plus the production build, uploads `dist` and `THIRD_PARTY_NOTICES.md`, creates a timestamped release directory, switches the current symlink atomically, and compares the server response against the uploaded index. A failed health check restores the preceding release; on a first deployment it removes the current link. Set `VIZIO_HOST` only when intentionally deploying to a different configured host. Keep the SSH key outside this repository.

## Rollback

Inspect the releases and current link over SSH. After choosing an existing release directory:

```sh
ln -s /var/www/vizio/releases/CHOSEN_RELEASE /var/www/vizio/next
mv -Tf /var/www/vizio/next /var/www/vizio/current
```

Run these commands on the server as `ubuntu`, replacing `CHOSEN_RELEASE` with an actual retained directory. Old release assets remain available for rollback. This does not alter browser-local project data.

## First release on a fresh server

The first deploy replaces the `placeholder` release that the server setup left in `/var/www/vizio/releases` (it only shows "Vizio is being set up."). Nothing else is needed: the directories, Nginx config, certificate and renewal hook are already in place. The old `us-east-2` server was never cut over; its AI relay simply stopped being reachable when the `vizio` DNS record was recreated for the Seoul instance.

## Deployment regression check

Run `python3 ops/test-release.py` after `npm run build` (works on macOS and Linux). It uses temporary directories and a stub HTTP response to test asset retention and rollback without changing the running site.

## Content-Security-Policy and the theme script

`index.html` has a small inline classic `<script>` in `<head>` that sets `data-theme` on `<html>` from the stored theme choice before the first paint (no flash of the wrong theme). The site sends no Content-Security-Policy today. If one is ever added, either allow this script by its `sha256-...` hash in `script-src` (recompute the hash whenever the script text changes) or move it to a same-origin file; otherwise a remembered Light or Dark choice would flash the system theme on load. The font link's inline `onload` handler needs the same treatment.
