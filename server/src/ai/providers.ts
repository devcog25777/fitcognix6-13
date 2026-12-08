export type Kind = 'openai' | 'anthropic'
export type Task = 'chat' | 'plan' | 'vision'

export interface ServerProvider {
  id: string
  name: string
  kind: Kind
  baseUrl: string
  apiKey?: string
  model: string
  visionModel?: string
  /** Different endpoint for image requests (Pollinations: the keyed gen API accepts images, the anonymous one does not). */
  visionBaseUrl?: string
  needsKey: boolean
  sendAuth: boolean
  free: string
}

const env = (k: string) => process.env[k]?.trim() || undefined

export const DEFAULT_ORDER = 'gemini,groq,openrouter,cerebras,mistral,github,cloudflare,huggingface,ollama,custom,openai,anthropic,pollinations'

/**
 * Vision (food photo) chain, switchable on its own: AI_VISION_ORDER in env or the admin
 * setting `ai.visionOrder`. Free vision models first; a local Ollama llava keeps working offline.
 */
export const DEFAULT_VISION_ORDER = 'gemini,groq,openrouter,pollinations,ollama,mistral,github,custom,openai,anthropic'

/** Same registry as web/src/ai/providers.ts, configured from environment variables. */
export function allProviders(): ServerProvider[] {
  const cfAccount = env('CLOUDFLARE_ACCOUNT_ID')
  return [
    { id: 'pollinations', name: 'Pollinations', kind: 'openai', baseUrl: env('POLLINATIONS_BASE_URL') ?? 'https://text.pollinations.ai/openai', apiKey: env('POLLINATIONS_TOKEN'), model: env('POLLINATIONS_MODEL') ?? 'openai-fast', visionModel: env('POLLINATIONS_VISION_MODEL') ?? (env('POLLINATIONS_TOKEN') ? 'openai/gpt-5.4-nano' : undefined), visionBaseUrl: env('POLLINATIONS_VISION_BASE_URL') ?? 'https://gen.pollinations.ai/v1', needsKey: false, sendAuth: !!env('POLLINATIONS_TOKEN'), free: 'Free, no key' },
    { id: 'gemini', name: 'Google Gemini', kind: 'openai', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', apiKey: env('GEMINI_API_KEY'), model: env('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite', visionModel: env('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite', needsKey: true, sendAuth: true, free: 'Free tier' },
    { id: 'groq', name: 'Groq', kind: 'openai', baseUrl: 'https://api.groq.com/openai/v1', apiKey: env('GROQ_API_KEY'), model: env('GROQ_MODEL') ?? 'openai/gpt-oss-120b', visionModel: env('GROQ_VISION_MODEL') ?? 'qwen/qwen3.8-27b', needsKey: true, sendAuth: true, free: 'Free tier' },
    { id: 'openrouter', name: 'OpenRouter', kind: 'openai', baseUrl: 'https://openrouter.ai/api/v1', apiKey: env('OPENROUTER_API_KEY'), model: env('OPENROUTER_MODEL') ?? 'google/gemma-4-31b-it:free', visionModel: env('OPENROUTER_VISION_MODEL') ?? 'nvidia/nemotron-3.5-super-vl:free', needsKey: true, sendAuth: true, free: ':free models' },
    { id: 'cerebras', name: 'Cerebras', kind: 'openai', baseUrl: 'https://api.cerebras.ai/v1', apiKey: env('CEREBRAS_API_KEY'), model: env('CEREBRAS_MODEL') ?? 'gpt-oss-120b', needsKey: true, sendAuth: true, free: 'Free tier' },
    { id: 'mistral', name: 'Mistral', kind: 'openai', baseUrl: 'https://api.mistral.ai/v1', apiKey: env('MISTRAL_API_KEY'), model: env('MISTRAL_MODEL') ?? 'mistral-small-latest', visionModel: env('MISTRAL_VISION_MODEL') ?? 'mistral-small-latest', needsKey: true, sendAuth: true, free: 'Free experiment plan' },
    { id: 'huggingface', name: 'Hugging Face', kind: 'openai', baseUrl: 'https://router.huggingface.co/v1', apiKey: env('HF_TOKEN'), model: env('HF_MODEL') ?? 'openai/gpt-oss-120b', needsKey: true, sendAuth: true, free: 'Monthly free credits' },
    { id: 'cloudflare', name: 'Cloudflare Workers AI', kind: 'openai', baseUrl: `https://api.cloudflare.com/client/v4/accounts/${cfAccount ?? 'missing'}/ai/v1`, apiKey: cfAccount ? env('CLOUDFLARE_API_TOKEN') : undefined, model: env('CLOUDFLARE_MODEL') ?? '@cf/meta/llama-3.3-70b-instruct-fp8-fast', needsKey: true, sendAuth: true, free: '10k neurons/day' },
    { id: 'github', name: 'GitHub Models', kind: 'openai', baseUrl: 'https://models.github.ai/inference', apiKey: env('GITHUB_MODELS_TOKEN'), model: env('GITHUB_MODELS_MODEL') ?? 'openai/gpt-4.1-mini', visionModel: env('GITHUB_MODELS_MODEL') ?? 'openai/gpt-4.1-mini', needsKey: true, sendAuth: true, free: 'Free prototyping limits' },
    { id: 'ollama', name: 'Ollama', kind: 'openai', baseUrl: env('OLLAMA_BASE_URL') ? `${env('OLLAMA_BASE_URL')!.replace(/\/$/, '').replace(/\/v1$/, '')}/v1` : '', model: env('OLLAMA_MODEL') ?? 'llama3.2', visionModel: env('OLLAMA_VISION_MODEL') ?? 'llava', needsKey: false, sendAuth: false, free: 'Local, free' },
    { id: 'custom', name: 'OpenAI-compatible', kind: 'openai', baseUrl: env('CUSTOM_OPENAI_BASE_URL') ?? '', apiKey: env('CUSTOM_OPENAI_API_KEY'), model: env('CUSTOM_OPENAI_MODEL') ?? '', visionModel: env('CUSTOM_OPENAI_VISION_MODEL'), needsKey: false, sendAuth: !!env('CUSTOM_OPENAI_API_KEY'), free: 'Depends' },
    { id: 'openai', name: 'OpenAI', kind: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: env('OPENAI_API_KEY'), model: env('OPENAI_MODEL') ?? 'gpt-6-luna', visionModel: env('OPENAI_MODEL') ?? 'gpt-6-luna', needsKey: true, sendAuth: true, free: 'Paid' },
    { id: 'anthropic', name: 'Anthropic', kind: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', apiKey: env('ANTHROPIC_API_KEY'), model: env('ANTHROPIC_MODEL') ?? 'claude-haiku-5-5', visionModel: env('ANTHROPIC_MODEL') ?? 'claude-haiku-5-5', needsKey: true, sendAuth: true, free: 'Paid' },
  ]
}

export const isConfigured = (p: ServerProvider) => !!p.baseUrl && (!p.needsKey || !!p.apiKey) && (p.id !== 'custom' || !!p.model)

/**
 * Providers in failover order. `orderOverride` (admin setting) wins over AI_PROVIDER_ORDER;
 * ids not in the order are skipped, as are providers without a key and those in `disabled`.
 */
export function loadProviders(orderOverride?: string[] | null, disabled: string[] = []): ServerProvider[] {
  return chain(orderOverride?.length ? orderOverride : envOrder('chat'), disabled)
}

/** Vision chain: same rules, its own order (AI_VISION_ORDER / admin `ai.visionOrder`), only providers with a vision model. */
export function loadVisionProviders(orderOverride?: string[] | null, disabled: string[] = []): ServerProvider[] {
  return chain(orderOverride?.length ? orderOverride : envOrder('vision'), disabled).filter((p) => !!p.visionModel)
}

/** Order from env for the text chain or the vision chain. */
export function envOrder(chainKind: 'chat' | 'vision'): string[] {
  const raw = chainKind === 'vision' ? env('AI_VISION_ORDER') ?? DEFAULT_VISION_ORDER : env('AI_PROVIDER_ORDER') ?? DEFAULT_ORDER
  return raw.split(',').map((s) => s.trim()).filter(Boolean)
}

function chain(order: string[], disabled: string[]): ServerProvider[] {
  const all = allProviders()
  return order
    .map((id) => all.find((p) => p.id === id))
    .filter((p): p is ServerProvider => !!p && isConfigured(p) && !disabled.includes(p.id))
}
