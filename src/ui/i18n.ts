import type { SupportedLanguage } from '../types';

export interface UiStrings {
  tagline: string;
  navHome: string;
  navScan: string;
  navReminders: string;
  firstLaunchTitle: string;
  firstLaunchSub: string;
  awaazSays: string;
  replay: string;
  youSaid: string;
  nextStep: string;
  scanMedicine: string;
  scanMedicineSub: string;
  remindersTitle: string;
  remindersSub: string;
  todaySchedule: string;
  manageAll: string;
  disclaimer: string;
  chooseLanguage: string;
  languageHint: string;
  micTapSpeak: string;
  micListening: string;
  micProcessing: string;
  micSpeaking: string;
  stateLabel: string;
  roomNoise: string;
}

export const UI_STRINGS: Record<SupportedLanguage, UiStrings> = {
  hinglish: {
    tagline: 'Voice-First Health Companion',
    navHome: 'Voice Home',
    navScan: 'Scan Rx',
    navReminders: 'Reminders',
    firstLaunchTitle: 'First Launch Greeting',
    firstLaunchSub: 'Awaaz Health ka swagat sunne ke liye tap karein',
    awaazSays: 'Awaaz Health Says',
    replay: 'Replay',
    youSaid: 'Aapne kaha:',
    nextStep: 'Next:',
    scanMedicine: 'Scan Medicine',
    scanMedicineSub: 'Dawai ya parcha padhein',
    remindersTitle: 'Reminders',
    remindersSub: 'Dawai aur check-ins',
    todaySchedule: 'Aaj ki Dawai Schedule',
    manageAll: 'Sab dekhein →',
    disclaimer: 'Sirf basic guidance — doctor ki salah ya diagnosis nahi.',
    chooseLanguage: 'Bhasha Chunein (Language)',
    languageHint: 'Awaaz Health Hindi, Hinglish aur regional languages samajhta hai.',
    micTapSpeak: 'Tap & Speak (Boliye)',
    micListening: 'Sun raha hoon... Tap karein rukne ke liye',
    micProcessing: 'Wispr Flow samajh raha hai...',
    micSpeaking: 'Bol raha hoon...',
    stateLabel: 'State',
    roomNoise: 'Room Noise',
  },
  'hi-IN': {
    tagline: 'आवाज़-आधारित स्वास्थ्य साथी',
    navHome: 'मुख्य स्क्रीन',
    navScan: 'दवाई स्कैन',
    navReminders: 'रिमाइंडर',
    firstLaunchTitle: 'पहली बार स्वागत',
    firstLaunchSub: 'आवाज़ हेल्थ का परिचय सुनने के लिए दबाएं',
    awaazSays: 'आवाज़ हेल्थ कहता है',
    replay: 'दोबारा सुनें',
    youSaid: 'आपने कहा:',
    nextStep: 'अगला कदम:',
    scanMedicine: 'दवाई स्कैन करें',
    scanMedicineSub: 'पत्ता या पर्चा पढ़ें',
    remindersTitle: 'रिमाइंडर',
    remindersSub: 'दवाइयां और जांच',
    todaySchedule: 'आज की दवाई सूची',
    manageAll: 'सभी देखें →',
    disclaimer: 'केवल सामान्य मार्गदर्शन — डॉक्टर का निदान या पर्चा नहीं।',
    chooseLanguage: 'भाषा चुनें',
    languageHint: 'आवाज़ हेल्थ हिंदी, हिंग्लिश और क्षेत्रीय भाषाएं समझता है।',
    micTapSpeak: 'दबाएं और बोलें',
    micListening: 'सुन रहा हूँ... रोकने के लिए दबाएं',
    micProcessing: 'विस्पर फ्लो समझ रहा है...',
    micSpeaking: 'बोल रहा हूँ...',
    stateLabel: 'स्थिति',
    roomNoise: 'कमरे का शोर',
  },
  'en-IN': {
    tagline: 'Voice-First Health Companion',
    navHome: 'Voice Home',
    navScan: 'Scan Rx',
    navReminders: 'Reminders',
    firstLaunchTitle: 'First Launch Greeting',
    firstLaunchSub: 'Tap to hear Awaaz Health introduce itself',
    awaazSays: 'Awaaz Health Says',
    replay: 'Replay',
    youSaid: 'You said:',
    nextStep: 'Next:',
    scanMedicine: 'Scan Medicine',
    scanMedicineSub: 'Read strip or prescription',
    remindersTitle: 'Reminders',
    remindersSub: 'Doses & check-ins',
    todaySchedule: "Today's Medicine Schedule",
    manageAll: 'Manage All →',
    disclaimer: 'Guidance only — not a medical diagnosis or prescription.',
    chooseLanguage: 'Choose Language',
    languageHint: 'Awaaz Health understands natural Indian accents and code-switching.',
    micTapSpeak: 'Tap & Speak',
    micListening: 'Listening... Tap to stop',
    micProcessing: 'Understanding via Wispr Flow...',
    micSpeaking: 'Speaking...',
    stateLabel: 'State',
    roomNoise: 'Room Noise',
  },
  'bn-IN': {
    tagline: 'ভয়েস-ফার্স্ট স্বাস্থ্য সঙ্গী',
    navHome: 'হোম',
    navScan: 'ওষুধ স্ক্যান',
    navReminders: 'রিমাইন্ডার',
    firstLaunchTitle: 'প্রথম স্বাগতম',
    firstLaunchSub: 'আওয়াজ হেলথের পরিচয় শুনতে ট্যাপ করুন',
    awaazSays: 'আওয়াজ হেলথ বলছে',
    replay: 'আবার শুনুন',
    youSaid: 'আপনি বলেছেন:',
    nextStep: 'পরবর্তী:',
    scanMedicine: 'ওষুধ স্ক্যান করুন',
    scanMedicineSub: 'পাতা বা প্রেসক্রিপশন পড়ুন',
    remindersTitle: 'রিমাইন্ডার',
    remindersSub: 'ওষুধ ও চেক-ইন',
    todaySchedule: 'আজকের ওষুধের সময়সূচী',
    manageAll: 'সব দেখুন →',
    disclaimer: 'শুধুমাত্র সাধারণ পরামর্শ — ডাক্তারের রোগ নির্ণয় নয়।',
    chooseLanguage: 'ভাষা নির্বাচন করুন',
    languageHint: 'আওয়াজ হেলথ বাংলা ও মিশ্র ভাষা সহজেই বুঝতে পারে।',
    micTapSpeak: 'ট্যাপ করে বলুন',
    micListening: 'শুনছি... থামতে ট্যাপ করুন',
    micProcessing: 'বুঝছি...',
    micSpeaking: 'বলছি...',
    stateLabel: 'অবস্থা',
    roomNoise: 'শব্দ মাত্রা',
  },
  'ta-IN': {
    tagline: 'குரல் வழி சுகாதாரத் துணை',
    navHome: 'முகப்பு',
    navScan: 'மருந்து ஸ்கேன்',
    navReminders: 'நினைவூட்டல்',
    firstLaunchTitle: 'முதல் வரவேற்பு',
    firstLaunchSub: 'ஆவாஸ் ஹெல்த் அறிமுகத்தைக் கேட்க தட்டவும்',
    awaazSays: 'ஆவாஸ் ஹெல்த் சொல்கிறது',
    replay: 'மீண்டும் கேள்',
    youSaid: 'நீங்கள் சொன்னது:',
    nextStep: 'அடுத்து:',
    scanMedicine: 'மருந்தை ஸ்கேன் செய்',
    scanMedicineSub: 'மருந்து அட்டை அல்லது சீட்டு',
    remindersTitle: 'நினைவூட்டல்கள்',
    remindersSub: 'மருந்து & நலம் விசாரிப்பு',
    todaySchedule: 'இன்றைய மருந்து அட்டவணை',
    manageAll: 'அனைத்தும் →',
    disclaimer: 'அடிப்படை வழிகாட்டுதல் மட்டுமே — மருத்துவரின் பரிந்துரை அல்ல.',
    chooseLanguage: 'மொழியைத் தேர்ந்தெடுக்கவும்',
    languageHint: 'தமிழ் மற்றும் கலப்பு மொழிகளை ஆவாஸ் ஹெல்த் எளிதில் புரிந்துகொள்ளும்.',
    micTapSpeak: 'தட்டிப் பேசுங்கள்',
    micListening: 'கேட்கிறேன்... நிறுத்த தட்டவும்',
    micProcessing: 'புரிந்துகொள்கிறேன்...',
    micSpeaking: 'பேசுகிறேன்...',
    stateLabel: 'நிலை',
    roomNoise: 'சத்தம்',
  },
  'mr-IN': {
    tagline: 'आवाज-आधारित आरोग्य साथी',
    navHome: 'मुख्य पान',
    navScan: 'औषध स्कॅन',
    navReminders: 'आठवण',
    firstLaunchTitle: 'पहिले स्वागत',
    firstLaunchSub: 'आवाज हेल्थची ओळख ऐकण्यासाठी टॅप करा',
    awaazSays: 'आवाज हेल्थ सांगते',
    replay: 'पुन्हा ऐका',
    youSaid: 'तुम्ही म्हणालात:',
    nextStep: 'पुढे:',
    scanMedicine: 'औषध स्कॅन करा',
    scanMedicineSub: 'औषधाचे पान किंवा चिठ्ठी वाचा',
    remindersTitle: 'आठवणी',
    remindersSub: 'औषधे आणि तपासणी',
    todaySchedule: 'आजचे औषधांचे वेळापत्रक',
    manageAll: 'सर्व पहा →',
    disclaimer: 'फक्त प्राथमिक मार्गदर्शन — डॉक्टरांचे निदान किंवा सल्ला नाही.',
    chooseLanguage: 'भाषा निवडा',
    languageHint: 'आवाज हेल्थ मराठी, हिंदी आणि हिंग्लिश सहज समजते.',
    micTapSpeak: 'टॅप करा आणि बोला',
    micListening: 'ऐकत आहे... थांबण्यासाठी टॅप करा',
    micProcessing: 'समजून घेत आहे...',
    micSpeaking: 'बोलत आहे...',
    stateLabel: 'स्थिती',
    roomNoise: 'आवाज पातळी',
  },
};
