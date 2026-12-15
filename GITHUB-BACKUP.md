<!-- SPDX-FileCopyrightText: 2026 Sébastien Celles -->
<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
# GitHub backup transport

`createGitHubBackup({owner, repo, branch, path, token})` selects a single file
on a single existing branch. Only `.kdbx` and `.ardoisix.json` names and regular
files are accepted. Input and output are opaque `Uint8Array`s, up to 16 MiB.
The host validates the backup format, selects a destination explicitly, handles
permissions and stores its own draft and revision. This module has no storage.

`read()` returns `{kind:'found', bytes, revision}` or `{kind:'missing'}`.
`write(bytes, revision)` returns `{kind:'saved'|'unchanged', revision}`. Pass
`null` only for creation: an existing file is a conflict. For updates, pass the
40-digit blob SHA returned by a successful read or write. The operation reads
the branch head and file tree, checks the expected blob and calls the official
GraphQL `createCommitOnBranch` with that exact `expectedHeadOid`. A branch change
between inspection and commit is rejected, including a forced rewind. No retry
is performed. Every successful write creates a repository commit.

Errors have a `code`: `invalid-input`, `invalid-response`, `unsupported-entry`,
`access-denied`, `remote-error`, `network`, `conflict`, `busy`, `disposed`, or
`outcome-unknown`. A lost or ambiguous mutation response is `outcome-unknown`:
it may already be durable. Do not retry automatically; keep the draft, reread
the remote file and require an explicit resolution. GraphQL `STALE_DATA` is
reported as conflict when no mutation result is present. A protected branch or
other GraphQL rejection can be reported as outcome-unknown conservatively.

`dispose()` forgets the token and forbids new operations. If a mutation is in
flight its server-side effect cannot be revoked. The caller must invalidate its
view/session before switching vault and ignore results from stale generations.
The token remains in JavaScript memory only; never persist or log it. Injected
`fetch` is intended for tests and must be trusted with that token. Redirects and
cookies are disabled. The host must authorize `https://api.github.com` in its
CSP and obtain an appropriately scoped repository Contents token. It must warn
the user before uploading clear backup bytes to a public or untrusted repository.

The tests use a simulated HTTP service only. They do not prove GitHub network,
GraphQL request-size limits, CORS, branch protection, or a full PWA integration.
See https://docs.github.com/en/graphql/reference/commits#createcommitonbranch
and https://docs.github.com/en/graphql/reference/git#filechanges .
