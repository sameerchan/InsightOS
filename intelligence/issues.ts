import type { Finding } from "./types.ts";
import { francAll } from "franc-min";
// Specific, reusable issue types across digital products and service businesses.
const rules: [string, RegExp][] = [
  [
    "Quality & reliability",
    /\b(crash(?:es|ed|ing)?|force quits?|won.t (?:open|load)|doesn.t (?:open|load|work)|stopped working|not working|does not work|buggy|bugs?|unpredictable|glitch(?:es)?|broken|completely wrong|wrong order|fail(?:s|ed|ing|ure)?|generic error|an error has occurred|error messages?|nothing happens|don.t (?:even )?get sent|not (?:being |even )?sent|can.t see.{0,80}(?:message|notification)|not sending|no funciona|no funciona bien|no abre|no env[ií]a)\b/i,
  ],
  [
    "Quality & reliability",
    /\b(automations?|automated|auto dm|replies|messages?|links?|flows?|notifications?)\b.{0,100}\b(not work|never (?:appear|send|arrive|respond)|not send|not sent|not detecting|not get sent|none have worked|doesn.t work|stopped sending|failed|don.t get sent|only works for half)\b|\b(stopped sending|not sending|not detecting|missed replies)\b.{0,80}\b(messages?|links?|posts?)?\b/i,
  ],
  [
    "Support & service",
    /\b(customer (?:service|support)|support (?:team|agent|staff|representative|is|was|never|didn.t)|help desk|human agent|human being|escalat\w*|representatives?|support agents?|no response|no help|contact support|reach(?:ed)? out to support|live support|ai support|returned? my calls|atenci[oó]n al cliente|soporte)\b/i,
  ],
  [
    "Purchase & access",
    /\b(check.?out|cart|sign.?up|sogn up|sign in|log.?in|password|access my account|accounts? (?:locked|blocked|flagged|hacked|disabled|suspended)|(?:flagged|locked|blocked|disabled|suspended) (?:my|the|your) account|(?:got|received) a violation|set(?:ting)? (?:it |my account )?up|setup|verif(?:y|ying|ication).{0,35}accounts?|(?:don.t know|can.t figure out|unclear) how to (?:use|start|set up)|getting started|confusing to use|registration|registrarse|iniciar sesi[oó]n)\b/i,
  ],
  [
    "Pricing & value",
    /\b(overcharg\w*|charged|charging|charge me|billing|too expensive|overpriced|cheaper|price|prices|paywall|pay (?:more|for pro)|fees?|refund\w*|pricing|stop payments|los[est]+.{0,20}\bmoney|precio|cobr\w*|reembolso|tarifa)\b/i,
  ],
  ["Quality & reliability", /\b(?:unclean|dirty|cockroach\w*|bed bugs?|mold|mould|contaminat\w*|unsafe|health hazard|damaged|defective)\b/i],
  ["Quality & reliability", /\b(?:fall(?:s|ing)? apart|incorrect(?:ly)? (?:mark\w*|calculat\w*|answer\w*)|marks? mistakes|answer is wrong|wrong (?:items?|food|answers?)|order.{0,35}(?:wrong|incorrect|missing)|missing (?:items?|food|parts?)|did not get what I.{0,15}ordered|doesn.t work at all|not accurate|inaccurate)\b/i],
  ["Quality & reliability", /\b(?:incorrect items?|didn.t (?:give|receive|get) the correct|didn.t follow (?:the |my )?instructions?|ignored (?:the |my )?instructions?|placed (?:it|the food|my order) on the ground|valid (?:input|entry|prescription).{0,40}(?:rejected|not allowed)|(?:calculator|form).{0,50}(?:would not let|rejects?|not possible))\b/i],
  ["Pricing & value", /\b(?:less expensive|more expensive|higher prices?|lower prices?|hidden costs?|extra (?:charges|fees)|double.charged|forced (?:me|us) to (?:pay|purchase)|overpriced|price hikes?|fees? (?:going up|increased))\b/i],
  [
    "Product capabilities",
    /\b(wish (?:it|there|they|I|we)|missing feature|feature to be missing|integrat\w*|connect(?:ed|ing)? (?:my|to|with|through|your)|only allows?|only allowing|only gives the option|would (?:like to|be (?:so |very |really )?(?:helpful|nice))|option to|feature requests?|add (?:a |the )?(?:feature|option)|(?:turn off|remove|disable) (?:the |a )?(?:required|mandatory)|(?:mobile|web|desktop) (?:app|version).{0,60}(?:missing|can.t|doesn.t|not available)|filter(?:ing)? (?:contacts|messages|results)|manage (?:my |the )?contacts|funci[oó]n)\b/i,
  ],
  ["Product capabilities", /\b(?:too many (?:clicks|screens|steps|ads|advertisements)|unnecessary (?:animations?|screens?|steps?)|gamification|learning mode|lesson (?:pacing|structure)|(?:run out of|out of|limited) energy|energy limit|basic words|doesn.t teach|never even taught|new (?:path|interface|layout|design)|would love (?:a|an|to)|i miss (?:the|being able|stories)|support for (?:iphone|ipad|android|windows|mac|linux|devices?)|adverts? (?:interrupt|disrupt)|can.t (?:finish|complete) (?:the |a )?(?:lesson|task)|option to disable|virtual try.on)\b/i],
  ["Product capabilities", /\b(?:what if (?:you|they) (?:add|do|make)|(?:energy|battery.s out|credits?).{0,55}(?:lesson|game|task)|(?:lesson|game|task).{0,80}(?:energy limit|battery.s out)|(?:feature|lesson|mode).{0,45}(?:too fast|too slow|not available)|(?:double orders?|combined orders?|double.dashing))\b/i],
  ["Purchase & access", /\b(?:easy (?:to )?(?:order|reorder|purchase|sign up)|easy to accept|simple to place (?:an|another) order|place (?:an|another) order|payment (?:declined|failed)|unable to (?:order|purchase|log in)|cannot (?:order|purchase|log in))\b/i],
  ["Privacy & trust", /\b(?:personal data|data privacy|privacy concerns?|data (?:collection|permissions|sharing|tracking)|permissions.{0,50}\bdata|scavenge.{0,30}\bdata|face and voice|identity theft|unauthori[sz]ed access|data breach)\b/i],
  [
    "Delivery & waiting",
    /\b(ship(?:ping|ped)?|delivery|delivered|parcel|waiting (?:time|for)|long queue|late arrival|order tracking|never arrived|hasn.t arrived|still (?:waiting|haven.t received)|not (?:received|delivered)|(?:no|without) (?:glasses|order|package).{0,40}(?:days|weeks|months)|env[ií]o|entrega)\b/i,
  ],
  [
    "Retention & switching",
    /\b(cancel(?:led|ing)? (?:my )?(?:subscription|membership|renewal)|unsubscribe|switch(?:ed|ing) (?:to|providers)|never use.{0,20}again|deleted (?:the |my )?app|uninstalled|stop(?:ped)? using|cancelar suscripci[oó]n)\b/i,
  ],
];
export function issueLabels(text: string) {
  const labels = rules.filter(([, re]) => re.test(text)).map(([name]) => name);
  return [...new Set(labels)];
}
// Preserve separate clauses so praise and a complaint about another feature do not share a tone.
export function issueClauses(text: string) {
  return text.replace(/([.!?])(?=[A-Z][a-z])/g, "$1 ")
    .split(/\n+|(?<=[.!?])\s+|(?<=[。！？])\s*|\s+(?:but|however|yet|although|unfortunately|pero|mais|aber|mas|però|maar)\b[, ]*|\s+and\s+(?=(?:customer support|support|the (?:app|website|service|account)|I (?:can.t|couldn.t|cannot|wish))\b)/i)
    .map(x => x.trim()).filter(x => x.length >= 8).slice(0, 50);
}
const languageWords: Record<string, string[]> = {
  en: "the and this with your was were have they from for not that you is it my app but".split(" "),
  es: "que para porque pero muy gracias funciona nunca estoy tengo aplicación precio este esta los las una por con más puedo cobraron veces todavía reembolso recibí".split(" "),
  fr: "je le la les des du une vous avec pour mais pas très merci application ne est depuis problème toujours aucun mon ma jamais livraison retard fonctionne".split(" "),
  de: "ich die der das und nicht mit für sehr aber danke funktioniert keine seit mein meine ist habe wurde".split(" "),
  pt: "não muito obrigado obrigada aplicativo mas para você que meu minha estou funciona porque sempre pelo pela uma atendimento foi péssimo ninguém respondeu minhas mensagens".split(" "),
  it: "che non sono per una app ma molto grazie funziona sempre mio mia questo questa quando anche della il servizio clienti risponde mai alle mie domande".split(" "),
  nl: "het een niet met maar voor bedankt werkt mijn geen deze altijd zeer ik heb van wordt".split(" "),
};
export function detectLanguage(text: string) {
  const scripts: [string,RegExp][] = [["ja",/[\p{Script=Hiragana}\p{Script=Katakana}]/gu],["zh",/\p{Script=Han}/gu],["hi",/\p{Script=Devanagari}/gu],["ar",/\p{Script=Arabic}/gu],["ru",/\p{Script=Cyrillic}/gu],["ko",/\p{Script=Hangul}/gu],["th",/\p{Script=Thai}/gu]];
  const characters = (text.match(/\p{L}/gu) ?? []).length;
  for (const [language,re] of scripts) if ((text.match(re)?.length ?? 0) >= Math.max(2, characters*0.25)) return language;
  const words = new Set(text.toLowerCase().match(/\p{L}+/gu) ?? []);
  const ranked = Object.entries(languageWords).map(([language,terms])=>({language,score:terms.filter(t=>words.has(t)).length})).sort((a,b)=>b.score-a.score);
  if (ranked[0].score>=3&&ranked[0].score-ranked[1].score>=2)return ranked[0].language;
  if (ranked[0].language==="en"&&ranked[0].score>=2&&ranked[1].score===0)return "en";
  const languages: Record<string,string>={eng:"en",spa:"es",fra:"fr",deu:"de",por:"pt",ita:"it",nld:"nl",hin:"hi",jpn:"ja",zho:"zh",rus:"ru",arb:"ar",kor:"ko",tha:"th"};
  if (characters>=20) {
    const [first,second]=francAll(text,{minLength:20});
    if(first&&first[0]!=="und"&&(!second||first[1]-second[1]>=0.08))return languages[first[0]]??first[0];
  }
  if (ranked[0].language !== "en" && ranked[0].score >= 2 && ranked[0].score > ranked[1].score) return ranked[0].language;
  if (spanish(text)) return "es";
  return unsupportedLanguage(text) || /[\p{Script=Greek}\p{Script=Hebrew}\p{Script=Bengali}\p{Script=Tamil}\p{Script=Telugu}]/u.test(text) ? "unknown" : "en";
}
const localizedIssues: [string, RegExp][] = [
  ["Quality & reliability", /no funciona|não funciona|ne fonctionne pas|funktioniert nicht|non funziona|werkt niet|не работает|काम नहीं|動かない|无法使用|erreur|fehler|erro\b|errore|crasha|kaputt|defekt|cassé|quebrado/i],
  ["Support & service", /service client|assistance clientèle|kundendienst|kundenservice|atendimento|suporte|servizio clienti|assistenza clienti|klantenservice|поддержк|ग्राहक सेवा|客服|サポート/i],
  ["Purchase & access", /connexion|mot de passe|anmelden|passwort|konto gesperrt|senha|cadastro|registrazione|inloggen|wachtwoord|войти|लॉगिन|登录|ログイン/i],
  ["Pricing & value", /prix|remboursement|preis|gebühr|erstattung|preço|cobrança|reembolso|prezzo|rimborso|prijs|terugbetaling|возврат|कीमत|退款|返金/i],
  ["Product capabilities", /fonctionnalité|funktion fehlt|falta.{0,30}função|funzionalità|functie|функц|सुविधा|功能|機能/i],
  ["Delivery & waiting", /livraison|attente|lieferung|wartezeit|entrega|atraso|consegna|bezorging|доставк|देरी|配送|配達/i],
  ["Retention & switching", /résilier|annuler.{0,25}abonnement|kündig|cancelar.{0,25}assinatura|disdire|abonnement opzeggen|отменить подписку|सदस्यता रद्द|取消订阅|解約/i],
];
export function multilingualLabels(text: string) {
  return [...new Set([...clauseLabels(text),...localizedIssues.filter(([,pattern])=>pattern.test(text)).map(([name])=>name)])];
}
export function multilingualCue(text: string): string | undefined {
  const negative = /no funciona|não funciona|ne fonctionne pas|n.arrive plus|funktioniert nicht|non funziona|non risponde|werkt niet|kan niet|не работает|काम नहीं|動かない|无法使用|terrible|horrible|mauvais|schlecht|péssim|pessim|pessimo|verschrikkelijk|ужас|खराब|最悪|糟糕|zu teuer|trop cher|muito caro|troppo caro|jamais reçu|nicht erhalten|não recebi|never received|cobraron dos veces|遅れ|届いていません|届いていない/i.test(text);
  const positive = /excelente|genial|merci|très bien|excellent|sehr gut|wunderbar|muito bom|ottimo|geweldig|отлично|बहुत अच्छा|太好了|素晴らしい/i.test(text);
  return negative&&positive?"mixed":negative?"negative":positive?"positive":undefined;
}
export const modelSentimentLanguages = new Set(["es","fr","de","it","nl"]);
export function explicitTone(text: string) {
  if (/\b(?:not (?:bad|terrible)|no (?:issues|problems|complaints)|never had (?:an issue|a problem)|works (?:well|great|perfectly))\b/i.test(text)) return undefined;
  if (/\b(?:can.t|cannot|couldn.t|haven.t been able|won.t|never (?:works?|appear|send|arrive|respond)|no (?:response|help|way|explanation|option)|not (?:work|working|functioning|available|helpful|sent|sending)|stopped working|fails?|failed|glitch\w*|crash\w*|broken|frustrat\w*|terrible|horrible|annoying|overwhelm\w*|distract\w*|unhelpful|struggling|unpredictable|scam|only works for half|look elsewhere|locked|flagged|hacked|missing|paywall|unfortunate|waste|confusing|is an issue)\b/i.test(text)) return "negative";
  return undefined;
}
export function clauseLabels(text: string) {
  const labels = issueLabels(text);
  // Specific failure contexts outrank a generic "failed" label.
  if (labels.includes("Purchase & access") && /\b(?:checkout|cart|password|sign.?in|log.?in|account.{0,20}(?:locked|flagged|blocked|hacked)|set(?:ting)? up|setup)\b/i.test(text) && !/\b(?:crash|glitch|bug|broken)\w*\b/i.test(text))
    return ["Purchase & access", ...labels.filter(x => x !== "Purchase & access" && x !== "Quality & reliability")];
  return labels;
}
export function negativeFor(f: Finding, theme: string) {
  const aspect = f.aspects?.find(a => a.theme === theme);
  return aspect ? aspect.sentiment === "negative" || aspect.sentiment === "mixed" : f.sentiment === "negative";
}
export function spanish(text: string) {
  return (
    /[¿¡]|\b(?:que|para|pero|porque|aplicaci[oó]n|precio|muy|gracias|funciona|nunca|estoy|tengo|complicado)\b/i.test(
      text,
    ) && !/\b(?:the|and|this|with|your)\b/i.test(text)
  );
}
export function unsupportedLanguage(text: string) {
  return /[\p{Script=Cyrillic}\p{Script=Han}\p{Script=Arabic}\p{Script=Devanagari}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(
    text,
  );
}
export function spanishTone(text: string) {
  const negative =
    /\b(?:no|nunca|terrible|mala?|robo|problema|complicado|car[oa]|p[eé]sim[oa]|frustraci[oó]n)\b/i.test(
      text,
    );
  const positive =
    /\b(?:excelente|genial|encanta|maravilloso|gracias|buena?|perfect[oa])\b/i.test(
      text,
    );
  return negative && positive
    ? "mixed"
    : negative
      ? "negative"
      : positive
        ? "positive"
        : "uncertain";
}
export function genericPraise(text: string) {
  return /^(?:great|good|amazing|nice|excellent|love|wonderful|awesome|thank you|best|perfect)(?:\s+(?:app|place|it|everything|so much|ikea|service|experience|this app))?[!.\s♥️❤️]*$/i.test(
    text.trim(),
  );
}
