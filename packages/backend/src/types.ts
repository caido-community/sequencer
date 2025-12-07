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
  recommendation?: string;
};

export type KeyFinding = {
  status: TestStatus;
  message: string;
  impact: "critical" | "high" | "medium" | "low";
};

export type AnalysisResult = {
  overallStatus: TestStatus;
  predictabilityScore: number; // 0-100, higher = more predictable (bad)
  securityRating: "secure" | "moderate" | "weak" | "critical";
  entropy: number;
  entropyPerChar: number;
  effectiveEntropy: number; // Actual randomness bits
  tests: TestResult[];
  keyFindings: KeyFinding[];
  recommendation: string;
  tokenCount: number;
  analyzedAt: number;
  characterSetInfo: {
    uniqueChars: number;
    charset: string; // "hex", "base64", "alphanumeric", "numeric", "mixed"
    averageLength: number;
  };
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

export type StoredResponse = {
  statusCode: number;
  statusMessage: string;
  headers: Record<string, string[]>;
  body?: string;
  rawResponse: string;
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
  storedResponse?: StoredResponse;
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
