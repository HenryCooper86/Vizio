# Lightsail deployment

Target: `ubuntu@3.147.52.84`; public preview: `http://3.147.52.84/`.

The server hosts only static build assets. The repository and SSH private key remain local/private. No project data is sent to the server; each visitor uses browser storage. The IP preview uses HTTP. Configure a domain and trusted HTTPS before treating it as a permanent production address; moving to a new origin requires JSON export/import to transfer existing designs.

## Server setup

Nginx was installed from Ubuntu's package repository after inspection confirmed no existing web app. `ops/nginx-vizio.conf` is installed at `/etc/nginx/sites-available/vizio` and linked from `sites-enabled`. Its site root is `/var/www/vizio/current`. The Ubuntu default site can coexist because the Vizio configuration explicitly matches the supplied IP.

`/var/www/vizio`, `/var/www/vizio/releases`, and `/var/www/vizio/shared/assets` are owned by `ubuntu`. Application releases require no sudo and do not install Node on the server. Fingerprint-named files from every release are copied into `/var/www/vizio/shared/assets` before switching HTML. Nginx serves this append-only directory so existing tabs can still load their original 3D/export chunks, including after rollback. Do not prune shared files while their release may still be open in a browser. Nginx serves fingerprinted assets with long cache lifetimes and revalidates the HTML entry point.

## Release

Commit the code first. From the repository root:

```sh
VIZIO_SSH_KEY=/absolute/path/to/your-key.pem ./ops/deploy-lightsail.sh
```

The script requires a clean working tree, runs tests/build, uploads only `dist`, creates a timestamped release directory, switches the current symlink atomically, and compares the server's response against the uploaded index. A failed health check restores the preceding release when one exists, or removes the current link on the first deployment. Set `VIZIO_HOST` only when intentionally deploying to a different configured host. Keep the SSH key outside this repository.

## Rollback

Inspect the releases and current link over SSH. After choosing an existing release directory:

```sh
ln -s /var/www/vizio/releases/CHOSEN_RELEASE /var/www/vizio/next
mv -Tf /var/www/vizio/next /var/www/vizio/current
```

Run these commands on the server as `ubuntu`, replacing `CHOSEN_RELEASE` with an actual retained directory. Old release assets remain available for rollback. This does not alter browser-local project data.

## Deployment regression check

On Linux with GNU coreutils, run `python3 ops/test-release.py`. It uses temporary directories and a stub HTTP response to test asset retention and rollback without changing the running site.
