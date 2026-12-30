/*
 * The first screen's words in each language the app speaks. Kept apart from
 * the packs, because that screen is drawn in the browser from the address
 * alone (copy-sign-in.tsx) and must not bring every pack with it.
 */
export const START = {
  hi: {
    'Keep the page you made': 'आपका बनाया पेज रखिए',
    'It opens in the editor as you left it, ready for your own pictures and links. No email needed to try it.':
      'पेज वैसा ही खुलेगा जैसा आपने छोड़ा था। फिर अपनी फ़ोटो और लिंक जोड़िए। आज़माने के लिए ईमेल नहीं चाहिए।',
    'You only pay when you want to put your page online.':
      'पैसे तभी देने हैं जब आप पेज ऑनलाइन करना चाहें।',
    'Start my page': 'मेरा पेज शुरू करें',
    'Starting…': 'शुरू हो रहा है…',
    'Have an account?': 'पहले से अकाउंट है?',
    'Sign in': 'साइन इन करें',
    'Signing in…': 'साइन इन हो रहा है…',
    "By continuing, you confirm you're 18 or over and agree to Levuche's {terms}. Our {privacy} says how we use your details.":
      'आगे बढ़कर आप बताते हैं कि आपकी उम्र 18 साल या ज़्यादा है और आप Levuche के {terms} मानते हैं। हम आपकी जानकारी कैसे इस्तेमाल करते हैं, यह {privacy} में लिखा है।',
    'Go to {site}': '{site} पर जाएँ',
    Terms: 'नियम (अंग्रेज़ी में)',
    'Privacy policy': 'प्राइवेसी पॉलिसी (अंग्रेज़ी में)',
  },
  gu: {
    'Keep the page you made': 'તમે બનાવેલું પેજ રાખો',
    'It opens in the editor as you left it, ready for your own pictures and links. No email needed to try it.':
      'પેજ તમે છોડ્યું હતું એવું જ ખૂલશે. પછી તમારા ફોટા અને લિંક ઉમેરો. અજમાવવા માટે ઈમેલની જરૂર નથી.',
    'You only pay when you want to put your page online.':
      'પૈસા ત્યારે જ આપવાના છે જ્યારે તમે પેજ ઓનલાઇન મૂકવા માંગો.',
    'Start my page': 'મારું પેજ શરૂ કરો',
    'Starting…': 'શરૂ થાય છે…',
    'Have an account?': 'પહેલેથી એકાઉન્ટ છે?',
    'Sign in': 'સાઇન ઇન કરો',
    'Signing in…': 'સાઇન ઇન થાય છે…',
    "By continuing, you confirm you're 18 or over and agree to Levuche's {terms}. Our {privacy} says how we use your details.":
      'આગળ વધીને તમે જણાવો છો કે તમારી ઉંમર 18 વર્ષ કે વધુ છે અને તમે Levuche ના {terms} સ્વીકારો છો. અમે તમારી માહિતી કેવી રીતે વાપરીએ છીએ એ {privacy} માં લખ્યું છે.',
    'Go to {site}': '{site} પર જાઓ',
    Terms: 'નિયમો (અંગ્રેજીમાં)',
    'Privacy policy': 'પ્રાઇવસી પોલિસી (અંગ્રેજીમાં)',
  },
} as const satisfies Record<string, Readonly<Record<string, string>>>;
