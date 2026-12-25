# Design documents

Every diagram is written in Mermaid inside Markdown, so it shows on GitHub right away and changes together with the code. These are the source of chapter 3 of the thesis.

| Document | Contents |
| --- | --- |
| [Process and use cases](./process-and-use-cases.md) | Business process, use cases, and what each role does |
| [Architecture](./architecture.md) | Deployment, components, and the path data takes |
| [Class diagrams](./classes.md) | The main domain, adapters, the pipeline, and detectors |
| [Sequence diagrams](./sequences.md) | First install, inviting a friend, receiving traces, grouping errors, detecting and explaining issues, alerts |
| [ER diagram](./er-diagram.md) | The tables in PostgreSQL and ClickHouse |

The documents are in English like the rest of the system. For Thai labels in the thesis, commit `21cf69b` has these same files in Thai.

## Importing into StarUML

The course requires Astah or StarUML. StarUML 7 can create diagrams from Mermaid.

1. Open **Tools > Generate Diagram by Mermaid**
2. Paste the code of a `mermaid` block and press **Generate**
3. Move things around as needed, because StarUML does its own layout

The diagrams here only use syntax that StarUML supports: no subgraphs, namespaces, composite states or styles. We haven't tried them in StarUML yet. Mermaid has no use case diagram, so that one is a flowchart. If a UML use case diagram has to be handed in, draw it in StarUML from the table in the document.

## Keeping documents and code in step

`bun run docs:check` compares the ER diagram with the real schemas in `packages/postgres` and `packages/clickhouse`. If a table or column differs, the command and CI fail.
