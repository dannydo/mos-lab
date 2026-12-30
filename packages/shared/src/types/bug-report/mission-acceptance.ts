/** Gate 1. Each line is mandatory and its index belongs to a single approved plan. */
export interface MissionBrief {
  outcome: string;
  audience: string;
  path: string;
  criteria: string[];
  questions: string[];
  answers: string[];
  sourceStamp: string;
  warning?: string;
}

export interface MissionProbe {
  steps: string[];
  visible: string[];
}

export interface MissionAssessment {
  reviewer: string;
  patchHash: string;
  checks: Array<{
    criterion: string;
    observed: string;
    passed: boolean;
    probe: MissionProbe;
  }>;
  screenshots?: string[];
}

export interface MissionAcceptance {
  path: string;
  checks: MissionAssessment['checks'];
}

export interface MissionReview {
  url: string;
  checks: Pick<MissionAssessment['checks'][number], 'criterion' | 'observed'>[];
  screenshots: string[];
}

export interface MissionLiveResult {
  manifestDigest: string;
  checks: Array<{ criterion: string; observed: string[] }>;
}

export function isMissionPath(path: unknown): path is string {
  return (
    typeof path === 'string' &&
    path.length <= 180 &&
    /^\/(?:dashboard\/[\w-]+|ios-app|chat)(?:\/[\w-]+)*(?:\?(?:tab|mode|view)=[\w-]+)?$/.test(path)
  );
}

export function validMissionBrief(brief?: MissionBrief): brief is MissionBrief {
  if (!brief || !isMissionPath(brief.path)) return false;
  const text = (value: unknown, max: number) =>
    typeof value === 'string' && value.trim().length >= 3 && value.length <= max;
  const lines = (items: unknown, max: number): items is string[] =>
    Array.isArray(items) && items.length <= max && items.every((item) => text(item, 240));
  return (
    text(brief.outcome, 180) &&
    text(brief.audience, 240) &&
    lines(brief.criteria, 12) &&
    brief.criteria.length > 0 &&
    new Set(brief.criteria.map((item) => item.trim().toLowerCase())).size === brief.criteria.length &&
    lines(brief.questions, 5) &&
    lines(brief.answers, 5) &&
    brief.answers.length === brief.questions.length &&
    text(brief.sourceStamp, 100)
  );
}
