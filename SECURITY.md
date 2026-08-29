# Security Policy

This is a privacy tool, so its security *is* its product. Two properties matter most:

- **Zero-egress:** the user's data is analyzed entirely in the browser and is never uploaded. The only outbound requests the app can make are the ones in the browser's Content-Security-Policy (`connect-src`): an optional IP-geolocation lookup, and — only when a user runs Tier 3 with their own API key — a direct call to the AI provider they chose.
- **The scrub:** before any data can leave the device (Tier 2/3), a local filter drops PII, named individuals, org/employer names, and sensitive-category content, and the user reviews every query first.

If you find a way to break either of these — an unexpected outbound request, a way for personal or sensitive data to reach a payload, a stored-data or persistence leak, or any other vulnerability — please report it.

## Reporting

Please **do not** open a public issue for a security vulnerability. Instead, use **GitHub's private "Report a vulnerability"** flow (Security tab → Report a vulnerability), or email **[FILL IN — your contact email]**.

Please include: what you found, how to reproduce it, and (if relevant) what data could be exposed. We'll acknowledge as quickly as we can.

This is a small/volunteer project with no bug-bounty program, but responsible disclosure is genuinely appreciated — and, for a tool whose entire promise is "nothing leaves your browser," taken seriously.
