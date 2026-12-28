# EDITH skills

Each skill is one folder-less Markdown file: `skills/<name>.md`, with a small header (name, description, tags) and then plain instructions.
This folder is the source of truth and the backup. EDITH loads only the skills that match the task at hand:
1. from the Cloudflare Worker at the edge, if `SKILLS_WORKER_URL` is set (see `workers/skills/README.md`);
2. otherwise straight from this folder on GitHub.

Add a skill: copy an existing file, change the header, keep it under ~60 lines, commit. Never put secrets in a skill.

## Sources
`brainstorming`, `writing-plans`, `test-driven-development`, `verification`, `code-review`: condensed from obra/superpowers (MIT). `react-performance`: vercel-labs/agent-skills (MIT). `web-interface`: vercel-labs/web-interface-guidelines (MIT). `ui-design`: anthropics/skills frontend-design (Apache 2.0). Each body must stay under 3000 characters (`tests/skills.test.ts`).
