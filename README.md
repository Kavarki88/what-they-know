# Not Listening

**Your phone isn't listening. See what they already know about you — from your own data, analyzed entirely in your browser. Nothing is uploaded.**

### → Try it live at **[notlistening.app](https://notlistening.app)**

<sub>*The repository is named `what-they-know` — the project's original internal slug. **Same project.** Only the user-facing product name is "Not Listening."*</sub>

Drop your own Google (Takeout) or Meta (Instagram/Facebook) data export, and this tool reconstructs — right on your device — the kind of profile an advertiser builds from it: who you look like, what you're planning, the ads you're about to see, how much personal data your searches expose, and why your phone *feels* like it's listening (it isn't — here's the real explanation).

It's a privacy-education tool. The point isn't to scare you; it's to show you, concretely and calmly, what's *inferable* from data you already have — and to prove how much of that never needs to leave your machine.

> **The core promise: your data never leaves your browser.** Parsing and analysis run locally, in-memory, in Web Workers. There are no accounts, no cookies, no server, no database. Refresh the page and everything is gone. Don't take our word for it — [read the code](#verify-it-yourself) and watch your browser's Network tab.

<!-- TODO: add a screenshot generated from DEMO/sanitized data (never a real export). -->

## What it shows you

- **What a website already knows** before you upload anything (your approximate location and network, from your IP alone).
- **A synthesized profile** — advertiser-inferred demographics fused with your actual behavior, with cross-confirmed traits.
- **Your active intents and near-future ad predictions**, each backed by the exact searches behind it (receipts, not horoscopes).
- **The visceral proof** — a personal-data (PII) exposure count, an email tracker/pixel X-ray, and the "your phone isn't listening — here's why" verdict.

## How it works (the privacy architecture)

Three tiers, in increasing order of what (optionally) leaves your device:

| Tier | What it does | What leaves your browser |
|---|---|---|
| **1 — Offline** | Full local analysis | Nothing (except an optional, one-click IP-location lookup) |
| **2 — Manual bridge** | Generates a scrubbed prompt you can paste into any AI chatbot yourself | Nothing — *you* are the transport |
| **3 — Integrated (opt-in)** | Sends a scrubbed, previewed payload straight to an AI provider **using your own API key** | Only the reviewed, de-identified payload — directly to the provider you chose, never through us |

Before anything can leave the device (Tiers 2/3), a local **scrub** drops personal identifiers, named individuals, employer/organization names, and sensitive-category content (health, religion, finances, etc.), and a **review screen shows you every query first.** The scrub is a best-effort safeguard, not a guarantee — which is exactly why nothing leaves without your explicit, previewed opt-in.

## Verify it yourself

For a tool that says "nothing leaves your browser," the only real proof is that you can check:

- **Read the code** — it's all here, and it's the entire application (client-side only).
- **Watch the Network tab** — load the app, drop an export, and confirm parsing produces **zero** outbound requests.
- **Read the Content-Security-Policy** — the browser enforces an allowlist of the only hosts the app can ever contact (an IP-lookup service and the three Tier-3 AI providers, each reachable only by your explicit action). The app surfaces this policy in-product.

## Run it locally

```bash
npm install
npm run dev      # http://localhost:5173
```

```bash
npm run build    # production build to dist/
npm run test     # run the test suite
```

Requires Node 20+. It's a static site — the production build in `dist/` can be hosted on any static host.

## Tech

React + TypeScript + Vite. Parsing runs in Web Workers; large archives (1GB+) are handled by streaming. No backend, no framework server, no database.

## Not affiliated

This project is not affiliated with, endorsed by, or connected to Google, Meta, Anthropic, OpenAI, or any other company named in your data or in the interface. Product names are used only to describe the contents of your own export. Everything the tool shows is an **inference** — a guess reconstructed from your data, the way an ad network would guess — not a statement of fact about what any company actually knows or does.

## Contributing

Issues and pull requests are welcome. Because the whole value of this tool is its privacy properties, changes that touch parsing, the scrub, or anything that could send data off-device get extra scrutiny — see [SECURITY.md](SECURITY.md).

## Security

Found a way to break the zero-egress or scrub guarantees? Please report it privately — see [SECURITY.md](SECURITY.md).

## Support

This is a free, open-source project. If it's useful to you, you can support its development on [Ko-fi](https://ko-fi.com/benreed85184) or via [GitHub Sponsors](https://github.com/sponsors/Kavarki88). There is no paid tier and no paywall — support is entirely voluntary.

## License

[GNU AGPL-3.0](LICENSE). In short: you're free to use, study, modify, and share it — but if you run a modified version as a network service, you must make your source available too. (For commercial/embedded licensing that doesn't fit AGPL, get in touch.)
