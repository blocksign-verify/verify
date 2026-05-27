# Changelog

All notable changes to this project are documented here. Format based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versioning per
[SemVer](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] — 2026-05-26

### Added

- Initial public release of the reference verifier for the BlockSign v0
  protocol.
- `verifyPdf`, `verifyByTransaction`, and `BlockSignVerifier` public API.
- `blocksign-verify` CLI with `--tx`, `--rpc`, `--cluster`, and `--json`
  flags.
- Full protocol specification in `docs/PROTOCOL.md`.
- Typed `VerificationError` hierarchy covering eight failure modes.
- Test coverage for stamp round-trip, hash bundle, and protocol envelope
  parsing.

[Unreleased]: https://github.com/blocksign-verify/verify/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/blocksign-verify/verify/releases/tag/v0.1.0
