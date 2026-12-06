# Content policy

## Allowed content

A content pack may be included only when it is:

- original work created for this project;
- public domain in the relevant jurisdiction;
- licensed for redistribution under compatible terms;
- provided by the rights holder with written permission; or
- a short quotation whose use is lawful and properly attributed.

## Disallowed content

Do not commit official IELTS, British Council, IDP, Cambridge, textbook,
workbook, paid course, or test-centre material unless the repository has
explicit written redistribution permission. Personal-use access is not enough.

Do not commit:

- copied answer keys;
- official listening audio;
- scanned or extracted official PDFs;
- logos or cover art;
- private user recordings;
- content whose source or license is unknown.

## Required manifest fields

Every future content pack should record:

```yaml
id: unique-pack-id
title: Human-readable title
author: Original author or curator
license: SPDX identifier or rights-holder permission reference
source_url: Original source, if public
retrieved_at: ISO date
redistribution: allowed
commercial_use: true
modifications: allowed
attribution_text: Required attribution
expires_at: Optional rights-review date
checksum: SHA-256 of the packaged content
```

Official IELTS questions, audio, and PDFs are excluded unless a rights holder
grants explicit redistribution terms that cover this repository.
