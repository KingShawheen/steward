---
name: weekly-maintainer-pass
description: Run a weekly maintainer pass on Steward's synthetic public fixture. Use when asked to list sample issues and pull requests, read one fixture item, classify the pass, or draft a reply that must not be posted.
---

# Weekly maintainer pass

## When to use

Use this skill for a maintainer pass on Steward's committed fixture. The default input is the fixture id `sample-orbit-kit`, not a GitHub login. Do not use it on private repositories, customer data, or business operations.

## Fixture input

- Issues: `fixtures/issues.json` (Sample Issue A through Sample Issue D).
- Pull requests: `fixtures/pulls.json` (Sample Pull Request A and Sample Pull Request B).
- Authors are placeholder ids such as `sample-user-a`. They are not real people.

## Tool order

1. `list_fixture` to load the synthetic issues and pull requests.
2. `read_item` when one id needs the full body. Ids look like `issue-a` or `pull-a`.
3. `classify_pass` to group the pass. The server calls model id `grok-4.7` only when `XAI_API_KEY` is set in the server environment. If that variable is missing, the tool still returns the items and the text `classification unavailable`.
4. The inline card is the resource `ui://steward/maintainer-pass`. Read it with the pass. It is a view of the same result.

`list_fixture`, `read_item`, and `classify_pass` are read-only. They do not post, label, or close anything.

## How to check the result

- The pass lists all six fixture items.
- With no API key, the text includes `classification unavailable` and the items are still present.
- With a key, the result names model id `grok-4.7` and groups the same fixture ids.
- The card shows that summary. A follow-up line may ask for a draft. That line is not a post.

## Approval rule

Posting, labeling, and closing always require an in-chat approval, and this build does not perform those writes. Draft text is not a write. `GITHUB_TOKEN` and `XAI_API_KEY` are environment variable names only. Never put values in the repo, the skill, or the chat transcript.

`propose_write` asks for an elicitation approval and then does nothing. It does not call GitHub. If the viewer has not supplied a token, the result stays a no-op.
