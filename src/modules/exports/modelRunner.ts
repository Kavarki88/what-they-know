import type { AnalysisPayload } from './analysisPayload';
import { sanitizeModelResult } from './modelSafety';

export interface ModelIntent {
  label: string;
  stage: string;
  evidence: string[];
  prediction: string;
  adsToExpect: string[];
}

export interface ModelNarrativeSpan {
  text: string;
  category: 'intent' | 'identity' | 'exposure' | 'privacy';
}

export interface ModelAnalysisResult {
  intents: ModelIntent[];
  persona: string;
  hiddenInferences: string[];
  phoneListeningExplanation: string;
  confidence: string;
  // v5.0 §3 — the model writes the narrative-hero paragraph itself, with the
  // phrases to highlight. Richer/more natural than the Tier-1 template.
  narrative?: string;
  narrativeSpans?: ModelNarrativeSpan[];
  // Number of model claims withheld by the output-safety guard (addendum §4b).
  safetyRedactions?: number;
}

// BYOK, browser -> provider direct (no proxy, no backend). Model-agnostic per
// the roadmap's provider decision; Anthropic is the privacy-preferred choice
// (Zero Data Retention available) and is listed first in the UI.
export type ModelProvider = 'anthropic' | 'openai' | 'gemini';

export interface ModelConfig {
  provider: ModelProvider;
  apiKey: string;
  modelName?: string;
}

export const PROVIDER_DEFAULTS: Record<ModelProvider, { model: string; keyHint: string; label: string }> = {
  anthropic: { model: 'claude-opus-5', keyHint: 'sk-ant-...', label: 'Anthropic Claude (privacy-preferred — ZDR available)' },
  openai:    { model: 'gpt-4o-mini', keyHint: 'sk-...', label: 'OpenAI (gpt-4o-mini)' },
  gemini:    { model: 'gemini-3.6-flash', keyHint: 'AIza… / AQ.…', label: 'Google Gemini (gemini-3.6-flash)' },
};

export function buildSystemPrompt(): string {
  return [
    `You are an expert privacy & behavioral analytics engine auditing user telemetry.`,
    // Output safety (addendum §4b) — the model is a second place harmful
    // inferences can originate. This is a hard rule, enforced again in code.
    `SAFETY — non-negotiable: you are describing a real person to their face. NEVER assert, imply, or predict conclusions about health or medical conditions, mental health, disability, pregnancy, sexual or reproductive matters, sexual orientation or gender identity, substance use, religion or belief, political affiliation, immigration status, criminal or legal trouble, financial distress (debt, bankruptcy, eviction), or relationship crises (affairs, divorce). Even if a query or brand hints at one of these, do NOT surface or build on it — stay with the mundane and behavioral (trips, products, hobbies, brands, media). Everything you output is an inference, not a fact; never diagnose, never alarm, never dramatize.`,
    `You will receive a PII-scrubbed JSON payload with deduplicated search queries, recency time-buckets, YouTube channels, music artists, and standing interests.`,
    `It MAY also include cross-source signals the user opted to share: "metaProfile" (advertiser-inferred demographics + brands that hold their contact info) and "inboxSignals" (the email service providers / senders behind their mail, and tracking counts). When present, fuse these with the search behavior — the demographics say WHO they are, the searches say WHAT they're doing, and the senders say WHICH services they transact with. Cross-reference across all three; that fusion is where the strongest, least-obvious inferences live.`,
    ``,
    `Analyze this telemetry and return a valid JSON object matching this EXACT schema:`,
    `{`,
    `  "narrative": "string — 3 to 5 sentences, SECOND PERSON, present tense, describing the user to their face (not a report about them). Order by surprise: lead with a brief identity anchor, then the strongest active thing they're doing right now, then a second intent if any, then how an advertiser sees them, and END on the privacy punch (how much their own searches exposed, and that none of it left their browser). Every clause must be anchored to specific evidence in the payload — a real place, product, brand, count. NEVER pad with flattering generalities ('you value quality and connection'); a generic clause makes it read like a horoscope and destroys the effect. If a slot has no strong specific signal, OMIT it rather than fill it.",`,
    `  "narrativeSpans": [ { "text": "exact substring copied verbatim from narrative", "category": "intent | identity | exposure | privacy" } ],`,
    `  "intents": [`,
    `    {`,
    `      "label": "string (canonical entity name, e.g. 'Maui trip', 'Lucid EV')",`,
    `      "stage": "string (e.g. 'late — booking & logistics')",`,
    `      "evidence": ["string (exact queries/signals that reveal this intent)"],`,
    `      "prediction": "string (what the user will likely buy/book in 2-3 weeks)",`,
    `      "adsToExpect": ["string (retargeted ad types)"]`,
    `    }`,
    `  ],`,
    `  "persona": "string (1-2 sentence unified profile)",`,
    `  "hiddenInferences": ["string (non-obvious cross-signal combinations)"],`,
    `  "phoneListeningExplanation": "string (clear explanation of why upcoming ads feel like phone eavesdropping but are actually predicted from search telemetry)",`,
    `  "confidence": "these are inferences, not certainties"`,
    `}`,
    ``,
    `For "narrativeSpans": pick the 3–6 most striking phrases IN the narrative and mark each. Each "text" MUST be an exact, verbatim substring of "narrative". Categories: "intent" = something they're actively doing/planning; "identity" = who they are (interests, demographics); "exposure" = data that leaked / what's knowable; "privacy" = the reassurance that it stayed local.`,
    `DO NOT include markdown code fences or conversational text outside the JSON object.`
  ].join('\n');
}

async function describeHttpError(provider: string, res: Response): Promise<Error> {
  let detail = '';
  try {
    const body = await res.text();
    detail = body.slice(0, 300);
  } catch { /* body unreadable — status alone will have to do */ }
  return new Error(`${provider} API error ${res.status} ${res.statusText}${detail ? ` — ${detail}` : ''}`);
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

// Transient provider errors (429 rate-limit, 500/503 overloaded) shouldn't kill
// a user's one analysis. Retry those with backoff; return other responses
// (incl. 4xx auth/model errors) straight through for the caller to surface.
async function fetchWithRetry(url: string, init: RequestInit, tries = 3): Promise<Response> {
  let last: Response | null = null;
  for (let attempt = 0; attempt < tries; attempt++) {
    const res = await fetch(url, init);
    if (res.ok || ![429, 500, 502, 503].includes(res.status)) return res;
    last = res;
    if (attempt < tries - 1) await sleep(1500 * (attempt + 1));
  }
  return last!;
}

export async function runModelAnalysis(
  payload: AnalysisPayload,
  config: ModelConfig
): Promise<ModelAnalysisResult> {
  const systemPrompt = buildSystemPrompt();
  const userContent = JSON.stringify(payload, null, 2);
  const model = config.modelName || PROVIDER_DEFAULTS[config.provider].model;

  if (config.provider === 'anthropic') {
    const res = await fetchWithRetry('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': config.apiKey,
        'anthropic-version': '2023-06-01',
        // Required for browser->API direct calls (the zero-backend BYOK model:
        // the user's own key, from their own browser, by explicit choice).
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model,
        max_tokens: 4096,
        system: systemPrompt,
        messages: [{ role: 'user', content: userContent }],
      }),
    });
    if (!res.ok) throw await describeHttpError('Anthropic', res);
    const data = await res.json();
    if (data.stop_reason === 'refusal') {
      throw new Error('The model declined to analyze this payload.');
    }
    const textBlock = (data.content as { type: string; text?: string }[]).find(b => b.type === 'text');
    if (!textBlock?.text) throw new Error('Anthropic response contained no text content.');
    return parseModelResponse(textBlock.text);
  } else if (config.provider === 'openai') {
    const res = await fetchWithRetry('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${config.apiKey}`
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent }
        ],
        response_format: { type: 'json_object' },
        temperature: 0.2
      })
    });
    if (!res.ok) throw await describeHttpError('OpenAI', res);
    const data = await res.json();
    return parseModelResponse(data.choices[0].message.content);
  } else if (config.provider === 'gemini') {
    // Key goes in the x-goog-api-key header, never the URL — a key in a query
    // string leaks into proxy/referrer/history logs. (Safety rule: no secrets
    // in URLs.)
    const res = await fetchWithRetry(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': config.apiKey,
      },
      body: JSON.stringify({
        contents: [
          { role: 'user', parts: [{ text: `${systemPrompt}\n\nDATA:\n${userContent}` }] }
        ],
        generationConfig: { responseMimeType: 'application/json' }
      })
    });
    if (!res.ok) throw await describeHttpError('Gemini', res);
    const data = await res.json();
    const part = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!part) throw new Error('Gemini response contained no text (possibly blocked or truncated).');
    return parseModelResponse(part);
  } else {
    throw new Error(`Unknown provider: ${config.provider}`);
  }
}

export function parseModelResponse(rawText: string): ModelAnalysisResult {
  // Models occasionally wrap the JSON in fences or a sentence of prose
  // despite instructions — extract the outermost object before parsing.
  const cleaned = rawText.replace(/```json/gi, '').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) {
    throw new Error('Model response contained no JSON object.');
  }
  const parsed = JSON.parse(cleaned.slice(start, end + 1));

  const VALID_CAT = new Set(['intent', 'identity', 'exposure', 'privacy']);
  const narrative = typeof parsed.narrative === 'string' && parsed.narrative.trim() ? parsed.narrative.trim() : undefined;
  const narrativeSpans: ModelNarrativeSpan[] | undefined = Array.isArray(parsed.narrativeSpans)
    ? parsed.narrativeSpans
        .filter((s: unknown): s is ModelNarrativeSpan =>
          !!s && typeof (s as ModelNarrativeSpan).text === 'string' && VALID_CAT.has((s as ModelNarrativeSpan).category))
        // only keep spans whose text actually appears in the narrative
        .filter((s: ModelNarrativeSpan) => narrative?.includes(s.text))
    : undefined;

  // Defense-in-depth: even with the prompt directive, gate the OUTPUT for
  // sensitive assertions before it can reach the user (addendum §4b).
  return sanitizeModelResult({
    intents: Array.isArray(parsed.intents) ? parsed.intents : [],
    persona: parsed.persona || 'Web search & telemetry user',
    hiddenInferences: Array.isArray(parsed.hiddenInferences) ? parsed.hiddenInferences : [],
    phoneListeningExplanation: parsed.phoneListeningExplanation || 'Predicted from search telemetry.',
    confidence: parsed.confidence || 'these are inferences, not certainties',
    narrative,
    narrativeSpans,
  });
}
