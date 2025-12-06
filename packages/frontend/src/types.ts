import { type Caido } from "@caido/sdk-frontend";
import { type API } from "backend";

export type FrontendSDK = Caido<API, Record<string, never>>;

export type {
  AnalysisResult,
  ExtractionConfig,
  ExtractionMethod,
  ReplayConfig,
  ReplayStatus,
  Result,
  Session,
  SessionSummary,
  StoredRequest,
  TestResult,
  TestStatus,
  Token,
} from "backend";
