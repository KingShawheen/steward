# Steward

Steward is a Grok Bot connector that runs a maintainer pass on a synthetic public fixture. The server reads the committed sample issues and pull requests, classifies them with model id `grok-4.7` when `XAI_API_KEY` is set, and returns an inline card. Writes are off. Nothing in this repository is private.

It is for reviewers of [Grok for Builders](https://grok.com/builders) and for anyone who forks the project and runs the fixture locally. It is not a private-company tool. Private repositories, customer records, staff data, and committed secrets are out of scope.

The intended public repository is [github.com/KingShawheen/steward](https://github.com/KingShawheen/steward). Run the commands below from a checkout of this project.

## Two-minute Grok Bot path

1. Start the server from this folder: `npm install`, then `npm start`. It listens at `http://127.0.0.1:8787/mcp`.
2. In Grok Bot, open **Connect apps**, then **Add a custom connector**.
3. Choose **Remote HTTPS**. The temporary public connector URL is `https://adjustments-proceed-far-vice.trycloudflare.com/mcp`. That address is a Cloudflare quick tunnel on the cloud session, not the Mac. It stops when that session ends. `http://127.0.0.1:8787/mcp` is the local server on a machine where you run Steward yourself.
4. Send: `Run the weekly maintainer pass on the bundled fixture.`
5. Confirm the card `ui://steward/maintainer-pass` lists the fixture groups. With `XAI_API_KEY` set on the server, the card names model id `grok-4.7`. With no key, the pass still returns and says `classification unavailable`.
6. A draft request inside the card is text only. It does not post, label, or close.

The plugin skill `weekly-maintainer-pass` is the workflow. Grok Bot does not load MCP prompts, so the steps live in that skill.

## Local setup

Requires Node.js 18 or newer.

```bash
npm install
npm start
```

`npm start` runs `node src/server.mjs`. The default mode reads only `fixtures/issues.json` and `fixtures/pulls.json`. It does not call GitHub.

Environment variable names, with empty examples:

```bash
XAI_API_KEY=
GITHUB_TOKEN=
STEWARD_PORT=8787
STEWARD_HOST=127.0.0.1
```

Put values in the process environment or a local `.env` that stays untracked. Do not commit them. `XAI_API_KEY` is the Grok API bearer key for model id `grok-4.7`. If it is missing, `classify_pass` still returns the six fixture items and the text `classification unavailable`. `GITHUB_TOKEN` is unused in this build. Writes do not call GitHub.

`propose_write` requests an in-chat elicitation and then no-ops, including when the viewer has not supplied a token.

Stdio is not a review path. The inline card needs this remote HTTP server.

## What the fixture contains

Four synthetic issues, titled Sample Issue A through Sample Issue D, and two synthetic pull requests, titled Sample Pull Request A and Sample Pull Request B. Authors are placeholders such as `sample-user-a`. They are not real people.

## Built with Grok Build

This repository is an Agent Plugin and a small MCP server, written so it can load in Grok Build and connect to Grok Bot.

| Piece | File |
| --- | --- |
| Plugin manifest | `plugin.json` |
| MCP connection | `mcp.json` |
| Maintainer skill | `skills/weekly-maintainer-pass/SKILL.md` |
| Streamable HTTP server | `src/server.mjs` |
| Synthetic issues | `fixtures/issues.json` |
| Synthetic pull requests | `fixtures/pulls.json` |

`src/server.mjs` exposes `list_fixture`, `read_item`, and `classify_pass`, plus `propose_write` as the approval gate. `classify_pass` calls the public Grok API at `https://api.x.ai/v1/responses` with model id `grok-4.7` and reasoning effort `high`. The card resource is `ui://steward/maintainer-pass`.

## Architecture

Grok Bot connects to `POST /mcp` with Streamable HTTP. A session starts with `initialize`, then the Bot calls the read tools. `list_fixture` and `read_item` stay on disk. `classify_pass` either labels the fixture with `grok-4.7` or returns the unread pass when classification is unavailable. The same pass is stored for the `ui://` resource. `propose_write` sends `elicitation/create` and does not perform a GitHub write.

The public demo should keep classifying the committed fixture only and should keep the API key in the host environment. The current public connector is a Cloudflare quick tunnel on the cloud session, not the Mac: `https://adjustments-proceed-far-vice.trycloudflare.com/mcp`. It stops when that session ends.

## Troubleshooting

- **Port already in use.** Stop the other process or set `STEWARD_PORT` to a free port and point `mcp.json` at that port.
- **`tools/list` returns no session.** Send `initialize` first, then send `tools/list` with the `mcp-session-id` response header. Include `Accept: application/json, text/event-stream`.
- **The card is blank in a stdio session.** MCP App cards require the HTTP server.
- **Classification says unavailable.** The items are still the result. Set `XAI_API_KEY` in the server environment and restart. The server logs a status line, not the key.
- **A draft appeared in chat.** That text was not posted. This server has no GitHub write call.

## License

MIT. See `LICENSE`.
