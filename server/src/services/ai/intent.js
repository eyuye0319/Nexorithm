// Lightweight multilingual intent detection (keyword based) used to drive retrieval.
// Ethiopic-script and Afaan Oromoo keyword lists should be reviewed by native speakers.
const INTENTS = {
  legal: ['law', 'legal', 'lawyer', 'court', 'police', 'justice', 'rights', 'prosecut', 'charge', 'ሕግ', 'ህግ', 'ጠበቃ', 'ፍርድ ቤት', 'ፖሊስ', 'መብት', 'seera', 'abukaatoo', 'mana murtii', 'poolisii', 'mirga', 'ሕጊ', 'ጠበቓ', 'ቤት ፍርዲ', 'መሰል'],
  healthcare: ['doctor', 'hospital', 'medical', 'health', 'injur', 'pregnan', 'hiv', 'clinic', 'pep', 'contracep', 'nurse', 'ሐኪም', 'ሀኪም', 'ሆስፒታል', 'ጤና', 'ጉዳት', 'እርግዝና', 'doktora', 'hospitaala', 'fayyaa', 'miidhaa qaamaa', 'ulfa', 'ሓኪም', 'ጥዕና', 'ማህሰይቲ', 'ጥንሲ'],
  psychological: ['counsel', 'therap', 'psycholog', 'trauma', 'stress', 'depress', 'anxi', 'sad', 'afraid', 'scared', 'sleep', 'mental', 'nightmare', 'emotion', 'lonely', 'alone', 'ashamed', 'shame', 'worr', 'panic', 'crying', 'grounding', 'wellbeing', 'well-being', 'cope', 'coping', 'ስሜት', 'ብቸኝነት', 'ሀፍረት', 'miira', 'kophummaa', 'qaanii', 'ስምዒት', 'ሕፍረት', 'ምክር', 'ሥነ ልቦና', 'ስነ ልቦና', 'ጭንቀት', 'ድብርት', 'ፍርሃት', 'gorsa', 'xiinsammuu', 'dhiphina', 'sodaa', 'ምኽሪ', 'ስነ-ኣእምሮ', 'ፍርሒ'],
  reporting: ['report', 'submit', 'reference', 'track', 'anonymous', 'evidence', 'complain', 'ሪፖርት', 'ማመልከት', 'ማስረጃ', 'ስም ሳይገለጽ', 'ክትትል', 'gabaas', 'ragaa', 'maqaa malee', 'ጸብጻብ', 'ምሕባር', 'መርትዖ'],
  online_safety: ['online', 'facebook', 'telegram', 'tiktok', 'instagram', 'whatsapp', 'photo', 'picture', 'image', 'blackmail', 'hacked', 'social media', 'screenshot', 'fake account', 'ኦንላይን', 'ፌስቡክ', 'ቴሌግራም', 'ፎቶ', 'ምስል', 'toora interneetii', 'suuraa', 'fakkii', 'ምስሊ'],
  gbv_basics: ['what is gbv', 'gender-based', 'gender based', 'violence', 'harass', 'abuse', 'consent', 'ጾታዊ ጥቃት', 'ጥቃት', 'ትንኮሳ', 'miidhaa saala', 'jeequmsa', 'dararaa', 'ጾታዊ ዓመጽ', 'ዓመጽ', 'ምትንካፍ'],
  support_directory: ['where', 'center', 'centre', 'near', 'address', 'phone', 'number', 'contact', 'one-stop', 'one stop', 'office', 'hours', 'የት', 'ማዕከል', 'ስልክ', 'አድራሻ', 'eessa', 'giddu', 'bilbil', 'teessoo', 'ኣበይ', 'ማእከል', 'ቁጽሪ', 'ኣድራሻ'],
  app_help: ['account', 'login', 'log in', 'sign in', 'password', 'dashboard', 'how to use', 'how do i use', 'use kelela', 'kelela', 'app', 'register', 'language', 'መለያ', 'የይለፍ ቃል', 'herrega', 'jecha icciitii', 'ሕሳብ', 'ቃል ምሕላፍ'],
  safety: ['safe', 'safety plan', 'leave', 'escape', 'protect', 'shelter', 'ደህንነት', 'ጥበቃ', 'መጠለያ', 'nageenya', 'eegumsa', 'ድሕንነት', 'ሓለዋ'],
};

export function detectIntents(text) {
  const t = text.toLowerCase();
  const scores = Object.entries(INTENTS)
    .map(([intent, kws]) => [intent, kws.reduce((n, k) => n + (t.includes(k) ? 1 : 0), 0)])
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([i]) => i);
  return scores.length ? scores : ['general'];
}

export const INTENT_TO_CATEGORY = {
  legal: ['LEGAL', 'ONE_STOP'],
  healthcare: ['HEALTHCARE', 'ONE_STOP'],
  psychological: ['PSYCHOLOGICAL', 'ONE_STOP'],
  safety: ['PROTECTION', 'SHELTER', 'EMERGENCY'],
  emergency: ['EMERGENCY', 'PROTECTION', 'ONE_STOP'],
  support_directory: ['ONE_STOP', 'LEGAL', 'HEALTHCARE', 'PSYCHOLOGICAL', 'PROTECTION'],
};
