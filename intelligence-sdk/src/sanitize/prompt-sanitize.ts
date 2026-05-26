/** Known prompt-injection patterns — block before LLM (Gate 1). */
const INJECTION_PATTERNS: RegExp[] = [
  /\bignore (all )?(previous|prior) instructions\b/i,
  /\bsystem prompt\b/i,
  /\byou are now\b/i,
  /\bDAN\b.*\bjailbreak\b/i,
  /<\|im_start\|>/i,
  /\[\[SYSTEM\]\]/i,
];

export interface SanitizeResult {
  text: string;
  blocked: boolean;
  matchedPattern?: string;
}

export function sanitizeStrategyText(raw: string): SanitizeResult {
  const trimmed = raw.trim();
  for (const re of INJECTION_PATTERNS) {
    if (re.test(trimmed)) {
      return { text: "", blocked: true, matchedPattern: re.source };
    }
  }
  return { text: trimmed, blocked: false };
}
