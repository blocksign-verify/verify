# BlockSign Document Stamp Protocol — v0

**Status:** active
**Editors:** Blocksign
**Last updated:** 2026-05-26

This document is the normative specification of the BlockSign v0 document
stamp protocol. The reference verifier at [`blocksign-verify`](../README.md)
implements this specification; producers MUST conform to it.

---

## 1. Overview

A BlockSign document is a PDF that has been bound to an on-chain Solana memo.
The binding consists of two coupled artifacts:

1. A **Solana memo transaction** whose only instruction is an SPL-memo
   payload carrying a serialized `DocumentStamp`.
2. A **PDF** whose catalog dictionary contains a `/BlockSign_Metadata`
   entry recording the memo's transaction signature (and supporting fields).

A verifier reads the PDF, recovers the transaction signature, fetches the
memo from chain, deserializes the stamp, and confirms that a freshly-computed
SHA-256 hash of the PDF's page content streams matches the hash recorded in
the stamp.

---

## 2. Terminology

The key words **MUST**, **MUST NOT**, **REQUIRED**, **SHALL**, **SHALL NOT**,
**SHOULD**, **SHOULD NOT**, **RECOMMENDED**, **MAY**, and **OPTIONAL** in
this document are to be interpreted as described in [RFC 2119].

[RFC 2119]: https://www.rfc-editor.org/rfc/rfc2119

---

## 3. Wire format

### 3.1 Memo body

The memo body is a UTF-8 string with the form:

```text
memo := version-prefix ":" payload
version-prefix := "v0"
payload := base64( xor( msgpack( shortKey( stamp ) ), KEY ) )
```

The memo MUST fit within the SPL memo program's 1000-byte payload cap.
Producers SHOULD warn when serialized payloads exceed 900 bytes.

### 3.2 Stamp object

A `DocumentStamp` is a JSON-shaped object with the following structure:

```ts
interface DocumentStamp {
  version: 0;                            // MUST be 0 under v0
  contentHash: {
    contentHash: string;                 // base64 sha256 of page content streams
    fileHash: string;                    // base64 sha256 of full PDF buffer
    metadataHash: string;                // base64 sha256 of JSON.stringify(pdfInfo)
  };
  status: {
    state:
      | 'draft'
      | 'awaiting_signatures'
      | 'partially_signed'
      | 'completed'
      | 'rejected'
      | 'expired';
    revoked: boolean;
    expired: boolean;
    expiresAt?: number;                  // unix ms
    lastSignedAt?: number;               // unix ms
  };
  metadata: {
    transaction: string;                 // base58 Solana tx signature
    documentId: string;                  // UUID
    version: number;                     // monotonic per documentId
    password?: string;                   // optional creator-set
    createdAt: number;                   // unix ms
    creator: string;                     // creator's auth user id
  };
}
```

Fields that are not enumerated above (`signers`, `signatures`, `hashHistory`,
`rules`) are reserved for future protocol versions and MUST NOT appear in v0
stamps.

### 3.3 Short-key substitution

To fit within the memo cap, long property names are rewritten to two-letter
shortcuts and enum strings are substituted for integer codes prior to
MessagePack encoding.

**Key map:**

| Long name | Short |
|-----------|:-----:|
| `version` | `v` |
| `contentHash` | `ch` |
| `status` | `st` |
| `metadata` | `md` |
| `fileHash` | `fh` |
| `metadataHash` | `mh` |
| `id` | `i` |
| `userId` | `ui` |
| `name` | `n` |
| `email` | `e` |
| `role` | `r` |
| `mode` | `m` |
| `isOwner` | `io` |
| `color` | `c` |
| `state` | `s` |
| `lastSignedAt` | `lsa` |
| `revoked` | `rv` |
| `expired` | `ex` |
| `expiresAt` | `eat` |
| `transaction` | `tx` |
| `createdAt` | `ca` |
| `creator` | `cr` |
| `documentId` | `di` |
| `password` | `pw` |

**Enum codes:**

| Field | String value | Code |
|-------|--------------|:----:|
| `state` | `draft` | 0 |
| `state` | `awaiting_signatures` | 1 |
| `state` | `partially_signed` | 2 |
| `state` | `completed` | 3 |
| `state` | `rejected` | 4 |
| `state` | `expired` | 5 |
| `mode` | `transparent` | 0 |
| `mode` | `anonymous` | 1 |
| `role` | `reviewer` | 0 |
| `role` | `witness` | 1 |
| `role` | `notary` | 2 |
| `role` | `participant` | 3 |

**Boolean compression:** the fields `isOwner`, `revoked`, `expired`,
`requireOrder`, `requireAll` are emitted as `0` / `1` integers (not booleans).

### 3.4 XOR obfuscation key

The v0 protocol uses a repeating-key XOR over the MessagePack output. The
key is published as a public constant:

```text
BLOCKSIGN_V0_PROTOCOL_KEY =
  "blocksign-v0-public-protocol-obfuscation-key-do-not-treat-as-secret"
```

The key is encoded as UTF-8 bytes and repeated to cover the input length.
Each output byte is `data[i] XOR key[i mod key.length]`.

This step exists to keep BlockSign memos from being trivially grep-able by
casual on-chain scrapers. It is **not** a confidentiality primitive — the
key is published openly as part of this specification.

### 3.5 PDF metadata block

A stamped PDF MUST carry a `/BlockSign_Metadata` entry in its catalog
dictionary. The value is a PDF dictionary with the following string entries:

| Key | Value |
|-----|-------|
| `transaction` | Solana tx signature, base58 |
| `documentId` | UUID matching `stamp.metadata.documentId` |
| `version` | decimal integer matching `stamp.metadata.version` |
| `password` | optional creator-set password |
| `createdAt` | decimal integer unix ms matching `stamp.metadata.createdAt` |
| `creator` | auth user id matching `stamp.metadata.creator` |

A verifier MAY use the embedded `transaction` to recover the memo. A
verifier SHOULD allow callers to override it with an out-of-band signature.

---

## 4. Hashing

### 4.1 Content hash

The `contentHash` field is the SHA-256 digest, base64-encoded, of the
**concatenated decompressed page content streams** in document order. Pages
with multiple content stream entries (`/Contents` as an array) MUST emit
each stream's bytes in array order before proceeding to the next page.

Producers MUST NOT include any PDF metadata, annotations, or catalog
entries in the content hash input — only the bytes returned by pdf-lib's
`PDFStream#getContents()` per page.

### 4.2 File hash

The `fileHash` field is the SHA-256 digest, base64-encoded, of the entire
PDF byte sequence as it was saved at sign time.

### 4.3 Metadata hash

The `metadataHash` field is the SHA-256 digest, base64-encoded, of
`JSON.stringify(info)` where `info` is the PDF's `/Info` dictionary
serialized as a plain string-keyed map.

### 4.4 Encoding

All hashes are encoded using **standard base64** (RFC 4648, with `+` and
`/`, no URL-safe substitution). Trailing `=` padding is preserved.

---

## 5. On-chain submission

### 5.1 Memo transaction

A v0 producer SHALL build a Solana transaction containing exactly one
SPL-memo instruction whose data is the UTF-8 encoding of the memo body
defined in §3.1. The transaction MAY include `ComputeBudgetProgram`
instructions for compute unit limit and priority fee.

The recommended compute unit limit for v0 is **500,000**.

### 5.2 Confirmation

A verifier SHOULD fetch the transaction at `confirmed` commitment or higher.
The transaction's parsed instructions MUST contain at least one entry whose
`program === 'spl-memo'`.

---

## 6. Verification algorithm

A conforming verifier MUST perform the following steps in order:

1. **Parse the PDF.** Load the PDF bytes; if parsing fails, return
   `invalid_pdf`.
2. **Recover the transaction signature.** If the caller did not supply one,
   read `/BlockSign_Metadata.transaction` from the PDF catalog. If the
   dictionary is absent, return `missing_metadata`.
3. **Fetch the memo.** Call `getParsedTransaction(signature, { commitment:
   'confirmed', maxSupportedTransactionVersion: 0 })` against the
   configured Solana RPC. If the transaction is not found or contains no
   memo instruction, return `memo_not_found`. If the RPC call fails or
   times out, return `rpc_unavailable`.
4. **Parse the memo body.** Split on the first `:`; if the prefix is not
   `v0` or the payload is empty, return `unsupported_protocol_version` or
   `memo_malformed` as appropriate.
5. **Decode the stamp.** Base64-decode the payload, XOR with
   `BLOCKSIGN_V0_PROTOCOL_KEY`, MessagePack-unpack, reverse the short-key
   substitution, and validate against the v0 schema. If schema validation
   fails, return `stamp_schema_invalid`.
6. **Compute the live content hash.** Apply §4.1 to the PDF bytes.
7. **Compare.** Use a constant-time byte comparison between the live
   `contentHash` and `stamp.contentHash.contentHash`. Equal → `verified`,
   unequal → `tampered`.

A verifier MUST NOT contact any service other than the configured Solana
RPC. In particular, it MUST NOT contact the BlockSign platform.

---

## 7. Security considerations

### 7.1 Tamper-evidence vs. tamper-resistance

This protocol provides **tamper-evidence**: a successful `verified` result
implies that the document has not been altered since the on-chain stamp was
issued. It does not prevent alterations — it makes them detectable.

### 7.2 Confidentiality

The v0 protocol does **not** provide confidentiality. The XOR step is
obfuscation against casual scrapers and uses a publicly documented key.
Any party with the published key and the on-chain memo can recover the full
stamp contents, including:

- the document UUID,
- the creator's auth user identifier,
- the document workflow state,
- timestamps.

The protocol MUST NOT be used to publish sensitive document content.
Documents themselves are NOT placed on chain — only their hashes are.

### 7.3 Identity binding

The v0 protocol commits to a `creator` auth user identifier and to a set of
signer entries that may be added in future versions. It does NOT provide
cryptographic proof that those identities authorized the signing — that
binding is established at sign time by the producer (via Supabase auth,
email confirmation, etc.) and is out of scope for the verifier.

### 7.4 Hash boundary

The `contentHash` field covers page content streams only — not annotations,
not form fields, not catalog entries other than the page tree. Producers
that need to commit to annotation layers MUST do so in a future protocol
version.

### 7.5 Replay

The protocol provides no replay protection beyond Solana's normal
transaction-id uniqueness. A producer SHOULD ensure that re-signing the
same logical document produces a new memo transaction with a new signature.

### 7.6 Constant-time comparison

A verifier SHOULD use a constant-time byte comparison when checking the
content hash, to prevent side-channel attacks against verifiers that
operate as a service.

---

## 8. Versioning

Future protocol versions MUST use a different memo prefix (`v1`, `v2`, …).
A verifier that does not understand the declared prefix MUST return
`unsupported_protocol_version`.

A producer MUST NOT mix wire-format conventions across versions — for
example, a `v1` producer that wishes to drop the XOR step MUST define the
absence as part of the `v1` specification, not as an option within `v0`.

---

## 9. References

- [SPL Memo Program](https://spl.solana.com/memo)
- [MessagePack specification](https://github.com/msgpack/msgpack/blob/master/spec.md)
- [RFC 4648 — base64](https://www.rfc-editor.org/rfc/rfc4648)
- [pdf-lib](https://github.com/Hopding/pdf-lib)
- [@solana/web3.js](https://github.com/solana-labs/solana-web3.js)
