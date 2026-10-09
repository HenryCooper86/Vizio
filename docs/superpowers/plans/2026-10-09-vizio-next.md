# Vizio next release implementation

Execute natively in the existing managed worktree; keep the original project and history.

1. [x] Extend validated data contracts with version 2, spatial poses, groups, additional assets, and backward-compatible reads/backups. Add regression tests first.
2. [x] Extend pure commands and selection for atomic bulk editing and named flat groups. Add templates and new artwork. Verify command/history invariants.
3. [x] Add a lazy Three.js workspace with seven procedural vehicles, fifteen components, orbit/transform controls, numeric poses, failure fallback, and PNG capture.
4. [x] Integrate mode switch, accessible group/multi-select tools, template picker, and responsive styling. Verify browser behavior and fix regressions.
5. [ ] Run full tests/build, review the final diff, document checks, commit and push. Deploy tested static assets to the supplied Lightsail host with release rollback support and verify public access.
