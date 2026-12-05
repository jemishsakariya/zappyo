# Reference — the owner's original inputs

These files are the owner's original material, kept **unchanged** so we can always check what was actually
asked for. Do not edit them. If the owner supplies a new version, add it beside the old one with a date in
its name and record the change in a decision.

| File | What it is |
|---|---|
| [original-spec.md](./original-spec.md) | The full implementation prompt: 27 sections of requirements for the platform. |
| [Zappyo_Tech_Stack.xlsx](./Zappyo_Tech_Stack.xlsx) | The owner's tech stack sheet (two tabs: "Tech Stack" and "Decisions"). |
| [../frontend/prototype/](../frontend/prototype/README.md) | The owner's clickable UI prototype and screenshots of it. |
| [brand/](./brand/README.md) | The owner's Zappyo logo files, supplied 2026-12-05 (the second version is the one in use). |

## How these relate to the rest of kyp

- The spec is summarised in [../project-understanding.md](../project-understanding.md).
- The sheet is written out in [../tech-stack.md](../tech-stack.md).
- The prototype is described in [../frontend/prototype-reference.md](../frontend/prototype-reference.md) and
  turned into rules in [../frontend/ui-ux-design-system.md](../frontend/ui-ux-design-system.md).

**Where they disagree, the tech stack sheet beats the spec**
([decision 0001](../decisions/0001-tech-stack-sheet-is-source-of-truth.md)). Note that the spec recommends
NestJS and Jest; the sheet replaces those with Fastify and Vitest. Also note that the spec uses the
placeholder name `gaming-platform` and `example.com` domains; the project is **Zappyo**.
