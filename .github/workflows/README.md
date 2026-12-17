# Workflows

Each workflow file is one of two kinds, never both:

- **Entry point:** started by events (`pull_request`, `push`, `schedule`, `release`, …). Its jobs do the work themselves or call building blocks.
- **Building block:** `workflow_call` only, with no trigger of its own. A called workflow sees its caller's event and actor, so a file that is also triggered directly behaves differently in its two roles, for example in checks on `github.event_name` or `github.actor` such as the Renovate approval gate.

Before adding a trigger to a building block, call it from the entry point that already handles that event.

## Names

The run page and the check names show the `name:` of the workflow and of each job:

- Sentence case: capitalise only the first word and names that are capitalised anyway, such as CodeQL, E2E, PR, Renovate or Nest.
- Write services and packages exactly as their folder or package name, such as `nest-forms-backend`, `next` or `@konto-shared/forms`.
- Give every job a `name:`, so no job ID shows instead.
- A building block called more than once in a run takes the part that differs from its inputs, such as `Build ${{ inputs.service }}`, so each job is unique in the run's job list.
