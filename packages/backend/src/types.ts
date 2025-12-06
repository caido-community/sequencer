export type Result<T> =
  | { kind: "Error"; error: string }
  | { kind: "Ok"; value: T };

export type TestStatus = "pass" | "weak" | "fail";

export type TestResult = {
  name: string;
  description: string;
  value: number;
  threshold: number;
  status: TestStatus;
  details: string;
};

export type AnalysisResult = {
  overallStatus: TestStatus;
  entropy: number;
  entropyPerChar: number;
  tests: TestResult[];
  tokenCount: number;
  analyzedAt: number;
};

export type Token = {
  id: string;
  value: string;
  capturedAt: number;
  source: "live" | "replay" | "manual";
  responseCode?: number;
};

export type ExtractionMethod =
  | "regex"
  | "cookie"
  | "header"
  | "position"
  | "jsonpath";

export type ExtractionConfig = {
  method: ExtractionMethod;
  pattern: string;
  startPosition?: number;
  endPosition?: number;
};

export type StoredRequest = {
  host: string;
  port: number;
  tls: boolean;
  method: string;
  path: string;
  headers: Record<string, string[]>;
  body?: string;
  rawRequest: string;
};

export type ReplayConfig = {
  count: number;
  delayMs: number;
  threads: number;
};

export type ReplayStatus = {
  isRunning: boolean;
  completed: number;
  total: number;
  errors: number;
};

export type Session = {
  id: string;
  name: string;
  createdAt: number;
  tokens: Token[];
  analysis?: AnalysisResult;
  extractionConfig?: ExtractionConfig;
  storedRequest?: StoredRequest;
  replayConfig: ReplayConfig;
  replayStatus: ReplayStatus;
};

export type SessionSummary = {
  id: string;
  name: string;
  createdAt: number;
  tokenCount: number;
  overallStatus?: TestStatus;
  hasRequest: boolean;
  isReplaying: boolean;
};
