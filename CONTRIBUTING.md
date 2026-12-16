# Contributing to WANNA

**Research Project Completed — Limited Maintenance**

WANNA preserves a student research project. Independent forks are welcome under the [code licence](LICENSE). The team has no active feature schedule. Reviews, fixes and replies may be limited.

## Useful changes

A small correction to a lesson, a reproducible bug, an accessibility improvement or a test with synthetic data is easier to review than a redesign. Explain what changes, why it matters to a learner, and which settings you tested. Give a source for a proposed terminology change and allow for variation across teaching traditions.

1. Start from the source snapshot and follow the [local setup](docs/installation.md).
2. Use a short-lived branch. Run `npm test` and `npm run build`. For UI changes, also run `npm run test:browser` in the default build. Run the matching Python or emulator tests for those changes.
3. Include reproduction steps and the results. For visual changes use a clean guest profile. Keep each change focused and include attribution and applicable licences for any third-party work.

Please contribute only material you have permission to share. Code contributions must be available under AGPL-3.0-only. Keep student data, real accounts, camera images, motion traces, certificates, restricted media and credentials out of issues, pull requests and Git history. Read [SECURITY.md](SECURITY.md) before reporting a privacy or security problem.

If no one is available to review, document the change in your fork. Preserve the original three authors, funding acknowledgement and change history. Clearly distinguish new evaluations from the original pilot.
