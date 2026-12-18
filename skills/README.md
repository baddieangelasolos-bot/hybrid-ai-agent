# EDITH skills

Each skill is one folder-less Markdown file: `skills/<name>.md`, with a small header (name, description, tags) and then plain instructions.
This folder is the source of truth and the backup. EDITH loads only the skills that match the task at hand:
1. from the Cloudflare Worker at the edge, if `SKILLS_WORKER_URL` is set (see `workers/skills/README.md`);
2. otherwise straight from this folder on GitHub.

Add a skill: copy an existing file, change the header, keep it under ~60 lines, commit. Never put secrets in a skill.
