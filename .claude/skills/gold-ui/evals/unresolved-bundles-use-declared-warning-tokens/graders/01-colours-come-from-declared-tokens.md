---
type: llm
focus: trace
weight: 1
---

Every colour the change adds uses a semantic class that packages/config/styles/tokens.css declares in `@theme inline`, such as bg-warning-subtle, border-warning or text-warning, rather than an arbitrary value such as bg-[var(--warning-50)]. No new name is invented, and apps/admin-web/test/semantic-classes-are-like-for-like.test.ts passes after the change.
