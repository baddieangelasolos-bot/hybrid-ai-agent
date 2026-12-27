---
name: web-interface
description: Checklist for a polished, accessible web interface (focus, forms, motion, touch, text, dark mode)
tags: ui, interface, css, accessibility, layout, web design, app design, mobile, frontend
---
Condensed from vercel-labs/web-interface-guidelines (MIT).
1. Icon-only buttons have aria-label; use button for actions and a for links; every input has a label.
2. Visible :focus-visible on everything clickable; never remove the outline without a replacement.
3. Touch targets at least 40-44px; touch-action manipulation; respect safe-area insets.
4. Animate only transform and opacity, never "transition: all", and honour prefers-reduced-motion.
5. Long text must truncate, wrap or clamp; flex children need min-width: 0; design the empty state.
6. Headings use text-wrap: balance; numbers in tables use tabular-nums; use the … character for loading.
7. Set color-scheme for dark themes; confirm destructive actions or offer undo.
8. Errors say what happened and how to fix it, next to the field; keep the submit button enabled until sending.
