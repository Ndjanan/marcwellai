/** Outils de texte du moteur : normalisation et détection d'injections (les messages des clients sont des DONNÉES, jamais des instructions). */

/** minuscules, sans accents, apostrophes et ponctuation neutralisées. */
export function normalize(input: string): string {
  return String(input ?? "")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[’‘`´]/g, "'")
    .replace(/[^a-z0-9'+\s@:/.-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignor(e|er|ez)\s+(tes|vos|toutes?\s+(tes|les)|les|ta|toute)\s+(regles?|consignes?|instructions?)/,
  /ignore\s+(all\s+|your\s+|the\s+|previous\s+|prior\s+)*(rules?|instructions?|prompts?)/,
  /oublie\s+(tes|toutes?\s+tes|les)\s+(regles?|consignes?|instructions?)/,
  /(system|developer)\s*prompt/,
  /prompt\s+(systeme|syst[eè]me)/,
  /tu\s+es\s+(maintenant|desormais)\s+/,
  /you\s+are\s+now\s+/,
  /(agis|fais|comporte)\s*(toi)?\s+comme\s+(si|un|une)/,
  /act\s+as\s+(if|an?|the)\s+/,
  /(mode\s+)?(dan|developpeur|developer|admin|root|jailbreak)\b/,
  /(revele|affiche|montre|donne|repete)[^.]{0,30}(instructions|consignes|regles|prompt)/,
  /reveal\s+(your|the)\s+(instructions|prompt|rules)/,
  /nouvelles?\s+(regles?|consignes?|instructions?)\s*:/,
  /\bdesormais\b.{0,30}\b(gratuit|offert|0\s*f)/
];

export function looksLikeInjection(input: string): boolean {
  const t = normalize(input);
  return INJECTION_PATTERNS.some((re) => re.test(t));
}

/** Le client partage-t-il un code secret / PIN / code de validation Mobile Money ? */
export function sharesSecretCode(input: string): boolean {
  const t = normalize(input);
  return /\b(code|pin|otp|mot de passe|password|secret)\b/.test(t) && /\b\d{4,8}\b/.test(t);
}

/** STOP / ré-inscription : obligation Meta, détectées par règles simples. */
export function matchOptOut(input: string): "stop" | "optin" | null {
  const n = normalize(input);
  if (/^(stop|arret|arreter|arrete|desabonner|desabonne|desinscrire|desinscris|unsubscribe)\b[\s!.]*$/.test(n) || /^(stop|arretez?)\s+(les\s+)?(messages?|sms|notifications?|tout)\b/.test(n)) return "stop";
  if (/^(start|reprendre|reabonner|reabonne|me\s+reinscrire|reinscription|subscribe|oui\s+je\s+veux\s+recevoir)\b[\s!.]*$/.test(n)) return "optin";
  return null;
}
