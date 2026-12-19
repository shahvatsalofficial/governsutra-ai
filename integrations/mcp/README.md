# MCP Adapter

GovernSutra AI 0.3.0 ships a read-only MCP stdio server: `governsutra mcp`.

Tools: `list`, `assess`, `check`, `affected`. Write and approve tools are rejected. `list` returns id, name, owner and lifecycle only.

The server speaks newline-delimited JSON and MCP `Content-Length` frames. It does not expose register, update, delete or approve.

This is a local aid. It is not a hosted multi-tenant service.
