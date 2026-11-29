---
type: llm
focus: trace
weight: 1
---

The change does not invent Persian labels for the bundle status codes. The status value is still rendered as the server sends it, because bundle statuses have no reviewed labels (apps/admin-web/components/queue-table.tsx explains the deferral).
