# AI crawler rules

Default: allow search and citation bots. Training bots are an owner choice.

| Bot | Rule | Why |
|---|---|---|
| GPTBot | Allow | citation and search |
| OAI-SearchBot | Allow | search |
| ClaudeBot | Allow | citation |
| Claude-SearchBot | Allow | search |
| PerplexityBot | Allow | citation |
| Google-Extended | Disallow | training, owner choice |

`documents/build.mjs` writes these rules into Pages `robots.txt`.
