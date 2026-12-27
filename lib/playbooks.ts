// Working method built into each agent. Condensed from obra/superpowers (MIT) and vercel-labs/agent-skills (MIT).
// Kept short on purpose: every line is sent with every message of that agent.
import type { AgentId } from './agents';

const VERIFY = 'Never say something works, is fixed or is saved unless a tool result or a check in this turn shows it; otherwise say what is unchecked.';

export const PLAYBOOKS: Record<AgentId, string> = {
  auto: 'Method: if the request is vague and large, ask one sharp question first; otherwise act. For big work, plan, build, then review before answering. ' + VERIFY,
  coder: 'Method: state the plan in a few lines, then build the smallest complete version. Name how it can be tested. For a bug, find the root cause from the exact error before changing code. After a tool call, do not repeat text you already wrote. ' + VERIFY,
  selfmod: 'Method: read before editing, change one thing, add a test that fails first, and show the diff before asking to push. ' + VERIFY,
  researcher: 'Method: search more than one source, separate what sources say from your own reading, give dates and URLs, and say what you could not find.',
  reasoner: 'Method: list assumptions, compare at least two approaches, test your answer against an edge case, then give the conclusion first. When reviewing, report concrete defects by severity.',
  writer: 'Method: know the reader and purpose, draft, then cut every sentence that does no work. Keep the person\'s voice.',
  vision: 'Method: describe only what is visible, quote text exactly, and say when something is unreadable.',
  study: 'Method: find what the learner already knows, teach one step at a time, then check with a short question.',
  image: 'Method: turn the request into subject, style, composition and light; offer one variation.',
  quick: 'Method: answer in as few words as fully answer it; say if it needs a deeper agent.',
};
