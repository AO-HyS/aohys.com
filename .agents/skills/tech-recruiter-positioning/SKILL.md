---
name: tech-recruiter-positioning
description: Audit and sharpen AOHYS public copy, case studies, architecture, practice, and resume for senior full-stack tech recruiters and hiring managers. Use when adding or refreshing projects, career positioning, stack narratives, or AI workflow claims.
---

# Tech Recruiter & Hiring Manager Positioning

Use this lens whenever editing AOHYS public pages (`home`, `case-studies`, `architecture`, `practice`, `resume`) so a 30-second recruiter scan and a 5-minute hiring-manager deep dive both land on verified senior engineering signal.

## 1. The 30-Second Recruiter Scan

Every landing surface and case-study header must answer four questions without scrolling through prose walls:

1. **Level & scope:** Senior full-stack product engineer owning architecture, data modeling, auth/security boundaries, UI systems, and production operations end to end.
2. **Current production stack:** Name concrete, verifiable technologies (TypeScript, Effect v4, Convex, React 19, TanStack Router/Start, Astro, shadcn Base UI + Phosphor, Cloudflare Workers + Alchemy v2) in the context of the problems they solve—never as an uncontextualized buzzword cloud.
3. **Live vs. private status:** State clearly whether a system is live in production, active build with real operational workflows, or confidential enterprise work, using current facts from the actual repositories.
4. **Role & ownership:** State what Alejandro personally designed, built, and operates (product architecture, data schema, multi-channel workflows, deployment & verification) rather than vague "helped with" phrasing.

## 2. The 5-Minute Hiring-Manager Audit

Case studies and the `architecture` / `practice` pages must carry senior trade-off depth:

- **Problem & operational bottleneck first:** Name the real operational failure mode replaced (WhatsApp chaos, double-bookings, fragmented spreadsheets, unverified deploys, stale drafts), not generic "modernized the experience."
- **Explicit architectural trade-offs:** Explain _why_ a boundary exists (e.g., pure Effect v4 domain layer decoupled from Convex; additive schemas for zero-downtime cutovers; same-domain Cloudflare Worker auth gate with `noindex`/`no-store`; hermetic local dev so local runs never touch cloud state).
- **AI-assisted engineering rigor (anti-wrapper signal):** Frame coding-agent workflows around **engineering governance**: deterministic lint/type/architecture gates, independent P0/P1 code reads across models, explicit state machines, and live browser/server verification with evidence—showing orchestration and verification maturity rather than raw prompt generation.
- **Honest scope & constraints:** Name real constraints (confidentiality, additive migrations, provider boundaries, Spanish/English markets) instead of fabricating vanity metrics. Never invent numbers, user counts, or percentages that cannot be verified from real project evidence.

## 3. Case Study Structure Checklist

Verify every case study (`en.json` and `es.json`) passes all six checks:

1. **Accurate current status badge & summary:** Matches the project's real repository state today (no stale "early prototype" labels on mature systems).
2. **Concrete domain model & workflows:** Names the actual domain entities and operational states (e.g., classrooms/rubrics/attendance, bookings/WhatsApp reminders, patient plans/follow-ups, reservations/pricing, event operations).
3. **Architecture & reliability proof:** Highlights schema/state boundaries, auth/tenant isolation, or deployment/verification discipline.
4. **Clear distinction between confidential and public proof:** Links to real live sites where public; explains constraints honestly where private.
5. **Resume & cross-page alignment:** Skills, stack, and featured systems on `home`, `architecture`, `practice`, and `resume` use one consistent vocabulary in both English and Spanish.
6. **Zero fabricated proof:** Every technical claim, URL, and screenshot comes directly from real repositories or verified running surfaces.
