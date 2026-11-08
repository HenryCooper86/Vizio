# Security policy

## Reporting a vulnerability

Please report security problems privately to the maintainer, through the contact you were given with your access to this repository or to the website, and not in an issue or pull request. Do not publish details before a fix has been deployed.

Include what you found, how to reproduce it (a design file, a share link or the steps in the app) and, if you have one, a suggested fix.

## What is in scope

- The browser app under `src/`: design files, share links (`#d=` fragments), browser storage, imports and exports (CSV, JSON, SVG, PNG, the HTML summary).
- The static deployment in `ops/`: the deploy script and the Nginx configuration.

Vizio has no server-side code, accounts or uploads. Designs stay in the visitor's browser, and a share link's design travels only in the URL fragment. The optional assistant sends a design summary and the visitor's own API key straight from the browser to the provider the visitor picks, only after they press Send; the key is held in memory unless they opt in to keeping it on that device, and never enters a design, share link, export or error message.

## What is out of scope

- Wrong pin, voltage or current data. That matters a great deal, but please report it as a normal issue with the datasheet link.
- Vulnerabilities in the hosting platform (AWS Lightsail) or in Nginx itself. Report those upstream.

## Supported versions

Only `main` is maintained. The deployed site follows `main`.
