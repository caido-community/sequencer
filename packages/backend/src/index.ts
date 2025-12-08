import type { DefineAPI, SDK } from "caido:plugin";
import { RequestSpec } from "caido:utils";

import {
  calculatePredictabilityScore,
  detectCharacterSet,
  generateKeyFindings,
  generateRecommendation,
  getSecurityRating,
  runAllTests,
} from "./statistics";
import type {
  AnalysisResult,
  ExtractionConfig,
  ReplayConfig,
  ReplayStatus,
  Result,
  Session,
  SessionSummary,
  StoredRequest,
  StoredResponse,
  TestStatus,
  Token,
} from "./types";

const sessions: Map<string, Session> = new Map();
const replayAbortControllers: Map<string, boolean> = new Map();

function generateId(): string {
  return Math.random().toString(36).substring(2, 15);
}

function extractToken(
  content: string,
  config: ExtractionConfig,
): string | undefined {
  if (config.method === "regex") {
    const match = content.match(new RegExp(config.pattern));
    return match?.[1] ?? match?.[0];
  }

  if (config.method === "header") {
    const headerMatch = content.match(
      new RegExp(`${config.pattern}:\\s*([^\\r\\n]+)`, "i"),
    );
    return headerMatch?.[1];
  }

  if (config.method === "cookie") {
    const cookieMatch = content.match(
      new RegExp(`Set-Cookie:[^\\r\\n]*${config.pattern}=([^;\\r\\n]+)`, "i"),
    );
    if (cookieMatch?.[1] !== undefined) {
      return cookieMatch[1];
    }
    const inlineCookie = content.match(
      new RegExp(`${config.pattern}=([^;&\\s\\r\\n]+)`),
    );
    return inlineCookie?.[1];
  }

  if (config.method === "position") {
    const start = config.startPosition ?? 0;
    const end = config.endPosition ?? content.length;
    if (start >= 0 && end > start && end <= content.length) {
      return content.substring(start, end);
    }
    return undefined;
  }

  if (config.method === "jsonpath") {
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (jsonMatch !== null) {
      try {
        const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
        const path = config.pattern.replace(/^\$\.?/, "").split(".");
        let current: unknown = parsed;
        for (const key of path) {
          if (
            current !== undefined &&
            typeof current === "object" &&
            current !== null
          ) {
            current = (current as Record<string, unknown>)[key];
          } else {
            return undefined;
          }
        }
        return typeof current === "string" ? current : String(current);
      } catch {
        return undefined;
      }
    }
  }

  return undefined;
}

function createSession(
  sdk: SDK,
  name: string,
  requestData?: StoredRequest,
  responseData?: StoredResponse,
): Result<Session> {
  const session: Session = {
    id: generateId(),
    name,
    createdAt: Date.now(),
    tokens: [],
    storedRequest: requestData,
    storedResponse: responseData,
    replayConfig: {
      count: 100,
      delayMs: 0,
      threads: 1,
    },
    replayStatus: {
      isRunning: false,
      completed: 0,
      total: 0,
      errors: 0,
    },
  };

  sessions.set(session.id, session);
  sdk.console.log(
    `Session created: ${session.id}${responseData ? " (with response)" : ""}`,
  );

  return { kind: "Ok", value: session };
}

function getSession(sdk: SDK, sessionId: string): Result<Session> {
  const session = sessions.get(sessionId);
  if (session === undefined) {
    return { kind: "Error", error: "Session introuvable" };
  }
  return { kind: "Ok", value: session };
}

function getSessions(sdk: SDK): Result<SessionSummary[]> {
  const summaries: SessionSummary[] = Array.from(sessions.values()).map(
    (session) => ({
      id: session.id,
      name: session.name,
      createdAt: session.createdAt,
      tokenCount: session.tokens.length,
      overallStatus: session.analysis?.overallStatus,
      hasRequest: session.storedRequest !== undefined,
      isReplaying: session.replayStatus.isRunning,
    }),
  );

  return { kind: "Ok", value: summaries };
}

function deleteSession(sdk: SDK, sessionId: string): Result<boolean> {
  replayAbortControllers.set(sessionId, true);
  const deleted = sessions.delete(sessionId);
  if (!deleted) {
    return { kind: "Error", error: "Session introuvable" };
  }
  sdk.console.log(`Session deleted: ${sessionId}`);
  return { kind: "Ok", value: true };
}

function renameSession(
  sdk: SDK,
  sessionId: string,
  newName: string,
): Result<Session> {
  const session = sessions.get(sessionId);
  if (session === undefined) {
    return { kind: "Error", error: "Session not found" };
  }

  session.name = newName;
  sdk.console.log(`Session renamed: ${sessionId} to "${newName}"`);

  return { kind: "Ok", value: session };
}

function setStoredRequest(
  sdk: SDK,
  sessionId: string,
  requestData: StoredRequest,
): Result<Session> {
  const session = sessions.get(sessionId);
  if (session === undefined) {
    return { kind: "Error", error: "Session introuvable" };
  }

  session.storedRequest = requestData;
  sdk.console.log(`Request stored for session ${sessionId}`);

  return { kind: "Ok", value: session };
}

function setExtractionConfig(
  sdk: SDK,
  sessionId: string,
  config: ExtractionConfig,
): Result<Session> {
  const session = sessions.get(sessionId);
  if (session === undefined) {
    return { kind: "Error", error: "Session introuvable" };
  }

  session.extractionConfig = config;
  sdk.console.log(`Extraction config updated for session ${sessionId}`);

  return { kind: "Ok", value: session };
}

function setReplayConfig(
  sdk: SDK,
  sessionId: string,
  config: ReplayConfig,
): Result<Session> {
  const session = sessions.get(sessionId);
  if (session === undefined) {
    return { kind: "Error", error: "Session introuvable" };
  }

  session.replayConfig = config;
  return { kind: "Ok", value: session };
}

function startReplay(sdk: SDK, sessionId: string): Result<boolean> {
  const session = sessions.get(sessionId);
  if (session === undefined) {
    return { kind: "Error", error: "Session introuvable" };
  }

  if (session.storedRequest === undefined) {
    return { kind: "Error", error: "Aucune requête stockée" };
  }

  if (session.extractionConfig === undefined) {
    return { kind: "Error", error: "Configuration d'extraction non définie" };
  }

  if (session.replayStatus.isRunning) {
    return { kind: "Error", error: "Replay déjà en cours" };
  }

  const { count, delayMs } = session.replayConfig;
  const request = session.storedRequest;

  session.replayStatus = {
    isRunning: true,
    completed: 0,
    total: count,
    errors: 0,
  };

  replayAbortControllers.set(sessionId, false);

  sdk.console.log(
    `Starting replay for session ${sessionId}: ${count} requests`,
  );

  const runReplay = async () => {
    for (let i = 0; i < count; i++) {
      if (replayAbortControllers.get(sessionId) === true) {
        sdk.console.log(`Replay aborted for session ${sessionId}`);
        break;
      }

      try {
        const protocol = request.tls ? "https" : "http";
        const spec = new RequestSpec(
          `${protocol}://${request.host}:${request.port}${request.path}`,
        );
        spec.setMethod(request.method);

        for (const [name, values] of Object.entries(request.headers)) {
          for (const value of values) {
            spec.setHeader(name, value);
          }
        }

        if (request.body !== undefined) {
          spec.setBody(request.body);
        }

        const result = await sdk.requests.send(spec);

        if (result.response !== undefined) {
          const responseRaw = result.response.getRaw().toText();
          const extracted = extractToken(
            responseRaw,
            session.extractionConfig!,
          );

          if (extracted !== undefined) {
            const token: Token = {
              id: generateId(),
              value: extracted,
              capturedAt: Date.now(),
              source: "replay",
              responseCode: result.response.getCode(),
            };
            session.tokens.push(token);
          }
        }

        session.replayStatus.completed = i + 1;
      } catch (error) {
        session.replayStatus.errors++;
        sdk.console.log(`Replay error: ${error}`);
      }

      if (delayMs > 0 && i < count - 1) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }

    session.replayStatus.isRunning = false;
    replayAbortControllers.delete(sessionId);
    sdk.console.log(
      `Replay completed for session ${sessionId}: ${session.tokens.length} tokens collected`,
    );
  };

  runReplay();

  return { kind: "Ok", value: true };
}

function stopReplay(sdk: SDK, sessionId: string): Result<boolean> {
  const session = sessions.get(sessionId);
  if (session === undefined) {
    return { kind: "Error", error: "Session introuvable" };
  }

  replayAbortControllers.set(sessionId, true);
  sdk.console.log(`Stopping replay for session ${sessionId}`);

  return { kind: "Ok", value: true };
}

function getReplayStatus(sdk: SDK, sessionId: string): Result<ReplayStatus> {
  const session = sessions.get(sessionId);
  if (session === undefined) {
    return { kind: "Error", error: "Session introuvable" };
  }

  return { kind: "Ok", value: session.replayStatus };
}

function addTokensManually(
  sdk: SDK,
  sessionId: string,
  tokenValues: string[],
): Result<number> {
  const session = sessions.get(sessionId);
  if (session === undefined) {
    return { kind: "Error", error: "Session introuvable" };
  }

  let added = 0;
  for (const value of tokenValues) {
    const trimmed = value.trim();
    if (trimmed.length > 0) {
      const token: Token = {
        id: generateId(),
        value: trimmed,
        capturedAt: Date.now(),
        source: "manual",
      };
      session.tokens.push(token);
      added++;
    }
  }

  sdk.console.log(`${added} tokens added manually to session ${sessionId}`);
  return { kind: "Ok", value: added };
}

function runAnalysis(sdk: SDK, sessionId: string): Result<AnalysisResult> {
  const session = sessions.get(sessionId);
  if (session === undefined) {
    return { kind: "Error", error: "Session not found" };
  }

  if (session.tokens.length < 10) {
    return { kind: "Error", error: "Minimum 10 tokens required for analysis" };
  }

  const tokenValues = session.tokens.map((t) => t.value);
  const tests = runAllTests(tokenValues);

  // Calculate predictability score and security rating
  const predictabilityScore = calculatePredictabilityScore(tests);
  const securityRating = getSecurityRating(predictabilityScore);

  // Generate key findings
  const keyFindings = generateKeyFindings(tests);

  // Generate recommendation
  const recommendation = generateRecommendation(
    predictabilityScore,
    securityRating,
    keyFindings,
  );

  // Determine overall status based on security rating
  let overallStatus: TestStatus = "pass";
  if (securityRating === "critical" || securityRating === "weak") {
    overallStatus = "fail";
  } else if (securityRating === "moderate") {
    overallStatus = "weak";
  }

  // Calculate entropy values
  const entropyTest = tests.find((t) => t.name === "Shannon Entropy");
  const totalChars = tokenValues.join("").length;
  const entropyPerChar = entropyTest?.value ?? 0;
  const totalEntropy = entropyPerChar * totalChars;

  // Calculate effective entropy (considering token length and charset)
  const charSetInfo = detectCharacterSet(tokenValues);
  const effectiveEntropy = entropyPerChar * charSetInfo.averageLength;

  const analysis: AnalysisResult = {
    overallStatus,
    predictabilityScore,
    securityRating,
    entropy: totalEntropy,
    entropyPerChar,
    effectiveEntropy,
    tests,
    keyFindings,
    recommendation,
    tokenCount: session.tokens.length,
    analyzedAt: Date.now(),
    characterSetInfo: charSetInfo,
  };

  session.analysis = analysis;
  sdk.console.log(
    `Analysis completed for session ${sessionId}: ${securityRating} (score: ${predictabilityScore})`,
  );

  return { kind: "Ok", value: analysis };
}

function clearTokens(sdk: SDK, sessionId: string): Result<boolean> {
  const session = sessions.get(sessionId);
  if (session === undefined) {
    return { kind: "Error", error: "Session introuvable" };
  }

  session.tokens = [];
  session.analysis = undefined;
  session.replayStatus = {
    isRunning: false,
    completed: 0,
    total: 0,
    errors: 0,
  };
  sdk.console.log(`Tokens cleared for session ${sessionId}`);

  return { kind: "Ok", value: true };
}

function testExtraction(
  sdk: SDK,
  responseContent: string,
  config: ExtractionConfig,
): Result<string | undefined> {
  const extracted = extractToken(responseContent, config);
  return { kind: "Ok", value: extracted };
}

export type API = DefineAPI<{
  createSession: typeof createSession;
  getSession: typeof getSession;
  getSessions: typeof getSessions;
  deleteSession: typeof deleteSession;
  renameSession: typeof renameSession;
  setStoredRequest: typeof setStoredRequest;
  setExtractionConfig: typeof setExtractionConfig;
  setReplayConfig: typeof setReplayConfig;
  startReplay: typeof startReplay;
  stopReplay: typeof stopReplay;
  getReplayStatus: typeof getReplayStatus;
  addTokensManually: typeof addTokensManually;
  runAnalysis: typeof runAnalysis;
  clearTokens: typeof clearTokens;
  testExtraction: typeof testExtraction;
}>;

export function init(sdk: SDK<API>) {
  sdk.api.register("createSession", createSession);
  sdk.api.register("getSession", getSession);
  sdk.api.register("getSessions", getSessions);
  sdk.api.register("deleteSession", deleteSession);
  sdk.api.register("renameSession", renameSession);
  sdk.api.register("setStoredRequest", setStoredRequest);
  sdk.api.register("setExtractionConfig", setExtractionConfig);
  sdk.api.register("setReplayConfig", setReplayConfig);
  sdk.api.register("startReplay", startReplay);
  sdk.api.register("stopReplay", stopReplay);
  sdk.api.register("getReplayStatus", getReplayStatus);
  sdk.api.register("addTokensManually", addTokensManually);
  sdk.api.register("runAnalysis", runAnalysis);
  sdk.api.register("clearTokens", clearTokens);
  sdk.api.register("testExtraction", testExtraction);
}

export type {
  AnalysisResult,
  ExtractionConfig,
  ExtractionMethod,
  KeyFinding,
  ReplayConfig,
  ReplayStatus,
  Result,
  Session,
  SessionSummary,
  StoredRequest,
  StoredResponse,
  TestResult,
  TestStatus,
  Token,
} from "./types";
