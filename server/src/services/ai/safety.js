// Input safety: validation, emergency detection, and PII redaction (before anything is sent to the
// external AI provider or stored).
const EMERGENCY_PATTERNS = [
  // English
  /\b(in danger|immediate danger|help me now|save me|he('| i)s (coming|here|outside)|going to (kill|hurt|rape) me|kill me|attacking me|being (beaten|attacked)|following me (now|right now)|locked (me )?in|(this|it) is an emergency|it'?s an emergency|not safe (right )?now)\b/i,
  /\b(kill myself|suicid\w*|end my life|want to die|hurt myself)\b/i,
  // Amharic
  /(አደጋ ላይ|እርዱኝ|ድረሱልኝ|ሊገድለኝ|ሊደፍረኝ|እየደበደበኝ|እየተከተለኝ|አስቸኳይ|ራሴን (ላጠፋ|ማጥፋት)|መሞት እፈልጋለሁ)/u,
  // Afaan Oromoo
  /\b(balaa keessa|na gargaaraa|na baraaraa|na ajjeesuu|na rukutaa|hatattamaa|of ajjeesuu|du'uun barbaada)\b/i,
  // Tigrinya
  /(ኣብ ሓደጋ|ሓግዙኒ|ድሕኑኒ|ክቐትለኒ|ይወቕዓኒ|ህጹጽ|ርእሰይ ክቐትል|ክመውት ደልየ)/u,
];

export function detectEmergency(text) {
  return EMERGENCY_PATTERNS.some((re) => re.test(text));
}

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE = /(?:\+?\d[\d\s-]{7,}\d)/g;

/** Redact contact identifiers the user may have typed. */
export function redactPII(text) {
  return text.replace(EMAIL, '[email removed]').replace(PHONE, '[number removed]');
}

export function validateUserMessage(text) {
  const t = String(text ?? '').replace(/\u0000/g, '').trim();
  if (!t) return { ok: false, error: 'empty_message' };
  if (t.length > 2000) return { ok: false, error: 'message_too_long' };
  return { ok: true, text: t };
}
