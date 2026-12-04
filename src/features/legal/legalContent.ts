import { LEGAL_CONFIG } from "./legalConfig";

export interface LegalSection {
  title: string;
  paragraphs?: string[];
  bullets?: string[];
}

export interface LegalDoc {
  slug: "cgu" | "privacy" | "mentions-legales";
  title: string;
  intro: string;
  sections: LegalSection[];
}

const contactLine = LEGAL_CONFIG.contactEmail
  ? `Pour toute question ou demande : ${LEGAL_CONFIG.contactEmail}.`
  : "Pour toute question ou demande, utilise la page Réglages de l'application (export et suppression de tes données en un clic).";

const publisherLines = [LEGAL_CONFIG.publisherName, LEGAL_CONFIG.publisherAddress, LEGAL_CONFIG.registrationNumber && `Immatriculation : ${LEGAL_CONFIG.registrationNumber}`].filter(Boolean) as string[];

export const CGU: LegalDoc = {
  slug: "cgu",
  title: "Conditions générales d'utilisation",
  intro: `Dernière mise à jour : ${LEGAL_CONFIG.version}. En créant un compte, tu acceptes ces conditions.`,
  sections: [
    {
      title: "1. Qui sommes-nous",
      paragraphs: [
        `${LEGAL_CONFIG.appName} est une application d'assistant perso pour entrepreneurs et indépendants : agenda, journal, finances, nutrition, priorités de la semaine et chat avec une assistante IA.`,
        ...(publisherLines.length ? [`Éditeur : ${publisherLines.join(" — ")}.`] : []),
      ],
    },
    {
      title: "2. Ton compte",
      bullets: [
        "Tu dois avoir 18 ans ou plus et fournir une adresse email valide.",
        "Tu es responsable de la confidentialité de ton mot de passe.",
        "Un compte est personnel : ne le partage pas.",
      ],
    },
    {
      title: "3. Essai gratuit et abonnement",
      bullets: [
        `Essai gratuit de ${LEGAL_CONFIG.trialDays} jours, sans carte bancaire, avec accès à toutes les fonctions.`,
        `Ensuite, l'abonnement coûte ${LEGAL_CONFIG.priceLabel} TTC, sans engagement, payé par carte via Stripe.`,
        "Tu peux résilier à tout moment depuis la page Abonnement ; l'accès reste actif jusqu'à la fin de la période déjà payée.",
        "Sans abonnement actif à la fin de l'essai, les fonctions IA sont suspendues ; tes données restent consultables et exportables.",
        "Tout changement de prix t'est annoncé à l'avance et ne s'applique qu'à la période suivante.",
      ],
    },
    {
      title: "4. L'assistante IA : ce qu'elle est et n'est pas",
      paragraphs: [
        "Les réponses sont générées par une intelligence artificielle. Elles peuvent contenir des erreurs : vérifie les informations importantes (rendez-vous, montants, dates, quantités).",
        "Claré n'est ni un médecin, ni un diététicien, ni un conseiller financier, comptable ou juridique. Les plans repas, calories et conseils sont indicatifs et ne remplacent pas l'avis d'un professionnel, en particulier en cas de pathologie, d'allergie sévère ou de régime médical.",
        "Claré ne peut pas connaître d'informations en temps réel (trafic, horaires, prix actuels).",
      ],
    },
    {
      title: "5. Usage acceptable",
      bullets: [
        "Pas d'usage illégal, abusif ou visant à perturber le service.",
        "Pas de tentative d'accès aux données d'autres utilisateurs ni de contournement des limites techniques.",
        "Un quota quotidien de messages protège le service contre les abus.",
      ],
    },
    {
      title: "6. Tes contenus et tes données",
      paragraphs: [
        "Tes données t'appartiennent. Tu nous autorises seulement à les traiter pour faire fonctionner le service, comme décrit dans la politique de confidentialité. Tu peux les exporter ou supprimer ton compte à tout moment depuis Réglages.",
      ],
    },
    {
      title: "7. Disponibilité et responsabilité",
      paragraphs: [
        "Nous faisons de notre mieux pour que le service soit disponible, sans garantie d'accès ininterrompu (maintenance, incident d'un prestataire).",
        "Dans les limites permises par la loi, notre responsabilité ne couvre pas les décisions que tu prends à partir des suggestions de l'IA ni les dommages indirects. Les droits que la loi te reconnaît en tant que consommateur restent intacts.",
      ],
    },
    {
      title: "8. Fin du contrat",
      paragraphs: [
        "Tu peux supprimer ton compte à tout moment. Nous pouvons suspendre un compte en cas de manquement grave à ces conditions, après t'avoir prévenu lorsque c'est possible.",
      ],
    },
    {
      title: "9. Modifications, droit applicable",
      paragraphs: [
        "Ces conditions peuvent évoluer ; en cas de changement important, tu en seras informé dans l'application. Elles sont soumises au droit français. En cas de litige, tu peux recourir à un médiateur de la consommation ; à défaut d'accord amiable, les tribunaux compétents sont ceux prévus par la loi.",
        contactLine,
      ],
    },
  ],
};

export const PRIVACY: LegalDoc = {
  slug: "privacy",
  title: "Politique de confidentialité",
  intro: `Dernière mise à jour : ${LEGAL_CONFIG.version}. Voici, simplement, quelles données ${LEGAL_CONFIG.appName} traite, pourquoi, et comment garder le contrôle.`,
  sections: [
    {
      title: "1. Responsable du traitement",
      paragraphs: [publisherLines.length ? `${publisherLines.join(" — ")}.` : `${LEGAL_CONFIG.appName} (éditeur de l'application).`, contactLine],
    },
    {
      title: "2. Les données que tu nous confies",
      bullets: [
        "Compte : adresse email, mot de passe (stocké sous forme chiffrée, jamais lisible).",
        "Profil : prénom, activité, objectifs, rythme de travail, sport, équipements et temps de cuisine.",
        "Données de santé et de mode de vie, si tu les renseignes : régime alimentaire, allergies et aliments à éviter, objectif calorique. Ces informations peuvent être sensibles (santé, convictions religieuses) : elles ne sont utilisées que pour personnaliser tes plans repas et conseils, avec ton consentement donné en les saisissant. Tu peux les modifier ou les effacer à tout moment.",
        "Contenus : agenda, tâches, journal, humeur et énergie, finances (revenus et dépenses que tu saisis), idées, lieux, messages avec l'assistante.",
        "Abonnement : statut et dates d'abonnement. Les données de carte bancaire sont gérées par Stripe et ne passent jamais par nos serveurs.",
      ],
    },
    {
      title: "3. Pourquoi nous les utilisons",
      bullets: [
        "Fournir le service que tu as demandé (exécution du contrat) : afficher ton agenda, générer tes plans, répondre dans le chat.",
        "Gérer ton abonnement et prévenir les abus (intérêt légitime, obligations légales).",
        "Fonctions facultatives, uniquement si tu les actives : synchronisation Google Agenda (consentement).",
        "Nous ne vendons pas tes données et nous n'affichons aucune publicité ciblée.",
      ],
    },
    {
      title: "4. Qui les traite pour nous",
      bullets: [
        "Supabase — base de données et authentification, hébergées dans l'Union européenne.",
        "Anthropic — modèle d'IA qui rédige les réponses : les éléments nécessaires à ta demande (par exemple ton agenda de la semaine ou ton profil) lui sont transmis au moment de générer une réponse. Ces échanges transitent par nos serveurs ; ils ne sont pas chiffrés de bout en bout, puisque l'IA doit pouvoir les lire pour te répondre.",
        "Stripe — paiement de l'abonnement.",
        "Google — uniquement si tu connectes Google Agenda.",
        "Vercel — hébergement de l'application web.",
        "Certains de ces prestataires peuvent traiter des données hors de l'Union européenne ; ces transferts sont encadrés par les garanties prévues par le RGPD.",
      ],
    },
    {
      title: "5. Combien de temps",
      paragraphs: [
        "Tes données sont conservées tant que ton compte existe. Quand tu supprimes ton compte (Réglages), tes données sont effacées. Certaines informations de facturation peuvent être conservées par Stripe le temps imposé par la loi comptable.",
      ],
    },
    {
      title: "6. Tes droits",
      bullets: [
        "Accès et portabilité : bouton « Exporter mes données » dans Réglages (fichier JSON).",
        "Rectification : modifie ton profil et tes contenus directement.",
        "Effacement : « Supprimer mon compte » dans Réglages.",
        "Opposition, limitation, retrait du consentement : écris-nous.",
        "Réclamation : tu peux saisir la CNIL (cnil.fr).",
      ],
      paragraphs: [contactLine],
    },
    {
      title: "7. Cookies et traceurs",
      paragraphs: [
        "Claré n'utilise que le stockage strictement nécessaire au fonctionnement (session de connexion, préférences d'affichage). Aucun cookie publicitaire, aucun traceur de suivi comportemental.",
      ],
    },
    {
      title: "8. Sécurité",
      paragraphs: [
        "Connexions chiffrées (HTTPS), accès aux données limité à ton compte par des règles d'isolation en base, mots de passe chiffrés. Aucun service en ligne n'étant infaillible, nous te recommandons un mot de passe unique et robuste.",
      ],
    },
    {
      title: "9. Mises à jour",
      paragraphs: ["Si cette politique change de façon importante, nous te le signalerons dans l'application."],
    },
  ],
};

export const MENTIONS: LegalDoc = {
  slug: "mentions-legales",
  title: "Mentions légales",
  intro: `Informations sur l'éditeur du service ${LEGAL_CONFIG.appName}.`,
  sections: [
    {
      title: "Éditeur",
      paragraphs: publisherLines.length > 0 ? publisherLines : ["Informations de l'éditeur en cours de publication."],
    },
    { title: "Contact", paragraphs: [contactLine] },
    {
      title: "Hébergement et services",
      paragraphs: ["Application hébergée par Vercel Inc. ; données stockées chez Supabase ; paiements traités par Stripe ; assistant propulsé par Anthropic."],
    },
  ],
};

export const LEGAL_DOCS: Record<LegalDoc["slug"], LegalDoc> = { cgu: CGU, privacy: PRIVACY, "mentions-legales": MENTIONS };
