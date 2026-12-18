import type { DeduplicatedQuestion } from "./questionDeduplicator.ts";
import type { DetectedLanguage, ItemCategory } from "./schema.ts";

export const WB_START = "(?<![\\p{L}\\p{M}\\p{N}_])";
export const WB_END = "(?![\\p{L}\\p{M}\\p{N}_])";

export const LANGUAGE_LABELS: Record<DetectedLanguage, string> = {
  en: "English",
  ta: "Tamil / Tanglish",
  hi: "Hindi / Hinglish",
  mixed: "Mixed language",
};

const TAMIL_SCRIPT_RE = /[\u0B80-\u0BFF]/;
const DEVANAGARI_SCRIPT_RE = /[\u0900-\u097F]/;

const TANGLISH_MARKERS = new Set([
  "venum",
  "vaenum",
  "vendum",
  "mudikanum",
  "mudiyum",
  "seekiram",
  "seekirama",
  "sikkiram",
  "sikkirama",
  "romba",
  "konjam",
  "nalla",
  "kammi",
  "kammiya",
  "oru",
  "pannanum",
  "panna",
  "pannunga",
  "sollunga",
  "podhum",
  "evlo",
  "kudunga",
  "irukku",
  "thaan",
  "eppo",
  "enna",
  "illa",
  "illai",
  "thevai",
  "selavu",
  "naal",
  "varam",
  "pakkam",
  "malivu",
  "kuraivu",
]);

const HINGLISH_MARKERS = new Set([
  "jaldi",
  "jald",
  "chahiye",
  "chahie",
  "chaahiye",
  "bahut",
  "bohot",
  "thoda",
  "thodi",
  "thode",
  "accha",
  "acchi",
  "acche",
  "achha",
  "achhi",
  "achhe",
  "acha",
  "achi",
  "sasta",
  "sasti",
  "saste",
  "bada",
  "badi",
  "chhota",
  "chhoti",
  "chhote",
  "mujhe",
  "humko",
  "hamein",
  "humein",
  "kitna",
  "kitne",
  "banao",
  "banwana",
  "karna",
  "karo",
  "karwana",
  "hai",
  "hain",
  "nahi",
  "nahin",
  "kam",
  "kum",
  "paisa",
  "paise",
  "samay",
  "kaam",
  "aur",
  "ek",
  "rupay",
  "rupaye",
  "batao",
  "hamara",
  "meri",
  "mera",
]);

/**
 * Normalises Tamil digits (௦-௯, U+0BE6..U+0BEF) and Devanagari digits
 * (०-९, U+0966..U+096F) to ASCII 0-9 while keeping exact 1:1 string length
 * so all character offsets remain valid against the original string.
 */
export function normalizeIndicDigits(text: string): string {
  if (!/[\u0966-\u096F\u0BE6-\u0BEF]/.test(text)) {
    return text;
  }
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0x0966 && code <= 0x096f) {
      out += String.fromCharCode(48 + (code - 0x0966));
    } else if (code >= 0x0be6 && code <= 0x0bef) {
      out += String.fromCharCode(48 + (code - 0x0be6));
    } else {
      out += text[i];
    }
  }
  return out;
}

export function detectLanguage(text: string): DetectedLanguage {
  if (!text || typeof text !== "string" || !text.trim()) {
    return "en";
  }

  let hasTamil = TAMIL_SCRIPT_RE.test(text);
  let hasHindi = DEVANAGARI_SCRIPT_RE.test(text);

  const latinWords = text.toLowerCase().match(/[a-z]+/g) ?? [];
  for (const word of latinWords) {
    if (TANGLISH_MARKERS.has(word)) {
      hasTamil = true;
    }
    if (HINGLISH_MARKERS.has(word)) {
      hasHindi = true;
    }
    if (hasTamil && hasHindi) {
      return "mixed";
    }
  }

  if (hasTamil && hasHindi) return "mixed";
  if (hasTamil) return "ta";
  if (hasHindi) return "hi";
  return "en";
}

const INTENT_TRANSLATIONS: Record<"ta" | "hi", Record<string, string>> = {
  ta: {
    budget: "இந்தத் திட்டத்திற்கான உங்கள் அங்கீகரிக்கப்பட்ட பட்ஜெட் வரம்பு என்ன?",
    timeline:
      "இந்தத் திட்டத்தை எப்போது தொடங்க அல்லது முடிக்க வேண்டும் (சரியான தேதி)?",
    revisions:
      "இந்தப் பணியில் எத்தனை சுற்று திருத்தங்கள் (revisions) சேர்க்கப்பட வேண்டும்?",
    style_references:
      "நீங்கள் விரும்பும் வடிவமைப்புப் பாணியைக் காட்டும் 2–3 மாதிரி இணையதளங்கள் அல்லது இணைப்புகளைப் பகிர முடியுமா?",
    approval_signoff:
      "இறுதி ஒப்புதலை யார் வழங்குவார்கள், வேலை நிறைவடைந்ததாக எதை வைத்து உறுதி செய்வது?",
    domain_hosting:
      "உங்களிடம் ஏற்கனவே டொமைன் மற்றும் ஹோஸ்டிங் உள்ளதா, அல்லது எந்த தளத்தை விரும்புகிறீர்கள்?",
    content_provider:
      "உரை (copy) மற்றும் புகைப்படங்களை நீங்களே வழங்குவீர்களா, அல்லது நாங்கள் தயார் செய்ய வேண்டுமா?",
    open_ended_scope:
      "முதல் கட்டத்தில் என்னென்ன அம்சங்கள் மற்றும் பக்கங்கள் கண்டிப்பாக இடம்பெற வேண்டும்?",
    unquantified_count:
      "சரியாக எத்தனை பக்கங்கள் அல்லது உருப்படிகள் தேவைப்படுகின்றன?",
    platform_target:
      "முதல் பதிப்பு எந்த தளங்களில் (iOS, Android, Web) இயங்க வேண்டும்?",
  },
  hi: {
    budget: "इस प्रोजेक्ट के लिए आपका स्वीकृत बजट कितना है?",
    timeline:
      "आप इस प्रोजेक्ट को किस तय तारीख तक लॉन्च या पूरा करना चाहते हैं?",
    revisions:
      "इस स्कोप में कितने राउंड बदलाव (revisions) शामिल होने चाहिए?",
    style_references:
      "क्या आप अपनी पसंद की स्टाइल दिखाने वाले 2–3 उदाहरण या वेबसाइट लिंक साझा कर सकते हैं?",
    approval_signoff:
      "अंतिम मंजूरी कौन देगा और काम पूरा मानने की क्या शर्तें होंगी?",
    domain_hosting:
      "क्या आपके पास पहले से डोमेन और होस्टिंग है, या आपको किस प्लेटफॉर्म की पसंद है?",
    content_provider:
      "क्या आप सभी टेक्स्ट और फ़ोटो खुद देंगे, या कॉपीराइटिंग और इमेज हमें शामिल करनी चाहिए?",
    open_ended_scope:
      "शुरुआती स्कोप में कौन-कौन से फीचर्स और डिलीवरेबल्स पक्के तौर पर शामिल होने चाहिए?",
    unquantified_count: "आपको ठीक कितने पेज या आइटम चाहिए?",
    platform_target:
      "पहला वर्ज़न किन प्लेटफॉर्म (iOS, Android, Web) पर चलना चाहिए?",
  },
};

const LEXICON_QUOTE_TRANSLATIONS: Record<
  string,
  { ta: string; hi: string }
> = {
  seekiram: {
    ta: "நீங்கள் \"seekiram\" என்று குறிப்பிட்டுள்ளீர்கள் — சரியான வெளியீட்டு தேதி அல்லது கால அவகாசம் என்ன?",
    hi: "आपने \"seekiram\" लिखा है — काम पूरा करने की सही तारीख क्या है?",
  },
  seekirama: {
    ta: "நீங்கள் \"seekirama\" என்று குறிப்பிட்டுள்ளீர்கள் — சரியான வெளியீட்டு தேதி என்ன?",
    hi: "सही डिलीवरी तारीख क्या होगी?",
  },
  sikkiram: {
    ta: "நீங்கள் \"sikkiram\" என்று குறிப்பிட்டுள்ளீர்கள் — சரியான வெளியீட்டு தேதி அல்லது கால அவகாசம் என்ன?",
    hi: "काम पूरा करने की सही तारीख क्या है?",
  },
  "சீக்கிரம்": {
    ta: "நீங்கள் \"சீக்கிரம்\" என்று குறிப்பிட்டுள்ளீர்கள் — சரியான வெளியீட்டு தேதி அல்லது கால அவகாசம் என்ன?",
    hi: "काम पूरा करने की सही तारीख क्या है?",
  },
  "விரைவில்": {
    ta: "நீங்கள் \"விரைவில்\" என்று குறிப்பிட்டுள்ளீர்கள் — சரியான தேதி அல்லது வாரம் எது?",
    hi: "डिलीवरी के लिए सही तारीख या सप्ताह कौन-सा है?",
  },
  jaldi: {
    ta: "சரியான வெளியீட்டு தேதி அல்லது கால அவகாசம் என்ன?",
    hi: "आपने \"jaldi\" लिखा है — पहली डिलीवरी और फाइनल लॉन्च की सही तारीख क्या है?",
  },
  "जल्दी": {
    ta: "சரியான வெளியீட்டு தேதி அல்லது கால அவகாசம் என்ன?",
    hi: "आपने \"जल्दी\" लिखा है — प्रोजेक्ट पूरा करने की सही तारीख क्या है?",
  },
  romba: {
    ta: "நீங்கள் \"romba\" என்று குறிப்பிட்டுள்ளீர்கள் — எந்த அம்சங்கள் அல்லது அளவுகோல்களை சரியாகப் பூர்த்தி செய்ய வேண்டும்?",
    hi: "आपने \"romba\" लिखा है — कौन-सी मुख्य ज़रूरतें सबसे ज़्यादा महत्वपूर्ण हैं?",
  },
  "ரொம்ப": {
    ta: "நீங்கள் \"ரொம்ப\" என்று குறிப்பிட்டுள்ளீர்கள் — எந்த அம்சங்கள் அல்லது அளவுகளைச் சரியாகத் திட்டமிட வேண்டும்?",
    hi: "कौन-सी मुख्य ज़रूरतें और प्राथमिकताएँ तय करनी हैं?",
  },
  bahut: {
    ta: "நீங்கள் எதை மிகவும் முக்கியமாகக் கருதுகிறீர்கள் என்பதைத் தெளிவுபடுத்த முடியுமா?",
    hi: "आपने \"bahut\" लिखा है — कृपया स्पष्ट करें कि कितनी मात्रा या कौन-से फीचर्स सबसे ज़रूरी हैं?",
  },
  "बहुत": {
    ta: "தயவுசெய்து சரியான அளவு மற்றும் முன்னுரிமைகளைத் தெளிவுபடுத்தவும்.",
    hi: "आपने \"बहुत\" लिखा है — कृपया सटीक संख्या या मुख्य ज़रूरतें स्पष्ट करें।",
  },
  konjam: {
    ta: "நீங்கள் \"konjam\" என்று குறிப்பிட்டுள்ளீர்கள் — சரியான எண்ணிக்கை அல்லது அளவு என்ன?",
    hi: "आपने \"konjam\" लिखा है — ठीक कितनी संख्या या मात्रा चाहिए?",
  },
  "கொஞ்சம்": {
    ta: "நீங்கள் \"கொஞ்சம்\" என்று குறிப்பிட்டுள்ளீர்கள் — சரியாக எத்தனை அல்லது எவ்வளவு தேவை?",
    hi: "ठीक कितनी मात्रा या संख्या की आवश्यकता है?",
  },
  thoda: {
    ta: "சரியான எண்ணிக்கை அல்லது அளவு என்ன?",
    hi: "आपने \"thoda\" लिखा है — ठीक कितनी संख्या, समय या बजट की बात हो रही है?",
  },
  "थोड़ा": {
    ta: "சரியான எண்ணிக்கை அல்லது அளவு என்ன?",
    hi: "आपने \"थोड़ा\" लिखा है — कृपया सटीक संख्या या सीमा बताएं।",
  },
  nalla: {
    ta: "நீங்கள் \"nalla\" என்று குறிப்பிட்டுள்ளீர்கள் — உங்களுக்குப் பிடித்த 2–3 மாதிரி உதாரணங்களைப் பகிர முடியுமா?",
    hi: "आपने \"nalla\" लिखा है — कृपया 2–3 पसंद के उदाहरण साझा करें।",
  },
  "நல்ல": {
    ta: "நீங்கள் \"நல்ல\" என்று குறிப்பிட்டுள்ளீர்கள் — எந்த மாதிரியான தரம் அல்லது வடிவமைப்பு உதாரணத்தை எதிர்பார்க்கிறீர்கள்?",
    hi: "आप किस तरह की गुणवत्ता या डिज़ाइन उदाहरण की उम्मीद कर रहे हैं?",
  },
  accha: {
    ta: "நீங்கள் எதிர்பார்க்கும் வடிவமைப்புக்கு 2–3 உதாரண இணைப்புகளைப் பகிர முடியுமா?",
    hi: "आपने \"accha\" लिखा है — कृपया 2–3 रेफरेंस उदाहरण या डिज़ाइन लिंक साझा करें।",
  },
  "अच्छा": {
    ta: "நீங்கள் எதிர்பார்க்கும் வடிவமைப்புக்கு 2–3 உதாரண இணைப்புகளைப் பகிர முடியுமா?",
    hi: "आपने \"अच्छा\" लिखा है — आपको किस तरह का डिज़ाइन पसंद है, 2–3 उदाहरण भेज सकते हैं?",
  },
  kammi: {
    ta: "நீங்கள் \"kammi\" என்று குறிப்பிட்டுள்ளீர்கள் — இந்தத் திட்டத்திற்கான உங்கள் சரியான பட்ஜெட் வரம்பு என்ன?",
    hi: "आपने \"kammi\" लिखा है — आपका वास्तविक बजट कितना है?",
  },
  "குறைவு": {
    ta: "நீங்கள் \"குறைவு\" என்று குறிப்பிட்டுள்ளீர்கள் — நீங்கள் திட்டமிட்டுள்ள சரியான பட்ஜெட் வரம்பு என்ன?",
    hi: "आपका तय बजट कितना है?",
  },
  "கம்மி": {
    ta: "நீங்கள் \"கம்மி\" என்று குறிப்பிட்டுள்ளீர்கள் — உங்கள் சரியான பட்ஜெட் வரம்பு என்ன?",
    hi: "आपका तय बजट कितना है?",
  },
  sasta: {
    ta: "உங்கள் சரியான பட்ஜெட் வரம்பு என்ன?",
    hi: "आपने \"sasta\" लिखा है — इस काम के लिए आपका सही बजट कितना है?",
  },
  "सस्ता": {
    ta: "உங்கள் சரியான பட்ஜெட் வரம்பு என்ன?",
    hi: "आपने \"सस्ता\" लिखा है — इस प्रोजेक्ट के लिए आपका तय बजट क्या है?",
  },
  "மலிவு": {
    ta: "நீங்கள் \"மலிவு\" என்று குறிப்பிட்டுள்ளீர்கள் — நீங்கள் ஒதுக்கியுள்ள சரியான பட்ஜெட் வரம்பு என்ன?",
    hi: "इस काम के लिए आपका तय बजट कितना है?",
  },
  "சிம்பிள்": {
    ta: "நீங்கள் \"சிம்பிள்\" என்று குறிப்பிட்டுள்ளீர்கள் — முதல் பதிப்பில் என்னென்ன பக்கங்கள் மற்றும் அம்சங்கள் கட்டாயம் இருக்க வேண்டும்?",
    hi: "शुरुआती वर्ज़न में कौन-से मुख्य पेज और फीचर्स शामिल करने हैं?",
  },
  simple: {
    ta: "முதல் பதிப்பில் என்னென்ன பக்கங்கள் மற்றும் அம்சங்கள் கட்டாயம் இடம்பெற வேண்டும்?",
    hi: "सिंपल वर्ज़न में कौन-कौन से मुख्य पेज और फीचर्स शामिल होंगे?",
  },
  kam: {
    ta: "உங்கள் சரியான பட்ஜெட் அல்லது அளவு வரம்பு என்ன?",
    hi: "आपने \"kam\" लिखा है — कृपया आपका सटीक बजट या संख्या बताएं।",
  },
  "कम": {
    ta: "உங்கள் சரியான பட்ஜெட் அல்லது அளவு வரம்பு என்ன?",
    hi: "आपने \"कम\" लिखा है — कृपया आपका सही बजट या सटीक संख्या बताएं।",
  },
};

const CATEGORY_FALLBACK_TRANSLATIONS: Record<
  "ta" | "hi",
  Record<ItemCategory, string>
> = {
  ta: {
    deliverable: "நீங்கள் எதிர்பார்க்கும் சரியான வெளியீடு (deliverable) மற்றும் அதன் வடிவம் என்ன?",
    feature: "எந்தெந்த குறிப்பிட்ட அம்சங்கள் (features) கண்டிப்பாகச் சேர்க்கப்பட வேண்டும்?",
    constraint: "தொழில்நுட்பம் அல்லது தளம் சார்ந்த முக்கிய கட்டுப்பாடுகள் ஏதேனும் உள்ளதா?",
    date: "இந்தப் பணிக்கான சரியான வெளியீட்டு தேதி அல்லது கால அவகாசம் என்ன?",
    responsibility: "உரை, புகைப்படங்கள் மற்றும் சொத்துகளை யார் வழங்குவார்கள், எப்போது கிடைக்கும்?",
    budget: "இந்தத் திட்டத்திற்கான உங்கள் அங்கீகரிக்கப்பட்ட பட்ஜெட் வரம்பு என்ன?",
    scope: "முதல் கட்டப் பணியில் சரியாக என்னென்ன உருப்படிகள் மற்றும் எண்ணிக்கை சேர்க்கப்பட வேண்டும்?",
    style: "வடிவமைப்புப் பாணியை உறுதி செய்ய 2–3 மாதிரி இணைப்புகளைப் பகிர முடியுமா?",
    other: "இந்தத் தேவையைத் தெளிவாக உறுதிப்படுத்த கூடுதல் விவரங்களைப் பகிர முடியுமா?",
  },
  hi: {
    deliverable: "आपको ठीक कौन-सा डिलीवरेबल और किस फॉर्मेट में चाहिए?",
    feature: "इसमें कौन-कौन से मुख्य फीचर्स पक्के तौर पर शामिल करने हैं?",
    constraint: "क्या कोई तकनीकी या प्लेटफॉर्म से जुड़ी खास शर्तें हैं?",
    date: "इस काम की सही डिलीवरी या लॉन्च तारीख क्या है?",
    responsibility: "टेक्स्ट, फ़ोटो और ज़रूरी फाइलें कौन देगा और कब तक मिलेंगी?",
    budget: "इस प्रोजेक्ट के लिए आपका स्वीकृत बजट कितना है?",
    scope: "पहले चरण के स्कोप में ठीक कौन-से आइटम और कितनी संख्या शामिल करनी है?",
    style: "डिज़ाइन स्टाइल तय करने के लिए क्या आप 2–3 उदाहरण लिंक भेज सकते हैं?",
    other: "इस बिंदु को स्पष्ट करने के लिए क्या आप थोड़ा और विवरण दे सकते हैं?",
  },
};

export function translateQuestionToClientLanguage(
  question: DeduplicatedQuestion,
  language: "ta" | "hi"
): string {
  const firstQuote = question.quotes[0];
  const lowerQuestion = question.question.toLowerCase();

  // 1. Conflicting statements
  if (question.id.startsWith("conflict-") || /conflicting/i.test(question.title)) {
    return language === "ta"
      ? `நீங்கள் முரணான தகவல்களைக் குறிப்பிட்டுள்ளீர்கள் (${firstQuote ?? question.title}) — இதில் எதை இறுதி செய்ய வேண்டும்?`
      : `आपने दो अलग बातें लिखी हैं (${firstQuote ?? question.title}) — इनमें से किसे फाइनल मानना है?`;
  }

  // 2. Quantity range / estimate question
  if (
    /which exact number should i plan and quote for/i.test(lowerQuestion) ||
    /quantity given as a range or estimate/i.test(question.title)
  ) {
    const qRef = firstQuote ? `"${firstQuote}"` : "";
    return language === "ta"
      ? `நீங்கள் ${qRef} என்று குறிப்பிட்டீர்கள் — சரியாக எத்தனை எண்ணிக்கைக்குத் திட்டமிட்டு விலைப்பட்டியல் தர வேண்டும்?`.replace(
          "  ",
          " "
        )
      : `आपने ${qRef} लिखा है — ठीक कितनी संख्या के लिए प्लान और कोट बनाना है?`.replace(
          "  ",
          " "
        );
  }

  // 3. Lexicon quote match
  for (const quote of question.quotes) {
    const mapped = LEXICON_QUOTE_TRANSLATIONS[quote.toLowerCase()] ?? LEXICON_QUOTE_TRANSLATIONS[quote];
    if (mapped) {
      return mapped[language];
    }
  }

  // 4. Semantic intent match
  if (question.intentKey && INTENT_TRANSLATIONS[language][question.intentKey]) {
    return INTENT_TRANSLATIONS[language][question.intentKey];
  }

  // 5. Category fallback
  return CATEGORY_FALLBACK_TRANSLATIONS[language][question.category];
}
