# Lightsail deployment

Target: `ubuntu@18.220.202.124`; public URL: **https://vizio.bionicloud.net/**.

The Lightsail instance `Vizio` in `us-east-2` has static IP `Vizio-static-ip` (`18.220.202.124`). The `vizio` A record in the existing Lightsail DNS zone `bionicloud.net` points to it. The apex domain record is unchanged. The prior ephemeral address `3.147.52.84` is retired.

The server hosts only the static application; there is no server-side code, relay or service. The repository and SSH private key remain local/private. Designs are stored in each visitor’s browser. The domain redirects HTTP to HTTPS. Browser storage is specific to an origin: import your exported JSON backups at the new HTTPS domain to transfer existing designs. The user confirmed backups before the static IP switch.

## Server setup

Nginx was installed from Ubuntu's package repository after inspection confirmed no existing web app. `ops/nginx-vizio.conf` is installed at `/etc/nginx/sites-available/vizio` and linked from `sites-enabled`. Its site root is `/var/www/vizio/current`. The Ubuntu default site can coexist because the Vizio configuration explicitly matches its static IP and domain. The plain-HTTP IP endpoint answers only the deploy health check made on the server itself (`/` from 127.0.0.1 or ::1); every other request to it redirects to https://vizio.bionicloud.net/.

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

The ACME account has no notification email. Renewal is handled by the system timer. After installing the final Nginx config, run `sudo nginx -t` before reloading. The pre-domain configuration backup is `/etc/nginx/vizio-before-domain.conf`; it references the retired IP and needs updating if used for recovery.

## Release

Commit the code first. From the repository root:

```sh
VIZIO_SSH_KEY=/absolute/path/to/your-key.pem ./ops/deploy-lightsail.sh
```

The script requires a clean working tree, runs all tests with two workers plus the production build, uploads `dist` and `THIRD_PARTY_NOTICES.md`, creates a timestamped release directory, switches the current symlink atomically, and compares the server response against the uploaded index. A failed health check restores the preceding release; on a first deployment it removes the current link. Set `VIZIO_HOST` only when intentionally deploying to a different configured host. Keep the SSH key outside this repository.

## Rollback

Inspect the releases and current link over SSH. After choosing an existing release directory:

```sh
ln -s /var/www/vizio/releases/CHOSEN_RELEASE /var/www/vizio/next
mv -Tf /var/www/vizio/next /var/www/vizio/current
```

Run these commands on the server as `ubuntu`, replacing `CHOSEN_RELEASE` with an actual retained directory. Old release assets remain available for rollback. This does not alter browser-local project data.

## One-time cutover (run only with the owner's go-ahead)

This retires the old AI relay. Run the steps in order. Commands marked **server** run over SSH on the server as `ubuntu`; commands marked **laptop** run in the repository on your own machine. Do not run any of it before the owner approves.

1. Back up (**server**): note the current release and copy the live Nginx config.
   ```sh
   ls /var/www/vizio/releases
   readlink /var/www/vizio/current
   sudo cp /etc/nginx/sites-available/vizio /etc/nginx/vizio-before-static.conf
   ```
2. Upload the new config (**laptop**):
   ```sh
   scp -i "$VIZIO_SSH_KEY" ops/nginx-vizio.conf ubuntu@18.220.202.124:/tmp/vizio.conf
   ```
3. Stage and test it before touching the relay (**server**). Nginx isn't reloaded yet, so the live site doesn't change:
   ```sh
   sudo cp /tmp/vizio.conf /etc/nginx/sites-available/vizio
   sudo nginx -t
   ```
   If `nginx -t` fails, restore the backup and stop:
   ```sh
   sudo cp /etc/nginx/vizio-before-static.conf /etc/nginx/sites-available/vizio
   sudo nginx -t
   ```
4. Retire the relay (**server**):
   ```sh
   sudo systemctl disable --now vizio-ai.service
   sudo rm /etc/systemd/system/vizio-ai.service
   sudo systemctl daemon-reload
   ```
5. Apply the new config (**server**):
   ```sh
   sudo nginx -t && sudo systemctl reload nginx
   ```
6. Deploy the new app (**laptop**):
   ```sh
   VIZIO_SSH_KEY=/absolute/path/to/your-key.pem ./ops/deploy-lightsail.sh
   ```
7. Verify that **https://vizio.bionicloud.net/** shows the new app, and that `http://18.220.202.124/` redirects to it.
8. Rollback (**server**): relink `current` to the release noted in step 1 (see Rollback above), then restore the old config:
   ```sh
   sudo cp /etc/nginx/vizio-before-static.conf /etc/nginx/sites-available/vizio
   sudo nginx -t && sudo systemctl reload nginx
   ```
   The old config proxies `/api/ai` to a relay that no longer runs, so the AI routes stay dead after a rollback.

The Node runtime at `/opt/node-v24.21.0-linux-x64` (linked at `/usr/local/bin/node`) can be removed later, but removal is not required.

## Deployment regression check

Run `python3 ops/test-release.py` after `npm run build` (works on macOS and Linux). It uses temporary directories and a stub HTTP response to test asset retention and rollback without changing the running site.
