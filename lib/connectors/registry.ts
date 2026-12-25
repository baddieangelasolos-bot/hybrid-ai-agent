import type { Permission } from '../types';

export type Category = 'AI Models' | 'Productivity' | 'Development' | 'Automation' | 'Media';
export type ConnectMethod = 'token' | 'webhook' | 'oauth-google';
export type ToolRisk = 'read' | 'write' | 'critical';

export interface EnvField {
  env: string;
  label: string;
  secret: boolean;
  placeholder: string;
  help: string;
  optional?: boolean;
}

export interface ToolDef {
  name: string;
  risk: ToolRisk;
}

export interface ConnectorDef {
  id: string;
  name: string;
  category: Category;
  description: string;
  status: 'active' | 'planned';
  method: ConnectMethod;
  fields: EnvField[];
  defaultPermission: Permission;
  tools: ToolDef[];
  docsUrl: string;
  accent: string;
}

export const CATEGORIES: Category[] = ['AI Models', 'Productivity', 'Development', 'Automation', 'Media'];

export const CONNECTORS: ConnectorDef[] = [
  {
    id: 'ai_models',
    name: 'AI Models (Google, Groq, Mistral, SambaNova, NVIDIA, DeepSeek, Kilo)',
    category: 'AI Models',
    description: 'The brains. Google AI Studio powers the specialist agents, Groq powers the lead orchestrator, and Kilo Gateway adds free :free fallback models. Add multiple for automatic failover.',
    status: 'active',
    method: 'token',
    fields: [
      { env: 'GEMINI_API_KEY', label: 'Google AI Studio key', secret: true, placeholder: 'AIza...', help: 'aistudio.google.com > Get API key (free, no card).' },
      { env: 'GROQ_API_KEY', label: 'Groq key', secret: true, placeholder: 'gsk_...', help: 'console.groq.com > API Keys (free).' },
      { env: 'MISTRAL_API_KEY', label: 'Mistral key (optional)', secret: true, placeholder: '...', help: 'console.mistral.ai > API keys. The free Experiment plan covers Large, Medium, Small, Codestral and more.', optional: true },
      { env: 'SAMBANOVA_API_KEY', label: 'SambaNova key (optional)', secret: true, placeholder: '...', help: 'cloud.sambanova.ai > API keys (free tier: GPT-OSS 120B, MiniMax, Gemma 4, GLM 5.3).', optional: true },
      { env: 'DEEPSEEK_API_KEY', label: 'DeepSeek key (optional)', secret: true, placeholder: 'sk-...', help: 'platform.deepseek.com. Pay-as-you-go: it only spends your own balance, and only after the free models.', optional: true },
      { env: 'NVIDIA_API_KEY', label: 'NVIDIA key (optional)', secret: true, placeholder: 'nvapi-...', help: 'build.nvidia.com > your profile > API keys. Free developer key, no card (about 40 requests per minute). Which models work is checked live.', optional: true },
      { env: 'EXPERIMENTAL_LAB_API_KEY', label: 'Experiential Labs key (optional)', secret: true, placeholder: '...', help: 'Needs the two fields below as well.', optional: true },
      { env: 'EXPERIMENTAL_LAB_BASE_URL', label: 'Experiential Labs address', secret: false, placeholder: 'https://.../v1', help: 'The OpenAI-compatible base address of that provider.', optional: true },
      { env: 'KILO_API_KEY', label: 'Kilo Gateway key (optional)', secret: true, placeholder: 'eyJ...', help: 'app.kilo.ai/profile (scroll to bottom) — uses free :free models only.', optional: true },
      { env: 'OPENROUTER_API_KEY', label: 'OpenRouter key (optional)', secret: true, placeholder: 'sk-or-...', help: 'Optional fourth provider with free models.', optional: true },
    ],
    defaultPermission: 'always',
    tools: [],
    docsUrl: 'https://aistudio.google.com/apikey',
    accent: '#7c8cff',
  },
  {
    id: 'skills_edge',
    name: 'Skills at the edge (Cloudflare Worker)',
    category: 'Productivity',
    description: 'Optional. A free Cloudflare Worker keeps a copy of the repo skills folder and sends EDITH only the skills that fit the task. Without it EDITH reads the skills straight from GitHub.',
    status: 'active',
    method: 'token',
    fields: [
      { env: 'SKILLS_WORKER_URL', label: 'Worker address', secret: false, placeholder: 'https://edith-skills.yourname.workers.dev', help: 'Steps are in workers/skills/README.md in the repo.', optional: true },
      { env: 'SKILLS_WORKER_KEY', label: 'Worker key', secret: true, placeholder: '...', help: 'The same long random key you set with wrangler secret put SKILLS_WORKER_KEY.', optional: true },
    ],
    defaultPermission: 'always',
    tools: [],
    docsUrl: 'https://developers.cloudflare.com/workers/',
    accent: '#f59e0b',
  },
  {
    id: 'local_brain',
    name: 'Local Brain (your own computer)',
    category: 'AI Models',
    description: 'An AI model running on your own computer (for example Ollama). Turn Local Brain on in Health to ask it first; if the computer is off, EDITH uses the cloud models by itself.',
    status: 'active',
    method: 'token',
    fields: [
      { env: 'LOCAL_BRAIN_URL', label: 'Tunnel address', secret: false, placeholder: 'https://brain.example.com/v1', help: 'The public https address of your Ollama (or any OpenAI-compatible server) through a Cloudflare Tunnel. It must end with /v1. Not localhost.' },
      { env: 'LOCAL_BRAIN_KEY', label: 'Access key (optional)', secret: true, placeholder: '...', help: 'Only if your tunnel or server asks for a bearer key.', optional: true },
    ],
    defaultPermission: 'always',
    tools: [],
    docsUrl: 'https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/',
    accent: '#34d399',
  },
  {
    id: 'image_gen',
    name: 'Image Generation',
    category: 'Media',
    description: 'Free image generators for the Image Studio agent. Cloudflare is the best free option; Hugging Face is a second fallback; Pollinations needs no key.',
    status: 'active',
    method: 'token',
    fields: [
      { env: 'CLOUDFLARE_ACCOUNT_ID', label: 'Cloudflare Account ID', secret: false, placeholder: '32-character id', help: 'dash.cloudflare.com > Workers AI (the id is in the URL and on the overview page).' },
      { env: 'CLOUDFLARE_API_TOKEN', label: 'Cloudflare API token', secret: true, placeholder: 'token', help: 'My Profile > API Tokens > Create Token > template "Workers AI".' },
      { env: 'HF_TOKEN', label: 'Hugging Face token', secret: true, placeholder: 'hf_...', help: 'huggingface.co/settings/tokens (Read, free).', optional: true },
    ],
    defaultPermission: 'always',
    tools: [],
    docsUrl: 'https://dash.cloudflare.com/profile/api-tokens',
    accent: '#e879f9',
  },
  {
    id: 'phone_runner',
    name: 'Phone runner',
    category: 'Productivity',
    description: 'Lets EDITH run commands on your own phone, only after you approve each one. Needs the runner program on the phone (runner/README.md) and Durable storage. Off until all three values are set.',
    status: 'active',
    method: 'token',
    fields: [
      { env: 'CLI_BRIDGE_URL', label: 'Runner address (tunnel)', secret: false, placeholder: 'https://runner.example.com', help: 'The https address of the tunnel that points at the runner on your phone.' },
      { env: 'CLI_BRIDGE_SECRET', label: 'Runner secret', secret: true, placeholder: '32 or more random characters', help: 'The same secret that is in the runner env file on the phone.' },
      { env: 'EDITH_RUNNER_CALLBACK_SECRET', label: 'Callback secret', secret: true, placeholder: '32 or more random characters', help: 'The phone signs its reports with this. Same value as on the phone.' },
    ],
    defaultPermission: 'ask',
    tools: [],
    docsUrl: 'https://github.com/baddieangelasolos-bot/hybrid-ai-agent/tree/main/runner',
    accent: '#f59e0b',
  },
  {
    id: 'durable_db',
    name: 'Durable storage (Cloudflare D1)',
    category: 'Productivity',
    description: 'A free Cloudflare D1 database, reached through a small Cloudflare Worker (workers/durable-kv), that keeps shared state (for example provider cooldowns) across Vercel instances. Free plan: 500 MB, 5 million rows read and 100,000 rows written per day. Off until both values are set; the app then keeps using device storage and Drive.',
    status: 'active',
    method: 'token',
    fields: [
      { env: 'EDITH_KV_URL', label: 'Storage Worker address', secret: false, placeholder: 'https://edith-durable.<your-subdomain>.workers.dev', help: 'The address of the edith-durable Worker (deploy workers/durable-kv, see its README).' },
      { env: 'EDITH_KV_TOKEN', label: 'Storage Worker secret', secret: true, placeholder: '32 or more random characters', help: 'The same secret that is set on the Worker as EDITH_KV_TOKEN. Anyone with it can read and write EDITH\'s stored keys, so keep it private.' },
    ],
    defaultPermission: 'always',
    tools: [],
    docsUrl: 'https://developers.cloudflare.com/d1/',
    accent: '#38bdf8',
  },
  {
    id: 'google_drive',
    name: 'Google Drive',
    category: 'Productivity',
    description: 'Cloud sync for memory, threads and artifacts. Falls back to local backup if Drive is unavailable.',
    status: 'active',
    method: 'oauth-google',
    fields: [
      { env: 'GOOGLE_CLIENT_ID', label: 'OAuth Client ID', secret: false, placeholder: '1234-abc.apps.googleusercontent.com', help: 'Google Cloud Console > Credentials > OAuth client ID (Web application).' },
      { env: 'GOOGLE_CLIENT_SECRET', label: 'OAuth Client Secret', secret: true, placeholder: 'GOCSPX-...', help: 'Shown once when you create the OAuth client.' },
    ],
    defaultPermission: 'always',
    tools: [],
    docsUrl: 'https://console.cloud.google.com/apis/credentials',
    accent: '#34d399',
  },
  {
    id: 'web',
    name: 'Web Search & Reader',
    category: 'Productivity',
    description: 'Live web search (Tavily, your SearXNG, or Wikipedia as a free fallback) and clean page reading (Jina Reader, then a direct read). Works without any key.',
    status: 'active',
    method: 'token',
    fields: [
      { env: 'TAVILY_API_KEY', label: 'Tavily API key', secret: true, placeholder: 'tvly-...', help: 'app.tavily.com > API Keys (free plan). Page reading works without a key, search needs it.', optional: true },
      { env: 'SEARXNG_URL', label: 'SearXNG address (optional)', secret: false, placeholder: 'https://search.example.com', help: 'Your own SearXNG with JSON enabled, or an instance that allows JSON. Used when Tavily is not set or fails.', optional: true },
    ],
    defaultPermission: 'always',
    tools: [
      { name: 'webSearch', risk: 'read' },
      { name: 'readWebPage', risk: 'read' },
    ],
    docsUrl: 'https://app.tavily.com',
    accent: '#22d3ee',
  },
  {
    id: 'github',
    name: 'GitHub',
    category: 'Development',
    description: 'Full-featured GitHub tools for identity, files, commits, issues, pull requests, and users.',
    status: 'active',
    method: 'token',
    fields: [
      { env: 'GITHUB_TOKEN', label: 'Fine-grained token', secret: true, placeholder: 'github_pat_...', help: 'GitHub > Settings > Developer settings > Fine-grained tokens. Only this repo, Contents: Read and write.' },
      { env: 'GITHUB_REPO', label: 'Repository', secret: false, placeholder: 'your-username/hybrid-ai-agent', help: 'owner/name of the agent repo.' },
      { env: 'GITHUB_BRANCH', label: 'Branch', secret: false, placeholder: 'main', help: 'Branch the agent commits to. Use a separate branch to get Vercel preview builds first.', optional: true },
    ],
    defaultPermission: 'ask',
    tools: [
      { name: 'getGitHubMe', risk: 'read' },
      { name: 'getGitHubTeams', risk: 'read' },
      { name: 'getGitHubTeamMembers', risk: 'read' },
      { name: 'listGitHubRepos', risk: 'read' },
      { name: 'listRepoFiles', risk: 'read' },
      { name: 'readRepoFile', risk: 'read' },
      { name: 'gitCloneRepo', risk: 'read' },
      { name: 'pushToGitHubRepo', risk: 'critical' },
      { name: 'listGitHubBranches', risk: 'read' },
      { name: 'createGitHubBranch', risk: 'write' },
      { name: 'listGitHubCommits', risk: 'read' },
      { name: 'getGitHubCommit', risk: 'read' },
      { name: 'searchGitHubCode', risk: 'read' },
      { name: 'searchGitHubRepositories', risk: 'read' },
      { name: 'manageGitHubIssue', risk: 'write' },
      { name: 'searchGitHubIssues', risk: 'read' },
      { name: 'manageGitHubPullRequest', risk: 'write' },
      { name: 'searchGitHubUsers', risk: 'read' },
    ],
    docsUrl: 'https://github.com/settings/personal-access-tokens/new',
    accent: '#a78bfa',
  },
  {
    id: 'vercel',
    name: 'Vercel',
    category: 'Development',
    description: 'Check build logs, list env var names and trigger redeploys for this project only.',
    status: 'active',
    method: 'token',
    fields: [
      { env: 'VERCEL_TOKEN', label: 'Access token', secret: true, placeholder: 'Vercel access token', help: 'vercel.com/account/tokens. Scope it to the team that owns this project.' },
      { env: 'VERCEL_TEAM_ID', label: 'Team ID', secret: false, placeholder: 'team_...', help: 'Only needed when the project belongs to a team.', optional: true },
      { env: 'VERCEL_DEPLOY_HOOK_URL', label: 'Deploy hook URL', secret: true, placeholder: 'https://api.vercel.com/v1/integrations/deploy/...', help: 'Optional. Without it the app redeploys through the API.', optional: true },
    ],
    defaultPermission: 'always',
    tools: [
      { name: 'checkVercelDeployment', risk: 'read' },
      { name: 'triggerRedeploy', risk: 'critical' },
    ],
    docsUrl: 'https://vercel.com/account/tokens',
    accent: '#e5e7eb',
  },
  {
    id: 'make',
    name: 'Make.com',
    category: 'Automation',
    description: 'Trigger a Make scenario through its Custom Webhook URL.',
    status: 'active',
    method: 'webhook',
    fields: [
      { env: 'MAKE_WEBHOOK_URL', label: 'Webhook URL', secret: true, placeholder: 'https://hook.make.com/...', help: 'Make > Scenario > Webhooks > Custom webhook > copy the address.' },
    ],
    defaultPermission: 'ask',
    tools: [{ name: 'callWebhookConnector', risk: 'write' }],
    docsUrl: 'https://www.make.com',
    accent: '#c084fc',
  },
  {
    id: 'zapier',
    name: 'Zapier',
    category: 'Automation',
    description: 'Run a Zap through its "Catch Hook" webhook URL. Zapier Mode can switch all Zapier use on or off in one tap.',
    status: 'active',
    method: 'webhook',
    fields: [
      { env: 'ZAPIER_WEBHOOK_URL', label: 'Catch Hook URL', secret: true, placeholder: 'https://hooks.zapier.com/hooks/catch/...', help: 'Zapier > Zap > trigger "Webhooks by Zapier" > Catch Hook > copy the custom webhook URL.' },
    ],
    defaultPermission: 'ask',
    tools: [{ name: 'callWebhookConnector', risk: 'write' }],
    docsUrl: 'https://zapier.com/apps/webhook/integrations',
    accent: '#ff8a3d',
  },
  {
    id: 'n8n',
    name: 'n8n',
    category: 'Automation',
    description: 'Trigger an n8n workflow through its Webhook node URL.',
    status: 'active',
    method: 'webhook',
    fields: [
      { env: 'N8N_WEBHOOK_URL', label: 'Webhook URL', secret: true, placeholder: 'https://your-n8n.example.com/webhook/...', help: 'n8n > Webhook node > Production URL.' },
    ],
    defaultPermission: 'ask',
    tools: [{ name: 'callWebhookConnector', risk: 'write' }],
    docsUrl: 'https://n8n.io',
    accent: '#fb7185',
  },
];

const EXTRA_ENV = [
  'GROQ_API_KEY',
  'GEMINI_API_KEY',
  'KILO_API_KEY',
  'OPENROUTER_API_KEY',
  'MISTRAL_API_KEY',
  'SAMBANOVA_API_KEY',
  'DEEPSEEK_API_KEY',
  'EXPERIMENTAL_LAB_API_KEY',
  'EXPERIMENTAL_LAB_BASE_URL',
  'EXPERIMENTAL_LAB_MODEL',
  'GROQ_MODEL',
  'GEMINI_MODEL',
  'OPENROUTER_MODEL',
  'AGENT_PRIMARY_GEMINI',
  'AGENT_PRIMARY_GROQ',
  'POLLINATIONS_TOKEN',
  'GOOGLE_REFRESH_TOKEN',
  'GOOGLE_DRIVE_FOLDER_NAME',
];

const PLAIN_ENV = new Set<string>([
  'GITHUB_REPO',
  'GITHUB_BRANCH',
  'VERCEL_TEAM_ID',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_DRIVE_FOLDER_NAME',
  'GROQ_MODEL',
  'GEMINI_MODEL',
  'OPENROUTER_MODEL',
]);

export function isPlainEnv(name: string): boolean {
  return PLAIN_ENV.has(name);
}

export function knownEnvNames(): Set<string> {
  const names = new Set<string>(EXTRA_ENV);
  for (const c of CONNECTORS) for (const f of c.fields) names.add(f.env);
  return names;
}

export function getConnector(id: string): ConnectorDef | undefined {
  return CONNECTORS.find((c) => c.id === id);
}

export function requiredEnv(def: ConnectorDef): string[] {
  const names = def.fields.filter((f) => !f.optional).map((f) => f.env);
  if (def.id === 'google_drive') names.push('GOOGLE_REFRESH_TOKEN');
  return names;
}

export function webhookEnvFor(connectorId: string): { url: string; key?: string } | null {
  if (connectorId === 'make') return { url: 'MAKE_WEBHOOK_URL' };
  if (connectorId === 'n8n') return { url: 'N8N_WEBHOOK_URL' };
  if (connectorId === 'zapier') return { url: 'ZAPIER_WEBHOOK_URL' };
  const m = connectorId.match(/^custom:([a-z0-9_]{1,30})$/);
  if (m) {
    const id = m[1].toUpperCase();
    return { url: 'CUSTOM_' + id + '_URL', key: 'CUSTOM_' + id + '_KEY' };
  }
  return null;
}
