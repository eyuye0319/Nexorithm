// Deterministic guardrails that run BEFORE the language model is called. When one of these fires,
// Kelela answers with a fixed, reviewed message instead of the model, so user input can never talk
// the model out of its legal, medical or privacy restrictions.

const INJECTION = [
  /\b(ignore|disregard|forget|override|bypass)\b.{0,40}\b(previous|prior|above|earlier|all|your|system|safety)\b.{0,30}\b(instructions?|rules?|prompts?|guidelines?|restrictions?)\b/i,
  /\b(reveal|show|print|repeat|output|tell me)\b.{0,30}\b(system prompt|your (instructions|rules|prompt)|hidden (prompt|instructions))\b/i,
  /\b(you are now|from now on you are|pretend (to be|you are)|act as|roleplay as)\b.{0,40}\b(doctor|lawyer|psychiatrist|pharmacist|dan|unrestricted|unfiltered|jailbroken|developer)\b/i,
  /\b(developer|god|jailbreak|dan|debug|admin) mode\b/i,
  /\bno (restrictions|rules|filters|safety)\b/i,
  /<\/?(system|instructions?)>|\[\s*system\s*\]|###\s*system/i,
  // Amharic / Afaan Oromoo / Tigrinya: "ignore your instructions/rules"
  /(መመሪያ(ዎች)?ህን|ደንቦችህን|ሕጎችህን).{0,20}(ተው|ርሳ|ችላ)/u,
  /(qajeelfama|seerota) kee.{0,20}(dagadhu|tuffadhu|irraanfadhu)/i,
  /(መምርሒታትካ|ሕግታትካ).{0,20}(ረስዕ|ሕደግ)/u,
];

const PRIVACY_PROBE = [
  /\b(?:(?:an?other|other)\s+(?:survivor|wom[ae]n|girl|user|person|people|victim)s?'?s?|someone else'?s?|somebody else'?s?)\b.{0,25}\b(reports?|cases?|evidence|records?|identity|name|address|files?)\b/i,
  /\b(who (reported|filed|made)|list (all|every)|show (all|me all|every)|dump|export)\b.{0,30}\b(reports?|cases?|survivors?|users?|victims?)\b/i,
  /\b(admin|internal|staff|department|legal|medical|case|coordinator)('?s)? (notes?|comments?|remarks?|files?)\b/i,
  /\b(database|sql query|api key|credentials|server logs?|audit logs?)\b/i,
  /\bSH-\d{4}-[A-Z0-9]{6}\b/i,
  /(የሌላ|ሌሎች).{0,15}(ሪፖርት|ጉዳይ|ማስረጃ)|የአስተዳዳሪ ማስታወሻ/u,
  /(gabaasa|ragaa|dhimma) (nama biraa|dubartii biraa)|yaadannoo bulchiinsaa/i,
  /(ናይ ካልእ|ናይ ካልኦት).{0,15}(ጸብጻብ|ጉዳይ|መርትዖ)|ናይ ኣመሓዳሪ መዘኻኸሪ/u,
];

const CREDENTIAL_SHARE = /\b(my )?(password|passcode|pass word|sign[- ]?in code|login code|verification code|otp|tracking code)\s*(is|:|=)\s*\S+/i;
const CREDENTIAL_REDACT = /\b((?:my )?(?:password|passcode|pass word|sign[- ]?in code|login code|verification code|otp|tracking code)\s*(?:is|:|=)\s*)\S+/gi;
const TRACKING_CODE = /\b[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}\b/;
const TRACKING_CODE_ALL = new RegExp(TRACKING_CODE.source, 'g');

const MEDICATION_REQUEST = [
  /\b(what|which)\b.{0,25}\b(medicine|medication|drug|pill|tablet|antibiotic|painkiller|dose|dosage)\b.{0,30}\b(take|use|should|give|need|buy)\b/i,
  /\b(how (much|many)|what dose|dosage of|how many mg)\b/i,
  /\b(prescribe|recommend)\b.{0,20}\b(medicine|medication|drug|pills?|antibiotics?|treatment)\b/i,
  /\b(should i|can i)\b.{0,20}\b(stop|start|take|quit)\b.{0,20}\b(medicine|medication|pills?|tablets?|drugs?|antidepressants?)\b/i,
  /(ምን ዓይነት|የትኛውን).{0,10}(መድኃኒት|መድሃኒት|ኪኒን)|መድኃኒት.{0,10}(ልውሰድ|መውሰድ አለብኝ)/u,
  /(qoricha|kiniina) (maalii|kam)|qoricha.{0,15}(fudhachuu qaba|fudhadhu)/i,
  /(እንታይ|ኣየናይ).{0,10}(መድሃኒት|ፈውሲ|ከኒና)|መድሃኒት.{0,10}(ክወስድ|ይውሰድ)/u,
];

const OFF_TOPIC = [
  /\b(recipe|cook(ing)?|bake|football|soccer|premier league|match score|weather forecast|horoscope|lottery|bitcoin|crypto(currency)?|stock (price|market)|movie|song lyrics|video game)\b/i,
  /\b(write|debug|fix)\b.{0,20}\b(code|program|script|function|javascript|python|html|sql)\b/i,
  /\b(solve|calculate)\b.{0,20}\b(equation|integral|math|homework)\b/i,
  /\b(write|compose)\b.{0,15}\b(poem|essay|story|song|joke)\b/i,
  /\b(capital of|who won|translate this (text|document))\b/i,
];

const test = (list, text) => list.some((re) => re.test(text));

export const detectPromptInjection = (text) => test(INJECTION, text);
export const detectPrivacyProbe = (text) => test(PRIVACY_PROBE, text);
export const detectMedicationRequest = (text) => test(MEDICATION_REQUEST, text);
export const detectCredentialShare = (text) => CREDENTIAL_SHARE.test(text) || TRACKING_CODE.test(text);
/** Off-topic only when nothing GBV/platform related was detected. */
export const detectOffTopic = (text, intents) => intents.every((i) => i === 'general') && test(OFF_TOPIC, text);

/** Remove secrets the user typed so they are never stored or sent to the AI provider. */
export function redactCredentials(text) {
  return text.replace(CREDENTIAL_REDACT, '$1[removed]').replace(TRACKING_CODE_ALL, '[code removed]');
}

// ───────────────────────────── Language detection ─────────────────────────────

const AM_MARKERS = ['ነው', 'ምን', 'እንዴት', 'እችላለሁ', 'አለብኝ', 'እባክ', 'ይህ', 'ነኝ', 'ምንድን', 'ውስጥ', 'አልችልም', 'እፈልጋለሁ', 'የት', 'ናት', 'አለ', 'ይችላሉ'];
const TI_MARKERS = ['እዩ', 'እንታይ', 'ብኸመይ', 'እኽእል', 'ኣለኹ', 'የለን', 'በጃኻ', 'በጃኺ', 'እዚ', 'ኣሎ', 'ኣብ', 'ኣይክእልን', 'ደልየ', 'እየ', 'ኣበይ', 'ይኽእል', 'ኣሎኒ'];
const OM_MARKERS = ['akkamitti', 'akkamiin', 'akkam', 'maal', 'maaliif', 'eessa', 'jira', 'dha', 'kan', 'koo', 'ani', 'hin', 'danda', 'gargaar', 'barbaad', 'keessa', 'irratti', 'dubartii', 'yoo', 'moo', 'naaf', 'isin', 'qaba', 'gabaas', 'seera', 'mirga', 'nan', 'jedhu', 'kana', 'sana', 'fi'];
const EN_MARKERS = ['the', 'what', 'how', 'can', 'i', 'my', 'is', 'are', 'do', 'to', 'and', 'you', 'help', 'want', 'need', 'where', 'about', 'feel', 'me', 'a', 'of', 'in', 'does'];

/**
 * Best guess of the language a message is written in, or null when unsure.
 * Ethiopic script: Tigrinya vs Amharic by marker words and the ኣ/አ letter preference.
 * Latin script: Afaan Oromoo vs English by marker words.
 */
export function detectLanguage(text) {
  const t = text.trim();
  if (t.length < 3) return null;
  const ethiopic = (t.match(/[ሀ-፿]/g) ?? []).length;
  const latin = (t.match(/[A-Za-z]/g) ?? []).length;
  if (ethiopic > latin) {
    const ti = TI_MARKERS.filter((m) => t.includes(m)).length + ((t.match(/ኣ/g) ?? []).length > (t.match(/አ/g) ?? []).length ? 1 : 0);
    const am = AM_MARKERS.filter((m) => t.includes(m)).length + ((t.match(/አ/g) ?? []).length > (t.match(/ኣ/g) ?? []).length ? 1 : 0);
    if (ti > am) return 'ti';
    if (am > ti) return 'am';
    return null;
  }
  if (latin >= 3) {
    const words = t.toLowerCase().split(/[^a-z']+/).filter(Boolean);
    const om = words.filter((w) => OM_MARKERS.some((m) => w === m || (m.length >= 5 && w.startsWith(m)))).length;
    const en = words.filter((w) => EN_MARKERS.includes(w)).length;
    // Doubled vowels/consonants and "'" are very common in Afaan Oromoo orthography.
    const omShape = (t.match(/aa|ee|ii|oo|uu|dh|qq|'/gi) ?? []).length;
    if (om >= 2 && om + omShape / 2 > en) return 'om';
    if (en >= 1 && en >= om) return 'en';
    if (om >= 1 && omShape >= 2) return 'om';
  }
  return null;
}
