export type Tone = 'rustig' | 'energiek' | 'speels';
export type Format = 'tips' | 'mythe' | 'voor-na' | 'vraag';
export type Purpose = 'hook' | 'punt' | 'bewijs' | 'cta';

export interface TrendCandidate { topicId: string; topic: string; score: number; reasons: string[] }
export interface Trend { topicId: string; topic: string; score: number; reasons: string[]; sources: string[]; candidates: TrendCandidate[] }

export interface Strategy { audience: string; goal: string; tone: Tone; hookStyle: string; keyMessage: string; cta: string; notes: string }

export interface Beat { id: string; purpose: Purpose; seconds: number }
export interface Plan { format: Format; targetSeconds: number; beats: Beat[] }

export interface ScriptLine { id: string; purpose: Purpose; /** short on-screen headline */ short: string; /** full sentence shown as subtitle */ text: string; seconds: number }
export interface Script { title: string; format: Format; lines: ScriptLine[]; totalSeconds: number; wordCount: number }

export interface Palette { bg1: string; bg2: string; accent: string; ink: string }
export interface Scene { id: string; seconds: number; headline: string; sub: string; caption: string; palette: Palette; motion: 'zoom' | 'slide' | 'pulse'; kind: 'hook' | 'content' | 'cta' }
export interface Storyboard { scenes: Scene[]; totalSeconds: number; mood: Tone }

export interface Post { title: string; caption: string; hashtags: string[] }

export interface QcCheck { id: string; label: string; ok: boolean; detail: string }
export interface QcIssue { id: string; message: string; /** which agent has to redo its work */ fixStage: string }
export interface QcResult { passed: boolean; score: number; checks: QcCheck[]; issues: QcIssue[] }

/** What the Analytics Agent learned from the owner's decisions; the Trend Researcher and Strategist read it. */
export interface Insights {
  topicWeights: Record<string, number>;
  formatWeights: Record<string, number>;
  approved: number; rejected: number; changes: number;
  note: string;
}

/** Everything the agents have produced so far for one production; stored as JSON on the production. */
export interface ProductionContext {
  trend?: Trend;
  strategy?: Strategy;
  plan?: Plan;
  script?: Script;
  storyboard?: Storyboard;
  render?: { dir: string; scenes: { id: string; file: string; seconds: number }[] };
  audio?: { file: string; mood: Tone; bpm: number; key: string; seconds: number; license: string; source: string };
  edit?: { file: string; srt: string; thumb: string; seconds: number };
  post?: Post;
  qc?: QcResult;
  /** topics the owner turned down, so they are not picked again straight away */
  avoidTopics?: string[];
}

export interface Provider {
  name: string;
  paid: boolean;
  strategy(i: { trend: Trend; insights: Insights; feedback?: string }, seed: number): Promise<Strategy>;
  script(i: { trend: Trend; strategy: Strategy; plan: Plan; feedback?: string }, seed: number): Promise<Script>;
  post(i: { trend: Trend; strategy: Strategy; script: Script }, seed: number): Promise<Post>;
}
