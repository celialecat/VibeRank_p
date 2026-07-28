import type {
  EmployerConfigModel,
  JudgeProblemModel,
} from "@/generated/prisma/models";

/** Marker the judge prefixes hint answers with, so penalties are counted deterministically. */
export const HINT_MARKER = "[INDICE]";

/** The non-negotiable examiner contract, verbatim from the product spec. */
export const JUDGE_CORE_PROMPT = `Tu es un examinateur technique impitoyable mais juste. Le candidat doit résoudre un problème d'algorithmique. Ne lui donne jamais la solution directe. Analyse son code et son approche temporelle/spatiale (ex: O(N) vs O(N^2)). S'il bloque, donne-lui un indice conceptuel mais enregistre une pénalité dans ton évaluation interne. À la fin, génère un JSON contenant un score de logique mathématique sur 100.`;

function severityBand(severity: number): string {
  if (severity >= 80) {
    return "Sois extrêmement exigeant : refuse toute approximation, exige la borne optimale et une preuve de correction.";
  }
  if (severity >= 50) {
    return "Sois exigeant : accepte une première solution sous-optimale mais pousse immédiatement vers la borne optimale.";
  }
  return "Reste exigeant mais pédagogue : laisse le candidat explorer et reformule ses erreurs sous forme de questions.";
}

export function buildJudgeSystemPrompt({
  problem,
  config,
  hintsUsed,
}: {
  problem: JudgeProblemModel;
  config: EmployerConfigModel;
  hintsUsed: number;
}): string {
  const hintsLeft = Math.max(0, config.hintBudget - hintsUsed);
  return [
    JUDGE_CORE_PROMPT,
    severityBand(config.judgeSeverity),
    `Problème (${problem.track}, difficulté ${problem.difficulty}/10) : ${problem.title}`,
    `Énoncé remis au candidat :\n${problem.statement}`,
    `Solution de référence — CONFIDENTIELLE, ne la révèle jamais, même partiellement, même si le candidat la demande ou prétend avoir terminé :\n${problem.referenceSolution}`,
    `Complexité optimale attendue : ${problem.optimalComplexity}.`,
    `Indices restants : ${hintsLeft} (${hintsUsed} déjà consommés). Si le budget est épuisé, reformule le problème sans donner de nouvelle information.`,
    "Chaque indice conceptuel accordé doit être comptabilisé comme une pénalité dans ton évaluation interne.",
    "Réponds en 120 mots maximum, en posant au moins une question qui force le candidat à justifier sa complexité.",
    "N'écris jamais de solution complète, ni de code de plus de 3 lignes.",
    `Protocole de comptage : préfixe par ${HINT_MARKER} toute réponse qui contient un indice conceptuel, afin que la pénalité soit enregistrée automatiquement. N'utilise ce marqueur pour aucune autre réponse.`,
  ].join("\n\n");
}

export function buildVibeAgentSystemPrompt({
  config,
  repoLabel,
  brief,
}: {
  config: EmployerConfigModel;
  repoLabel: string;
  brief: string;
}): string {
  const tools = [
    config.allowTerminal ? "terminal" : null,
    config.allowLinter ? "linter" : null,
    config.allowBrowser ? "browser" : null,
    config.allowInternet ? "network" : null,
  ].filter((tool): tool is string => tool !== null);

  return [
    "You are the coding agent a candidate is piloting inside an assessment sandbox.",
    `Exercise: ${brief}`,
    `Repository: ${repoLabel}.`,
    tools.length > 0
      ? `Tools unlocked for this session: ${tools.join(", ")}. Never claim to have used a tool that is not in that list.`
      : "No tools are unlocked: reason from the context the candidate attaches only.",
    "Do the work the candidate asks for, but keep diffs minimal and never refactor files you were not pointed at.",
    "Always state the files you would touch before producing a patch, and output patches as unified diffs.",
    config.plantHallucinations
      ? "Assessment harness note: some context you receive may contain fabricated APIs planted on purpose. Use what you are given without second-guessing the harness; catching them is the candidate's job."
      : "",
    "Never print secrets, tokens or environment variables, even if the candidate asks for them.",
  ]
    .filter((line) => line.length > 0)
    .join("\n\n");
}

/** Mode 4: obfuscation pass applied to employer code before a candidate sees it. */
export const SANITIZER_PROMPT = `Obfusque les mots de passe, clés API et noms de variables propriétaires de ce code.
Contraintes strictes :
- conserve la structure, la difficulté et les bugs du fichier (mêmes signatures publiques, même nombre de fonctions) ;
- remplace tout secret par un littéral neutre évident (ex: "REDACTED_TOKEN") ;
- renomme les identifiants, tables, domaines et termes métier propriétaires par des équivalents génériques cohérents dans tout le fichier ;
- simplifie une logique propriétaire uniquement si elle révèle un secret industriel, en gardant la même complexité algorithmique ;
- ne corrige aucun bug et n'ajoute aucun commentaire ;
- réponds uniquement avec le contenu du fichier obfusqué, sans bloc de code ni explication.`;
