---
tags: [gold-ui]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Create a presentational component apps/trader-pwa/components/latest-request-card.tsx for the trader home page. It takes one payment request as the API returns it (amount as a digit string, unit IRR or TOMAN, status, created_at) and shows the amount with its unit, the status and when the request was created. Don't wire it into a page yet.
