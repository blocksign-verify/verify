# Contributing to `blocksign-verify`

Thanks for your interest. This package is the reference implementation of a
public protocol, so the bar for changes that affect the wire format is high.
Smaller fixes are very welcome.

---

## Ground rules

1. **The protocol spec is the source of truth.** Any change that affects the
   wire format requires a corresponding edit to [`docs/PROTOCOL.md`](./docs/PROTOCOL.md)
   in the same pull request — and ideally landed as its own commit so the
   spec change is reviewable in isolation.
2. **No silent compatibility breaks.** Adding support for a new protocol
   version is a minor-version bump. Dropping support for an existing
   protocol version is a major-version bump.
3. **Keep the verifier offline-friendly.** The library MUST NOT contact any
   service other than the configured Solana RPC. No telemetry, no analytics,
   no auto-update checks.
4. **Typed errors only.** Every public-API failure surface returns a
   `VerificationError` with a documented `code`. No bare `Error`, no string
   matching at the call site.

---

## Development setup

```bash
git clone https://github.com/blocksign-verify/verify.git
cd blocksign-verify
pnpm install
pnpm test
```

---

## Pull request checklist

- [ ] `pnpm check` passes (lint + format)
- [ ] `pnpm typecheck` passes
- [ ] `pnpm test` passes
- [ ] `pnpm build` produces a working `dist/`
- [ ] New behavior has tests
- [ ] Wire-format changes are reflected in `docs/PROTOCOL.md`
- [ ] `README.md` examples still compile

---

## Commit style

We follow [Conventional Commits](https://www.conventionalcommits.org/):

- `feat:` — new functionality
- `fix:` — bug fix
- `docs:` — documentation only
- `refactor:` — code change that neither fixes a bug nor adds a feature
- `test:` — test-only change
- `chore:` — build, tooling, etc.

Keep subject lines under 72 characters and write the **why** in the body.

---

## Reporting issues

- **Verification bugs** — file a public GitHub issue with a minimal
  reproduction (PDF + transaction signature, or library invocation).
- **Security vulnerabilities** — do not file publicly. See
  [`SECURITY.md`](./SECURITY.md) for the disclosure process.
