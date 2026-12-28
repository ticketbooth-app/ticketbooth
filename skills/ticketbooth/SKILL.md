---
name: ticketbooth
description: File-based, Jira-style ticket tracking kept in a project's .ticketbooth/ folder. Use when the user asks what is left to do, what to work on next, to create, update, move, close or search tickets, tasks or bugs, to plan a feature as tickets, or mentions ticketbooth. Also use when a repo has a .ticketbooth/ folder and you are starting or finishing a task in it.
---

# ticketbooth

Tickets are YAML files at `<project>/.ticketbooth/tickets/<feature>/<KEY>-<n>.yaml`. They are the source of truth; `~/.ticketbooth/ticketbooth.db` is a rebuildable copy for queries. Settings and branding are in `~/.ticketbooth/config.yaml`. Watched projects are listed in `~/.ticketbooth/projects.yaml`. Each project's `.ticketbooth/config.json` defines its ticket types, statuses, priorities and workflow.

## How to reach it

Prefer the `ticketbooth` MCP tools (`next_tickets`, `get_ticket`, `update_ticket`, `create_ticket`, `search_tickets`, `list_documents`, `read_document`, `init_project`). Without them, use the CLI with `--json`: `ticketbooth next --json`, `ticketbooth show <ID> --json`, `ticketbooth --help`.

Change tickets through those, not by editing YAML, so ids, the workflow and epic status stay correct.

## Working a ticket

1. Find it: `next_tickets`, or `search_tickets` for something specific.
2. Read it with `get_ticket` before starting: it lists blockers, sub-tasks and the allowed status moves. Read the spec it refers to with `read_document`.
3. Move it to `In Progress`.
4. When the work is verified, move it to `Done` (or `In Review` if a person must check it) and add a comment saying what changed and how it was checked. Unverified work is not Done.
5. If stuck, move it to `Blocked` with a comment saying what is needed.

## Changes made while you work

People change tickets on the board while you work. Tool replies end with "Changed by others since your last call": re-read those tickets and follow what was asked. To wait for an answer, call `wait_for_changes`. Without MCP, run `ticketbooth watch --ignore ai` in the background.

## Creating tickets

Search first to avoid duplicates. Give a short title, a description with the acceptance criteria, a `feature`, and a few tags from those already in use. Group a new feature under one Epic and pass its id as `epic`.

## New project

`init_project` (with `import: true`), or `ticketbooth init` in the project folder, then `ticketbooth import` if it has markdown checklists. Import is safe to repeat. `ticketbooth serve` opens the board on http://127.0.0.1:4321. Name a folder (`ticketbooth <dir>`, or `-C <dir>` on any command) to work on just that project.

## No todo.md

In a project with `.ticketbooth/`, tasks live in tickets. Do not create or recreate `todo.md`, even if older docs or another skill mention it: create tickets instead.

## Fields and sprints

Tickets carry Jira's fields: type (Epic, Story, Task, Bug, Spike, Sub-task), priority, severity, assignee, reporter, sprint, storyPoints, components, fixVersions, startDate, dueDate, estimate, environment, resolution, links. Descriptions and comments are Markdown.

Links: use `link_tickets` / `unlink_tickets` (CLI: `ticketbooth link DAYL-2 "depends on" DAYL-1`). Relationships: blocks, is blocked by, depends on, is depended on by, duplicates, is duplicated by, clones, is cloned by, causes, is caused by, relates to. Record one side only; the other is derived. Before starting a ticket, check it is not waiting on an unfinished one.

Sprints: `list_sprints`, `create_sprint`, `start_sprint`, `complete_sprint`. Put a ticket in a sprint with `update_ticket` and `sprint`. Start or complete a sprint only when the user asks.

## Hierarchy and workflow

Like Jira: Epic → Story/Task/Bug/Spike → Sub-task. Standard tickets take `epic`; a Sub-task requires `parent`.

Workflows live in `config.json`: named transitions with rules (`requires`, `blockIfOpenChildren`, `resolution`, `assign`), mapped to ticket types by `workflowScheme`. Read `get_config` before moving tickets, and change the workflow only when the user asks.
