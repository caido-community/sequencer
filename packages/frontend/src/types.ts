import { type Caido } from "@caido/sdk-frontend";
import { type API } from "backend";

export type FrontendSDK = Caido<API, Record<string, never>>;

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
} from "backend";
