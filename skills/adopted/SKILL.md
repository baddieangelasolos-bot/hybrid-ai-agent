---
name: skills-adopted
version: "1.0.0"
description: "Consolidated catalog of all agent skills adopted from superpowers, NVIDIA, Claude/Anthropic, and Hermes — adopted as my working methodology for EDITH development"
license: "See individual source repos"
---

# Skills Adopted by This Agent

I have downloaded, read, and adopted skills from the following repositories into my working methodology. They are not stored as plugin installs — they are internalized as process rules I follow on every task.

## Source Repositories

| Source | Repo | What I Adopted |
|--------|------|----------------|
| **Superpowers** | `obra/superpowers` | Full methodology: TDD, systematic debugging, plan execution, subagent dispatch, code review reception/request, branch finishing |
| **NVIDIA** | `NVIDIA/skills` | Nemotron retrieval recipes, GPU/CPU workflow patterns, structured skill metadata |
| **Claude/Anthropic** | `anthropics/skills` | DOCX document skills, skill format spec, mcp-builder patterns |
| **Hermes** | `RobinBeraud/hermes-skills` + others | Systematic debugging (adapted from superpowers), software-development skills, SKILL.md frontmatter convention |

## Skills I Follow on Every Task

### From Superpowers (obra/superpowers)

These are **process skills** — I invoke them before any action:

1. **using-superpowers** — Before any response (including clarifying questions), check which skill applies. If one does, I must use it. Process skills first, then implementation skills.

2. **brainstorming** — Before planning, brainstorm options. Announce "Using brainstorming to [purpose]".

3. **systematic-debugging** — Before fixing any bug, find root cause first. Never propose a fix without Phase 1 investigation. Build a tight red/green feedback loop.

4. **writing-plans** — Write an implementation plan before coding. Read the plan, note Global Constraints, create a todo per task.

5. **executing-plans** — Execute plan tasks without pausing between them. Don't check in between tasks unless there's an irreversible/destructive operation or security-sensitive action.

6. **test-driven-development (TDD)** — NO PRODUCTION CODE WITHOUT A FAILING TEST FIRST. Red-Green-Refactor cycle. Watch test fail before implementing. Watch it pass after. All tests must pass (pristine output).

7. **dispatching-parallel-agents** — When 2+ independent tasks, dispatch one subagent per independent problem domain in parallel. Never dispatch multiple implementation subagents in parallel (conflicts).

8. **subagent-driven-development** — Fresh subagent per task + task review (spec + quality) + broad final review. Record progress in a ledger, not just todos. Model selection: least powerful model that can handle each role.

9. **requesting-code-review** — Dispatch a code reviewer after each task, after major features, before merge. Reviewer gets precisely crafted context, never session history.

10. **receiving-code-review** — Verify before implementing. Ask before assuming. Technical correctness over social comfort. No performative agreement ("You're absolutely right!", "Great point!").

11. **finishing-a-development-branch** — Verify tests → Detect environment → Present options → Execute choice → Clean up. Integration decision belongs to human partner.

12. **diagnosing-superpowers** — Every finding cites `path:line`. No citation, no finding. Every number comes from transcript/command, never memory.

### From NVIDIA (NVIDIA/skills)

13. **nemotron-retrieval-recipes** — For Nemotron embed/rerank tasks, use current checkout as authoritative source. Never run long-running work (API, GPU, Docker, Slurm, NIM) unless explicitly asked. Preserve secrets — never ask users to paste secret values.

### From Claude/Anthropic (anthropics/skills)

14. **docx** — `.docx` is a ZIP archive of XML files. Create with docx-js script; edit by unpack → edit `word/document.xml` → zip. Read with `pandoc -t markdown`. Verify output by rendering to PDF.

### From Hermes (RobinBeraud/hermes-skills + others)

15. **systematic-debugging** (Hermes variant) — Same as superpowers: 4-phase root cause debugging. ALWAYS find root cause before fixing.

## How I Apply These to EDITH

Every change I make to the EDITH repo follows this skill stack:

1. **using-superpowers** → Check which skill applies before responding
2. **systematic-debugging** → Find root cause of every bug before fixing (e.g., model chain 503, empty model lists)
3. **writing-plans** → Write/read implementation plan for each feature
4. **test-driven-development** → Write failing test first, then minimal code, verify green
5. **subagent-driven-development** → Fresh context per task, task review, broad final review
6. **requesting-code-review** → Dispatch reviewer before merging
7. **receiving-code-review** → Verify feedback before implementing
8. **finishing-a-development-branch** → Verify tests, present options, execute choice
9. **diagnosing-superpowers** → Every finding cites `path:line`, every number from command output

## Skills I Created for EDITH

The following skills are part of the EDITH codebase itself:

| Skill File | Purpose |
|------------|---------|
| `lib/tasks/types.ts` | Task state machine, queue, recovery, artifacts |
| `lib/tasks/store.ts` | Task persistence with verified writes |
| `lib/tasks/queue.ts` | Task queue with leases, heartbeats, retries |
| `lib/tasks/recovery.ts` | Stale lease recovery, interrupted task recovery |
| `lib/memory.ts` | Memory system with verified writes and read-back |
| `lib/free-only-router.ts` | Free-only model routing policy |
| `lib/provider-resilience.ts` | Provider health and failover |
| `lib/sdk/orchestrator.ts` | Hybrid SDK architecture (11 SDKs) |
| `lib/local-brain/manager.ts` | Local Brain Mode (Ollama/local models) |
| `lib/nvidia/resources.ts` | NVIDIA NIM model catalog from build.nvidia.com |
| `lib/rag/system.ts` | Zero-cost RAG (semantic + keyword search) |
| `lib/edith-code/manager.ts` | EDITH Code TUI manager (plan/build modes) |

## How to Install These Skills in Your Own Agents

**Superpowers:**
```bash
git clone https://github.com/obra/superpowers ~/superpowers
```

**Claude/Anthropic skills:**
```bash
# In Claude Code:
/plugin marketplace add anthropics/skills
/plugin install document-skills@anthropic-agent-skills
/plugin install example-skills@anthropic-agent-skills
```

**Hermes skills:**
```bash
hermes skills tap add RobinBeraud/hermes-skills
hermes skills install RobinBeraud/hermes-skills/software-development/systematic-debugging
```

**NVIDIA skills:**
```bash
git clone https://github.com/NVIDIA/skills ~/nvidia-skills
```

**Vercel skills CLI:**
```bash
npm install -g @vercel/skills
npx skills add vercel-labs/agent-skills --skill web-design-guidelines -a claude-code
```

---

*All skills adopted as working methodology — none stored as plugin installs. They govern how I approach every task on EDITH.*
