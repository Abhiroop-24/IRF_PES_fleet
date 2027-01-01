import type { CallStatus, HandoffCode, Times, Triage } from './types';

// Caller-facing text only. The Kannada and Hindi have not been checked by a native speaker yet.
// Place names stay in English so they match the map.

export type Lang = 'en' | 'kn' | 'hi';
export const LANGS: [Lang, string][] = [['en', 'English'], ['kn', 'ಕನ್ನಡ'], ['hi', 'हिन्दी']];

export interface Words {
  title: string;
  /** Text around the 112 and 108 links. */
  demo: [string, string, string];
  where: string;
  whereHint: string;
  away: (km: string) => string;
  what: string;
  whatHint: string;
  serious: string;
  severity: Record<Triage, [string, string]>;
  tick: string;
  infant: string;
  labour: string;
  ventilator: string;
  details: string;
  name: string;
  age: string;
  submit: string;
  chooseSeverity: string;
  coming: (min: string) => string;
  toHospital: (min: string) => string;
  status: Record<Exclude<CallStatus, 'ASSIGNED' | 'TO_SCENE' | 'TO_HOSPITAL' | 'HANDED_OFF'>, string>;
  minutes: (n: number) => string;
  cannot: string;
  reason: Record<HandoffCode, string>;
  /** Said on the form, before sending, when PES cannot take the patient. */
  callYourself: (a: string, b: string) => string;
  callNow: (a: string, b: string) => string;
  change: string;
  late: (a: string, b: string) => string;
  call: (number: string) => string;
  tell: string;
  place: string;
  location: string;
  priority: string;
  ambulance: string;
  driver: string;
  paramedic: string;
  bikeComing: string;
  bikeHere: string;
  replaced: string;
  expecting: string;
  progress: string;
  steps: Record<keyof Times, string>;
  again: string;
  back: string;
  legend: [string, string, string, string];
}

const en: Words = {
  title: 'Request an ambulance',
  demo: ['This is a demo. In a real emergency call ', ' or ', '.'],
  where: 'Where is the patient?',
  whereHint: 'Tap the map, or choose a landmark.',
  away: (km) => `${km} from the hospital.`,
  what: 'What happened?',
  whatHint: 'For example: fell from a bike, leg bleeding',
  serious: 'How serious is it?',
  severity: {
    RED: ['Life-threatening', 'Chest pain, stroke, not breathing well, heavy bleeding'],
    ORANGE: ['Urgent', 'Broken bone, serious pain, head injury but awake'],
    GREEN: ['Not urgent', 'Minor injury, or a planned transfer'],
  },
  tick: 'Tick any that apply',
  infant: 'The patient is under 12 months old',
  labour: 'The patient is in labour',
  ventilator: 'The patient is on a ventilator',
  details: 'Patient details',
  name: 'Name',
  age: 'Age',
  submit: 'Request ambulance',
  chooseSeverity: 'Choose how serious it is.',
  coming: (min) => `An ambulance will reach you in ${min}`,
  toHospital: (min) => `Arriving at the hospital in ${min}`,
  status: {
    ON_SCENE: 'The crew is with the patient',
    AT_HOSPITAL: 'The patient is at the hospital',
    CLOSED: 'The hospital has taken over care',
  },
  minutes: (n) => (n < 1 ? 'under 1 min' : `${Math.round(n)} min`),
  cannot: 'We cannot send a PES ambulance.',
  reason: {
    infant: 'PES ambulances do not carry equipment for babies under 12 months.',
    childbirth: 'PES ambulances are not equipped for childbirth.',
    ventilator: 'PES ambulances do not carry a ventilator.',
    outside: 'This place is outside our area.',
    busy: 'No PES ambulance is free.',
  },
  callYourself: (a, b) => `Please call ${a} or ${b} yourself. This app does not call them for you.`,
  callNow: (a, b) => `Call ${a} or ${b} now`,
  change: 'Change my answers',
  late: (a, b) => `This is longer than it should take. Call ${a} or ${b} as well, in case they can reach you sooner.`,
  call: (n) => `Call ${n}`,
  tell: 'Tell them',
  place: 'Place',
  location: 'Location',
  priority: 'Priority',
  ambulance: 'Ambulance',
  driver: 'Driver',
  paramedic: 'Paramedic',
  bikeComing: 'A paramedic on a motorbike is coming ahead of it.',
  bikeHere: 'A paramedic on a motorbike has reached you.',
  replaced: 'Your first ambulance could not continue, so we sent another.',
  expecting: 'The emergency department has been told to expect you.',
  progress: 'Progress',
  steps: { t0: 'Requested', t1: 'Assigned', t2: 'Moving', t3: 'On scene', t4: 'At hospital', t5: 'Handed over' },
  again: 'New request',
  back: 'Back to my ambulance',
  legend: ['Available', 'On a call', 'Out of service', 'Hotspot'],
};

const kn: Words = {
  title: 'ಆಂಬ್ಯುಲೆನ್ಸ್ ಕರೆಯಿರಿ',
  demo: ['ಇದು ಪ್ರಾತ್ಯಕ್ಷಿಕೆ ಮಾತ್ರ. ನಿಜವಾದ ತುರ್ತು ಪರಿಸ್ಥಿತಿಯಲ್ಲಿ ', ' ಅಥವಾ ', ' ಗೆ ಕರೆ ಮಾಡಿ.'],
  where: 'ರೋಗಿ ಎಲ್ಲಿದ್ದಾರೆ?',
  whereHint: 'ನಕ್ಷೆಯನ್ನು ಒತ್ತಿ, ಅಥವಾ ಹತ್ತಿರದ ಸ್ಥಳವನ್ನು ಆರಿಸಿ.',
  away: (km) => `ಆಸ್ಪತ್ರೆಯಿಂದ ${km} ದೂರ.`,
  what: 'ಏನಾಯಿತು?',
  whatHint: 'ಉದಾಹರಣೆ: ಬೈಕ್‌ನಿಂದ ಬಿದ್ದು ಕಾಲಿನಿಂದ ರಕ್ತ ಬರುತ್ತಿದೆ',
  serious: 'ಎಷ್ಟು ಗಂಭೀರವಾಗಿದೆ?',
  severity: {
    RED: ['ಜೀವಕ್ಕೆ ಅಪಾಯ', 'ಎದೆ ನೋವು, ಪಾರ್ಶ್ವವಾಯು, ಉಸಿರಾಟದ ತೊಂದರೆ, ತೀವ್ರ ರಕ್ತಸ್ರಾವ'],
    ORANGE: ['ತುರ್ತು', 'ಮೂಳೆ ಮುರಿತ, ತೀವ್ರ ನೋವು, ತಲೆಗೆ ಪೆಟ್ಟು ಆದರೆ ಎಚ್ಚರವಿದ್ದಾರೆ'],
    GREEN: ['ತುರ್ತಲ್ಲ', 'ಸಣ್ಣ ಗಾಯ, ಅಥವಾ ಮೊದಲೇ ನಿಗದಿಯಾದ ಸ್ಥಳಾಂತರ'],
  },
  tick: 'ಅನ್ವಯಿಸುವುದನ್ನು ಗುರುತಿಸಿ',
  infant: 'ರೋಗಿಯ ವಯಸ್ಸು 12 ತಿಂಗಳಿಗಿಂತ ಕಡಿಮೆ',
  labour: 'ರೋಗಿಗೆ ಹೆರಿಗೆ ನೋವು ಬಂದಿದೆ',
  ventilator: 'ರೋಗಿ ವೆಂಟಿಲೇಟರ್‌ನಲ್ಲಿದ್ದಾರೆ',
  details: 'ರೋಗಿಯ ವಿವರಗಳು',
  name: 'ಹೆಸರು',
  age: 'ವಯಸ್ಸು',
  submit: 'ಆಂಬ್ಯುಲೆನ್ಸ್ ಕಳುಹಿಸಿ',
  chooseSeverity: 'ಎಷ್ಟು ಗಂಭೀರವಾಗಿದೆ ಎಂದು ಆರಿಸಿ.',
  coming: (min) => `ಆಂಬ್ಯುಲೆನ್ಸ್ ${min} ನಿಮ್ಮನ್ನು ತಲುಪಲಿದೆ`,
  toHospital: (min) => `${min} ಆಸ್ಪತ್ರೆ ತಲುಪಲಿದೆ`,
  status: {
    ON_SCENE: 'ಸಿಬ್ಬಂದಿ ರೋಗಿಯ ಜೊತೆಗಿದ್ದಾರೆ',
    AT_HOSPITAL: 'ರೋಗಿ ಆಸ್ಪತ್ರೆ ತಲುಪಿದ್ದಾರೆ',
    CLOSED: 'ಆಸ್ಪತ್ರೆಯವರು ಚಿಕಿತ್ಸೆಯ ಹೊಣೆ ವಹಿಸಿಕೊಂಡಿದ್ದಾರೆ',
  },
  minutes: (n) => (n < 1 ? '1 ನಿಮಿಷದೊಳಗೆ' : `${Math.round(n)} ನಿಮಿಷಗಳಲ್ಲಿ`),
  cannot: 'PES ಆಂಬ್ಯುಲೆನ್ಸ್ ಕಳುಹಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ.',
  reason: {
    infant: 'ರೋಗಿಯ ವಯಸ್ಸು 12 ತಿಂಗಳಿಗಿಂತ ಕಡಿಮೆ. ನಮ್ಮಲ್ಲಿ ಶಿಶುಗಳಿಗೆ ಬೇಕಾದ ಉಪಕರಣಗಳಿಲ್ಲ.',
    childbirth: 'ನಮ್ಮ ಆಂಬ್ಯುಲೆನ್ಸ್‌ನಲ್ಲಿ ಹೆರಿಗೆಗೆ ಬೇಕಾದ ವ್ಯವಸ್ಥೆ ಇಲ್ಲ.',
    ventilator: 'ನಮ್ಮ ಆಂಬ್ಯುಲೆನ್ಸ್‌ನಲ್ಲಿ ವೆಂಟಿಲೇಟರ್ ಇಲ್ಲ.',
    outside: 'ಈ ಸ್ಥಳ ನಮ್ಮ ಸೇವಾ ವ್ಯಾಪ್ತಿಯ ಹೊರಗಿದೆ.',
    busy: 'ಯಾವುದೇ ಆಂಬ್ಯುಲೆನ್ಸ್ ಈಗ ಲಭ್ಯವಿಲ್ಲ.',
  },
  callYourself: (a, b) => `ದಯವಿಟ್ಟು ನೀವೇ ${a} ಅಥವಾ ${b} ಗೆ ಕರೆ ಮಾಡಿ. ಈ ಆ್ಯಪ್ ನಿಮ್ಮ ಪರವಾಗಿ ಕರೆ ಮಾಡುವುದಿಲ್ಲ.`,
  callNow: (a, b) => `ಈಗಲೇ ${a} ಅಥವಾ ${b} ಗೆ ಕರೆ ಮಾಡಿ`,
  change: 'ಉತ್ತರಗಳನ್ನು ಬದಲಿಸಿ',
  late: (a, b) => `ಇದು ಸಾಮಾನ್ಯಕ್ಕಿಂತ ಹೆಚ್ಚು ಸಮಯ. ${a} ಅಥವಾ ${b} ಗೂ ಕರೆ ಮಾಡಿ, ಅವರು ಬೇಗ ತಲುಪಬಹುದು.`,
  call: (n) => `${n} ಗೆ ಕರೆ ಮಾಡಿ`,
  tell: 'ಅವರಿಗೆ ಇದನ್ನು ತಿಳಿಸಿ',
  place: 'ಸ್ಥಳ',
  location: 'ಅಕ್ಷಾಂಶ, ರೇಖಾಂಶ',
  priority: 'ಆದ್ಯತೆ',
  ambulance: 'ಆಂಬ್ಯುಲೆನ್ಸ್',
  driver: 'ಚಾಲಕರು',
  paramedic: 'ಅರೆವೈದ್ಯಕೀಯ ಸಿಬ್ಬಂದಿ',
  bikeComing: 'ಆಂಬ್ಯುಲೆನ್ಸ್‌ಗಿಂತ ಮೊದಲು ಬೈಕ್‌ನಲ್ಲಿ ಅರೆವೈದ್ಯಕೀಯ ಸಿಬ್ಬಂದಿ ಬರುತ್ತಿದ್ದಾರೆ.',
  bikeHere: 'ಬೈಕ್‌ನಲ್ಲಿ ಅರೆವೈದ್ಯಕೀಯ ಸಿಬ್ಬಂದಿ ತಲುಪಿದ್ದಾರೆ.',
  replaced: 'ಮೊದಲ ಆಂಬ್ಯುಲೆನ್ಸ್ ಮುಂದುವರಿಯಲು ಆಗಲಿಲ್ಲ. ಬೇರೆಯದನ್ನು ಕಳುಹಿಸಿದ್ದೇವೆ.',
  expecting: 'ತುರ್ತು ಚಿಕಿತ್ಸಾ ವಿಭಾಗಕ್ಕೆ ಮಾಹಿತಿ ನೀಡಲಾಗಿದೆ.',
  progress: 'ಪ್ರಗತಿ',
  steps: { t0: 'ಕೋರಿಕೆ ಬಂದಿದೆ', t1: 'ಆಂಬ್ಯುಲೆನ್ಸ್ ನಿಗದಿ', t2: 'ಹೊರಟಿದೆ', t3: 'ಸ್ಥಳ ತಲುಪಿದೆ', t4: 'ಆಸ್ಪತ್ರೆ ತಲುಪಿದೆ', t5: 'ಆಸ್ಪತ್ರೆಗೆ ಹಸ್ತಾಂತರ' },
  again: 'ಹೊಸ ಕೋರಿಕೆ',
  back: 'ನನ್ನ ಆಂಬ್ಯುಲೆನ್ಸ್‌ಗೆ ಹಿಂತಿರುಗಿ',
  legend: ['ಲಭ್ಯವಿದೆ', 'ಕರೆಯಲ್ಲಿದೆ', 'ಸೇವೆಯಲ್ಲಿಲ್ಲ', 'ಅಪಘಾತ ವಲಯ'],
};

const hi: Words = {
  title: 'एम्बुलेंस बुलाएँ',
  demo: ['यह केवल प्रदर्शन है। असली आपात स्थिति में ', ' या ', ' पर कॉल करें।'],
  where: 'मरीज़ कहाँ है?',
  whereHint: 'नक्शे पर दबाएँ, या पास की जगह चुनें।',
  away: (km) => `अस्पताल से ${km} दूर।`,
  what: 'क्या हुआ?',
  whatHint: 'उदाहरण: बाइक से गिरे, पैर से खून बह रहा है',
  serious: 'हालत कितनी गंभीर है?',
  severity: {
    RED: ['जान को खतरा', 'सीने में दर्द, लकवा, साँस लेने में तकलीफ़, बहुत खून बहना'],
    ORANGE: ['तुरंत मदद चाहिए', 'हड्डी टूटना, तेज़ दर्द, सिर में चोट पर होश में'],
    GREEN: ['तुरंत ज़रूरी नहीं', 'मामूली चोट, या पहले से तय स्थानांतरण'],
  },
  tick: 'जो लागू हो उस पर निशान लगाएँ',
  infant: 'मरीज़ की उम्र 12 महीने से कम है',
  labour: 'मरीज़ को प्रसव पीड़ा हो रही है',
  ventilator: 'मरीज़ वेंटिलेटर पर है',
  details: 'मरीज़ की जानकारी',
  name: 'नाम',
  age: 'उम्र',
  submit: 'एम्बुलेंस भेजें',
  chooseSeverity: 'चुनें कि हालत कितनी गंभीर है।',
  coming: (min) => `एम्बुलेंस ${min} में आप तक पहुँचेगी`,
  toHospital: (min) => `${min} में अस्पताल पहुँचेंगे`,
  status: {
    ON_SCENE: 'मेडिकल टीम मरीज़ के साथ है',
    AT_HOSPITAL: 'मरीज़ अस्पताल पहुँच गया है',
    CLOSED: 'अस्पताल ने इलाज की ज़िम्मेदारी ले ली है',
  },
  minutes: (n) => (n < 1 ? '1 मिनट से कम' : `${Math.round(n)} मिनट`),
  cannot: 'हम PES एम्बुलेंस नहीं भेज सकते।',
  reason: {
    infant: 'मरीज़ 12 महीने से छोटा है। हमारे पास शिशुओं के उपकरण नहीं हैं।',
    childbirth: 'हमारी एम्बुलेंस में प्रसव की सुविधा नहीं है।',
    ventilator: 'हमारी एम्बुलेंस में वेंटिलेटर नहीं है।',
    outside: 'यह जगह हमारे सेवा क्षेत्र से बाहर है।',
    busy: 'अभी कोई एम्बुलेंस खाली नहीं है।',
  },
  callYourself: (a, b) => `कृपया खुद ${a} या ${b} पर कॉल करें। यह ऐप आपकी ओर से कॉल नहीं करता।`,
  callNow: (a, b) => `अभी ${a} या ${b} पर कॉल करें`,
  change: 'जवाब बदलें',
  late: (a, b) => `इसमें सामान्य से ज़्यादा समय लगेगा। ${a} या ${b} पर भी कॉल करें, शायद वे जल्दी पहुँच सकें।`,
  call: (n) => `${n} पर कॉल करें`,
  tell: 'उन्हें यह बताएँ',
  place: 'जगह',
  location: 'अक्षांश, देशांतर',
  priority: 'प्राथमिकता',
  ambulance: 'एम्बुलेंस',
  driver: 'ड्राइवर',
  paramedic: 'पैरामेडिक',
  bikeComing: 'एम्बुलेंस से पहले एक पैरामेडिक मोटरसाइकिल पर आ रहे हैं।',
  bikeHere: 'मोटरसाइकिल वाले पैरामेडिक आप तक पहुँच गए हैं।',
  replaced: 'पहली एम्बुलेंस आगे नहीं जा सकी, इसलिए हमने दूसरी भेजी है।',
  expecting: 'आपातकालीन विभाग को सूचना दे दी गई है।',
  progress: 'स्थिति',
  steps: { t0: 'अनुरोध मिला', t1: 'एम्बुलेंस तय हुई', t2: 'रवाना हुई', t3: 'मरीज़ तक पहुँची', t4: 'अस्पताल पहुँची', t5: 'अस्पताल को सौंपा' },
  again: 'नया अनुरोध',
  back: 'मेरी एम्बुलेंस पर वापस जाएँ',
  legend: ['उपलब्ध', 'कॉल पर', 'सेवा में नहीं', 'दुर्घटना क्षेत्र'],
};

export const WORDS: Record<Lang, Words> = { en, kn, hi };
