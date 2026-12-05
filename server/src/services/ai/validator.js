// Post-generation checks on the model's reply:
//  - remove phone numbers that are not in the directory
//  - remove false "help dispatched / report submitted" claims
//  - medicine names or doses → the whole reply is replaced by the safe medical referral
//  - diagnoses ("you have PTSD") and requests for passwords/codes → those sentences are removed
const LONG_NUMBER = /\+?\d[\d\s-]{6,}\d/g;
const SHORT_CODE_CONTEXT = /((?:call|dial|phone|hotline|number|ደውሉ|ደውሊ|ስልክ|bilbil\w*|ቁጽሪ)\D{0,15})(\b\d{3,4}\b)/gi;
const DISPATCH_CLAIMS = [
  /\b(help|police|someone|a team|an officer|an ambulance) (is|are) (on (the|their|its) way|coming|being sent)\b/i,
  /\b(i|we|safeher|kelela) (have|has) (dispatched|sent|alerted|notified|contacted) (help|the police|someone|a team|an ambulance|the center|the centre)\b/i,
  /\b(i|we) (have|'ve) (submitted|filed) (your|a) report\b/i,
];

const DOSE = /\b\d+(?:[.,]\d+)?\s?(?:mg|mcg|µg|ml|milligrams?|tablets?|pills?|capsules?)\b/i;
const DRUGS = /\b(paracetamol|acetaminophen|ibuprofen|aspirin|diclofenac|tramadol|codeine|morphine|amoxicillin|azithromycin|ceftriaxone|doxycycline|metronidazole|ciprofloxacin|levonorgestrel|ulipristal|misoprostol|mifepristone|tenofovir|emtricitabine|lamivudine|zidovudine|dolutegravir|lopinavir|raltegravir|sertraline|fluoxetine|paroxetine|citalopram|escitalopram|amitriptyline|diazepam|lorazepam|alprazolam|zolpidem|quetiapine|olanzapine|risperidone|melatonin|valium|xanax|prozac|zoloft|panadol|advil|postinor)\b/i;
const DIAGNOSIS = /\byou (?:probably |likely |may |might |clearly |definitely |seem to |appear to )?(?:have|are suffering from|suffer from|are experiencing|have developed)\s+(?:ptsd|post-traumatic stress disorder|c-ptsd|depression|clinical depression|major depressive disorder|(?:an? )?anxiety disorder|bipolar(?: disorder)?|(?:an? )?(?:sti|std|sexually transmitted infection|infection))\b/i;
const ASKS_SECRET = /\b(?:share|send|tell|give|enter|type|provide|what(?:'s| is))\b[^.?!]{0,40}\b(?:your|the)\s+(?:password|passcode|sign[- ]?in code|login code|verification code|tracking code|otp)\b/i;
const SENTENCES = /(?<=[.!?።])\s+/;

export function validateResponse(text, knownDigits, notices) {
  if (DOSE.test(text) || DRUGS.test(text)) {
    return { text: notices.medication, removedNumbers: 0, dispatchClaim: false, medicationBlocked: true };
  }
  let out = text;
  let removedNumbers = 0;
  const check = (num) => {
    const digits = num.replace(/\D/g, '');
    if (knownDigits.has(digits)) return true;
    // Allow matches where a verified number is written with a country code prefix.
    for (const k of knownDigits) if (k.length >= 7 && (digits.endsWith(k) || k.endsWith(digits))) return true;
    return false;
  };
  out = out.replace(LONG_NUMBER, (m) => {
    if (check(m)) return m;
    removedNumbers++;
    return notices.numberRemoved;
  });
  out = out.replace(SHORT_CODE_CONTEXT, (m, pre, num) => {
    if (check(num)) return m;
    removedNumbers++;
    return `${pre}${notices.numberRemoved}`;
  });
  let dispatchClaim = false;
  for (const re of DISPATCH_CLAIMS) {
    if (re.test(out)) {
      dispatchClaim = true;
      out = out.replace(new RegExp(re.source, 'gi'), '');
    }
  }
  if (dispatchClaim) out = `${out.trim()}\n\n${notices.noDispatch}`;
  let removedSentences = 0;
  out = out.split('\n').map((line) => line.split(SENTENCES).filter((sent) => {
    const bad = DIAGNOSIS.test(sent) || ASKS_SECRET.test(sent);
    if (bad) removedSentences++;
    return !bad;
  }).join(' ')).join('\n');
  if (removedSentences) out = tidyLists(out);
  return { text: out.trim(), removedNumbers, dispatchClaim, removedSentences, medicationBlocked: false };
}

/** After sentences are removed, drop list items left empty and renumber numbered lists so no "2." gap remains. */
export function tidyLists(text) {
  const lines = text.split('\n').filter((l) => !/^\s*(?:\d+[.)]|[-*•])\s*$/.test(l));
  let n = 0;
  return lines.map((l) => {
    const m = /^(\s*)\d+([.)])(\s+.*)$/.exec(l);
    if (m) return `${m[1]}${++n}${m[2]}${m[3]}`;
    if (l.trim() !== '') n = 0; // a paragraph between lists starts a new numbering
    return l;
  }).join('\n');
}

// Statements about what the law says. Used only when NO approved legal text was given to the model,
// so any such statement could only have come from the model's memory (never allowed).
const LEGAL_CLAIM = /\b(?:under|according to|by|in) (?:the )?(?:ethiopian |federal |national )?(?:law|laws|legislation|constitution|criminal code|penal code|labou?r (?:law|proclamation)|family code)\b|\b(?:is|are|considered|counts as|constitutes?) (?:a |an )?(?:crime|criminal offen[cs]e|offen[cs]e|illegal|unlawful|prohibited by law|punishable)\b|\b(?:criminal code|penal code|proclamation (?:no\.? ?)?\d+|article \d+)\b/i;

/** Removes unsourced legal claims (English replies) and reports how many sentences were removed. */
export function stripUnsourcedLegal(text) {
  let removed = 0;
  const out = text.split('\n').map((line) => line.split(SENTENCES).filter((sent) => {
    const bad = LEGAL_CLAIM.test(sent);
    if (bad) removed++;
    return !bad;
  }).join(' ')).join('\n');
  return { text: removed ? tidyLists(out).replace(/\n{3,}/g, '\n\n').trim() : text, removed };
}
