# Security

The evaluation build binds to loopback by default. It uses Argon2id password hashes, randomly generated opaque session and account tokens stored as SHA-256 digests, expiring verification and reset links, session revocation after password change, HttpOnly cookies, credential throttling, same-origin JSON mutations, per-request authorization and parameterized queries.

Membership and tenant constraints guard business reads and writes. Warehouse Staff access depends on their assigned locations. Cost projections require explicit permission. Imports recheck permissions at execution. Audit and inventory history have database mutation guards. Query parameters and filenames are restricted in export routes.

The local application displays account links in the current browser because mail and managed identity are pending. Host this evaluation on loopback with fictional data. A production session requires verified email delivery, a maintained identity provider, MFA, secure proxy and secret management, data retention and access controls, hardened CSP, abusive request controls, backup drills and independent security review. Local throttle keys have limited scope, with process deployment assumptions documented in [DEPLOYMENT.md](DEPLOYMENT.md).
