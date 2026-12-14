# Decisions

| Decision | Rationale | Status |
| --- | --- | --- |
| Next.js, React, strict TypeScript and Zod | App Router and validation shared with service boundaries. | Implemented locally |
| SQL with SQLite adapter | Development requires disk persistence while PostgreSQL and Docker are unavailable. The intended production datastore remains PostgreSQL. | Local evaluation only |
| Central ledger with warehouse carrying amount | Preserves concurrent stock invariants and records movement COGS using rounded weighted-average cost in paise. | Implemented for direct receipts and dispatches |
| One active balance alert per product and warehouse | Avoids duplicate unresolved alerts across repeated postings. | Implemented |
| CSV database jobs | Retain preview, queued work and processing outcomes. Atomic job completion with row savepoints. | Implemented locally |
| Local account links and Argon2id | Allows a repeatable local account flow while managed identity and mail are outstanding. | Local evaluation only |
| Exact approved brand identity | Preserve logo glyphs, supplied fonts and licenses. | Implemented |
