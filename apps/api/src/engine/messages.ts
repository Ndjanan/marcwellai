/** Messages fixes du moteur WhatsApp (hors assistant, dont les textes sont dans assistant/engine.ts). */
export const M = {
  optOut: (biz: string) => `C'est noté : vous ne recevrez plus de messages automatiques de ${biz}. Écrivez START si vous changez d'avis.`,
  optIn: (biz: string) => `Merci, vous pouvez de nouveau écrire à ${biz}. Écrivez « menu » pour voir les choix.`,
  voice: () => "Je ne peux pas écouter les messages vocaux. Pouvez-vous m'écrire votre message ?",
  media: () => "Je ne peux lire que les messages écrits. Pouvez-vous m'écrire votre demande ?",
  secretCode: () => "Pour votre sécurité, ne partagez jamais un code secret ou un code de validation ici. Que puis-je faire pour vous ?",
  injection: (biz: string) => `Je suis l'assistant de ${biz} et je ne peux pas faire cela. Voulez-vous voir les offres, une démo ou prendre rendez-vous ?`
};
