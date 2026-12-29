# Changelog

## 0.1.1

Board cards show their labels.

## 0.1.0

First public release: file-based tickets, command line, web board, backlog and sprints, links,
MCP server, markdown import, configurable workflow and branding. Name a folder on the command line to work on just that project.

Agent-first: `next_tickets`, `list_documents`, `read_document` and `init_project` MCP tools;
`get_ticket` returns blockers, children and allowed moves; unknown inputs are refused; `next` and
`--json` on the command line.

Live updates: the board animates changes made anywhere, and agents are told what others changed
(`wait_for_changes`, `ticketbooth watch`, Claude Code channels).
