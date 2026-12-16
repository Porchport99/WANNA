# Security and privacy

This is a limited-maintenance research snapshot. It is intended for local study. There is no supported production deployment or guaranteed response time.

## Reporting

Do not post personal data, tokens, recordings or detailed security findings in a public issue. If GitHub offers **Security → Report a vulnerability** on this repository, use that private route. Otherwise contact a maintainer through a verified private channel already available to you. If there is no private channel, withhold the details. A public request to enable private reporting should contain no sensitive information.

Give the version or commit, affected component, expected behaviour and impact using a disposable local fixture. Do not test the original hosted service, real accounts or records belonging to others.

## Local boundaries

- Use a clean browser profile and a loopback origin. Never expose the Vite, Flask or emulator ports to a network. Treat the emulator as a disposable sandbox. Do not enter real student information.
- Only opt into camera practice after reading [the data flow](docs/privacy.md). Stop the exercise, clear results and close the tab on a shared device.
- Do not put secrets in `VITE_*` variables. The build exposes those values to anyone who can access the client. Keep all cloud configuration and private files outside the source tree.
- Treat model files and data from unknown sources as untrusted. This edition does not deserialize saved neural networks. The optional vision setup checks the pinned task digests.
- Before sharing a fork, inspect the full tree, ignored media, metadata and reachable history. Revoke or rotate exposed credentials at the provider before removing them. Removing a file from the latest commit cannot revoke a key.
- The included rules are for the local demonstration only. Do not deploy them to an existing project. Review roles, data retention, authentication, uploads and consent separately before any deployment.

Tests exercise synthetic records locally. They cannot establish the configuration, security or data handling of a separate hosted version.
