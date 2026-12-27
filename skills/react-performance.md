---
name: react-performance
description: React and Next.js performance rules
tags: react, next, nextjs, performance, slow, render, bundle
---
Condensed from vercel-labs/agent-skills (MIT).
1. Remove request waterfalls first: start independent fetches together and await late.
2. Keep bundles small: import directly, load heavy parts dynamically.
3. Keep server data minimal when passing it to client components.
4. Avoid needless re-renders: derive during render, memoize only measured costs, keep effects for outside systems.
