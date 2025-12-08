import type { KeyFinding, TestResult, TestStatus } from "./types";

// ============================================================================
// Helper Functions
// ============================================================================

function getStatus(pValue: number, threshold: number = 0.01): TestStatus {
  if (pValue > 0.05) return "pass";
  if (pValue > threshold) return "weak";
  return "fail";
}

function getEntropyStatus(entropy: number): TestStatus {
  if (entropy >= 4.0) return "pass";
  if (entropy >= 3.0) return "weak";
  return "fail";
}

function toBinaryString(tokens: string[]): string {
  return tokens
    .map((token) =>
      token
        .split("")
        .map((char) => char.charCodeAt(0).toString(2).padStart(8, "0"))
        .join(""),
    )
    .join("");
}

function erfcc(x: number): number {
  const z = Math.abs(x);
  const t = 1.0 / (1.0 + 0.5 * z);
  const ans =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t *
                                  (1.48851587 +
                                    t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return x >= 0 ? ans : 2.0 - ans;
}

function gammaCDF(x: number, a: number): number {
  if (x <= 0) return 0;
  if (a <= 0) return 1;

  const gammaLn = (z: number): number => {
    const c = [
      76.1800917295, -86.5053203294, 24.0140982408, -1.2317395725,
      0.0012086509739, -5.395239385e-6,
    ];
    let y = z;
    let tmp = z + 5.5;
    tmp -= (z + 0.5) * Math.log(tmp);
    let ser = 1.00000000019;
    for (let j = 0; j < 6; j++) {
      ser += c[j]! / ++y;
    }
    return -tmp + Math.log((2.50662827463 * ser) / z);
  };

  const gammaIncomplete = (a: number, x: number): number => {
    const maxIterations = 200;
    const epsilon = 1e-10;

    if (x < a + 1) {
      let sum = 1 / a;
      let term = sum;
      for (let n = 1; n < maxIterations; n++) {
        term *= x / (a + n);
        sum += term;
        if (Math.abs(term) < epsilon) break;
      }
      return sum * Math.exp(-x + a * Math.log(x) - gammaLn(a));
    } else {
      let b = x + 1 - a;
      let c = 1 / 1e-30;
      let d = 1 / b;
      let h = d;
      for (let i = 1; i < maxIterations; i++) {
        const an = -i * (i - a);
        b += 2;
        d = an * d + b;
        if (Math.abs(d) < 1e-30) d = 1e-30;
        c = b + an / c;
        if (Math.abs(c) < 1e-30) c = 1e-30;
        d = 1 / d;
        const del = d * c;
        h *= del;
        if (Math.abs(del - 1) < epsilon) break;
      }
      return 1 - Math.exp(-x + a * Math.log(x) - gammaLn(a)) * h;
    }
  };

  return gammaIncomplete(a, x);
}

// ============================================================================
// Statistical Tests
// ============================================================================

function frequencyTest(tokens: string[]): TestResult {
  const binary = toBinaryString(tokens);
  const n = binary.length;

  if (n === 0) {
    return {
      name: "Frequency (Monobit)",
      description: "Checks if the proportion of 1s and 0s is balanced",
      value: 0,
      threshold: 0.01,
      status: "fail",
      details: "Not enough data",
      recommendation: "Collect more tokens for analysis",
    };
  }

  let sum = 0;
  for (const bit of binary) {
    sum += bit === "1" ? 1 : -1;
  }

  const sObs = Math.abs(sum) / Math.sqrt(n);
  const pValue = erfcc(sObs / Math.sqrt(2));

  let recommendation = "Bit distribution is balanced";
  if (pValue <= 0.05) {
    recommendation = "Unbalanced bit distribution indicates weak randomness";
  }

  return {
    name: "Frequency (Monobit)",
    description: "Checks if the proportion of 1s and 0s is balanced",
    value: pValue,
    threshold: 0.01,
    status: getStatus(pValue),
    details: `p-value: ${pValue.toFixed(6)}, S_obs: ${sObs.toFixed(4)}`,
    recommendation,
  };
}

function runsTest(tokens: string[]): TestResult {
  const binary = toBinaryString(tokens);
  const n = binary.length;

  if (n < 100) {
    return {
      name: "Runs Test",
      description: "Checks the oscillation between 0 and 1 bits",
      value: 0,
      threshold: 0.01,
      status: "fail",
      details: "Minimum 100 bits required",
      recommendation: "Collect more tokens (at least 13 tokens)",
    };
  }

  let ones = 0;
  for (const bit of binary) {
    if (bit === "1") ones++;
  }

  const pi = ones / n;

  if (Math.abs(pi - 0.5) >= 2 / Math.sqrt(n)) {
    return {
      name: "Runs Test",
      description: "Checks the oscillation between 0 and 1 bits",
      value: 0,
      threshold: 0.01,
      status: "fail",
      details: "Frequency test must pass first",
      recommendation: "Fix bit frequency balance before runs analysis",
    };
  }

  let runs = 1;
  for (let i = 1; i < n; i++) {
    if (binary[i] !== binary[i - 1]) runs++;
  }

  const expectedRuns = 2 * n * pi * (1 - pi);
  const variance = 2 * n * pi * (1 - pi) * (1 - 2 * pi * (1 - pi));
  const zScore = (runs - expectedRuns) / Math.sqrt(variance);
  const pValue = erfcc(Math.abs(zScore) / Math.sqrt(2));

  let recommendation = "Good oscillation pattern";
  if (pValue <= 0.05) {
    recommendation = "Predictable bit patterns detected";
  }

  return {
    name: "Runs Test",
    description: "Checks the oscillation between 0 and 1 bits",
    value: pValue,
    threshold: 0.01,
    status: getStatus(pValue),
    details: `p-value: ${pValue.toFixed(6)}, Runs: ${runs}, Expected: ${expectedRuns.toFixed(0)}`,
    recommendation,
  };
}

function chiSquareTest(tokens: string[]): TestResult {
  const allChars = tokens.join("");
  const n = allChars.length;

  if (n < 50) {
    return {
      name: "Chi-Square",
      description: "Checks uniform distribution of characters",
      value: 0,
      threshold: 0.01,
      status: "fail",
      details: "Minimum 50 characters required",
      recommendation: "Collect more tokens for analysis",
    };
  }

  const freq: Record<string, number> = {};
  for (const char of allChars) {
    freq[char] = (freq[char] ?? 0) + 1;
  }

  const uniqueChars = Object.keys(freq).length;
  const expected = n / uniqueChars;

  let chiSquare = 0;
  for (const count of Object.values(freq)) {
    chiSquare += Math.pow(count - expected, 2) / expected;
  }

  const df = uniqueChars - 1;
  const pValue = 1 - gammaCDF(chiSquare / 2, df / 2);

  let recommendation = "Character distribution is uniform";
  if (pValue <= 0.05) {
    recommendation = "Some characters appear more frequently than others";
  }

  return {
    name: "Chi-Square",
    description: "Checks uniform distribution of characters",
    value: pValue,
    threshold: 0.01,
    status: getStatus(pValue),
    details: `p-value: ${pValue.toFixed(6)}, χ²: ${chiSquare.toFixed(4)}, Unique chars: ${uniqueChars}`,
    recommendation,
  };
}

function shannonEntropy(tokens: string[]): TestResult {
  const allChars = tokens.join("");
  const n = allChars.length;

  if (n === 0) {
    return {
      name: "Shannon Entropy",
      description: "Measures bits of entropy per character",
      value: 0,
      threshold: 3.5,
      status: "fail",
      details: "No data",
      recommendation: "Collect tokens for analysis",
    };
  }

  const freq: Record<string, number> = {};
  for (const char of allChars) {
    freq[char] = (freq[char] ?? 0) + 1;
  }

  let entropy = 0;
  for (const count of Object.values(freq)) {
    const p = count / n;
    if (p > 0) {
      entropy -= p * Math.log2(p);
    }
  }

  const uniqueChars = Object.keys(freq).length;
  const maxEntropy = Math.log2(uniqueChars);
  const normalizedEntropy = maxEntropy > 0 ? entropy / maxEntropy : 0;

  let recommendation = "Good entropy level";
  if (entropy < 3.0) {
    recommendation = "Low entropy - token is highly predictable";
  } else if (entropy < 4.0) {
    recommendation = "Moderate entropy - consider using stronger randomness";
  }

  return {
    name: "Shannon Entropy",
    description: "Measures bits of entropy per character",
    value: entropy,
    threshold: 3.5,
    status: getEntropyStatus(entropy),
    details: `Entropy: ${entropy.toFixed(4)} bits/char, Max: ${maxEntropy.toFixed(4)}, Efficiency: ${(normalizedEntropy * 100).toFixed(1)}%`,
    recommendation,
  };
}

function characterDistribution(tokens: string[]): TestResult {
  const allChars = tokens.join("");
  const n = allChars.length;

  if (n < 50) {
    return {
      name: "Character Distribution",
      description: "Checks uniformity of character distribution",
      value: 0,
      threshold: 0.15,
      status: "fail",
      details: "Minimum 50 characters required",
      recommendation: "Collect more tokens for analysis",
    };
  }

  const freq: Record<string, number> = {};
  for (const char of allChars) {
    freq[char] = (freq[char] ?? 0) + 1;
  }

  const counts = Object.values(freq);
  const mean = counts.reduce((a, b) => a + b, 0) / counts.length;
  const variance =
    counts.reduce((sum, c) => sum + Math.pow(c - mean, 2), 0) / counts.length;
  const stdDev = Math.sqrt(variance);
  const coefficientOfVariation = mean > 0 ? stdDev / mean : 0;

  let status: TestStatus = "pass";
  if (coefficientOfVariation > 0.3) status = "fail";
  else if (coefficientOfVariation > 0.15) status = "weak";

  let recommendation = "Characters are evenly distributed";
  if (status === "fail") {
    recommendation = "Highly uneven character distribution";
  } else if (status === "weak") {
    recommendation = "Some characters appear more than others";
  }

  return {
    name: "Character Distribution",
    description: "Checks uniformity of character distribution",
    value: coefficientOfVariation,
    threshold: 0.15,
    status,
    details: `CV: ${(coefficientOfVariation * 100).toFixed(2)}%, StdDev: ${stdDev.toFixed(2)}, Mean: ${mean.toFixed(2)}`,
    recommendation,
  };
}

// ============================================================================
// NEW TESTS - Critical for detecting predictable tokens
// ============================================================================

function uniquenessTest(tokens: string[]): TestResult {
  const uniqueTokens = new Set(tokens);
  const uniqueCount = uniqueTokens.size;
  const totalCount = tokens.length;
  const ratio = totalCount > 0 ? uniqueCount / totalCount : 0;

  let status: TestStatus = "pass";
  let recommendation = "All tokens are unique";

  if (ratio < 0.5) {
    status = "fail";
    recommendation =
      "Many duplicate tokens - likely time-based or static generation";
  } else if (ratio < 0.95) {
    status = "weak";
    recommendation = "Some duplicate tokens detected";
  }

  // Find most common duplicates
  const duplicates: Record<string, number> = {};
  for (const token of tokens) {
    duplicates[token] = (duplicates[token] ?? 0) + 1;
  }
  const topDuplicates = Object.entries(duplicates)
    .filter(([_, count]) => count > 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);

  let details = `Unique: ${uniqueCount}/${totalCount} (${(ratio * 100).toFixed(1)}%)`;
  if (topDuplicates.length > 0) {
    details += `, Duplicates: ${topDuplicates.map(([t, c]) => `"${t.substring(0, 10)}..."×${c}`).join(", ")}`;
  }

  return {
    name: "Uniqueness",
    description: "Checks if all tokens are unique",
    value: ratio,
    threshold: 0.95,
    status,
    details,
    recommendation,
  };
}

function sequentialPatternTest(tokens: string[]): TestResult {
  if (tokens.length < 2) {
    return {
      name: "Sequential Pattern",
      description: "Detects incrementing/decrementing patterns",
      value: 0,
      threshold: 0.1,
      status: "pass",
      details: "Not enough tokens",
      recommendation: "Collect more tokens for pattern analysis",
    };
  }

  // Check for numeric sequential patterns
  let numericSequential = 0;
  let numericTokens = 0;

  for (let i = 1; i < tokens.length; i++) {
    const prev = parseInt(tokens[i - 1]!, 10);
    const curr = parseInt(tokens[i]!, 10);
    if (!isNaN(prev) && !isNaN(curr)) {
      numericTokens++;
      if (curr === prev + 1 || curr === prev - 1) {
        numericSequential++;
      }
    }
  }

  // Check for hex sequential patterns
  let hexSequential = 0;
  let hexTokens = 0;

  for (let i = 1; i < tokens.length; i++) {
    const prev = parseInt(tokens[i - 1]!, 16);
    const curr = parseInt(tokens[i]!, 16);
    if (
      !isNaN(prev) &&
      !isNaN(curr) &&
      tokens[i - 1]!.match(/^[0-9a-fA-F]+$/) &&
      tokens[i]!.match(/^[0-9a-fA-F]+$/)
    ) {
      hexTokens++;
      const diff = Math.abs(curr - prev);
      if (diff <= 256) {
        // Allow small increments
        hexSequential++;
      }
    }
  }

  // Check for common prefix/suffix patterns (like UUID1)
  let commonPrefixLen = 0;
  let commonSuffixLen = 0;

  if (tokens.length >= 2) {
    const minLen = Math.min(...tokens.map((t) => t.length));
    const firstToken = tokens[0]!;

    // Find common prefix
    for (let i = 0; i < minLen; i++) {
      const char = firstToken[i];
      if (tokens.every((t) => t[i] === char)) {
        commonPrefixLen++;
      } else {
        break;
      }
    }

    // Find common suffix
    for (let i = 0; i < minLen; i++) {
      const char = firstToken[firstToken.length - 1 - i];
      if (tokens.every((t) => t[t.length - 1 - i] === char)) {
        commonSuffixLen++;
      } else {
        break;
      }
    }
  }

  const avgLen = tokens.reduce((sum, t) => sum + t.length, 0) / tokens.length;
  const fixedRatio = (commonPrefixLen + commonSuffixLen) / avgLen;

  // Calculate overall sequential score
  const numericRatio =
    numericTokens > 0 ? numericSequential / numericTokens : 0;
  const hexRatio = hexTokens > 0 ? hexSequential / hexTokens : 0;
  const sequentialRatio = Math.max(numericRatio, hexRatio, fixedRatio);

  let status: TestStatus = "pass";
  let recommendation = "No sequential patterns detected";

  if (sequentialRatio > 0.5 || numericRatio > 0.8) {
    status = "fail";
    recommendation = "Tokens follow a predictable sequential pattern";
  } else if (sequentialRatio > 0.2 || fixedRatio > 0.3) {
    status = "weak";
    recommendation = "Partial sequential or fixed patterns detected";
  }

  let details = `Sequential ratio: ${(sequentialRatio * 100).toFixed(1)}%`;
  if (commonPrefixLen > 0 || commonSuffixLen > 0) {
    details += `, Fixed prefix: ${commonPrefixLen} chars, Fixed suffix: ${commonSuffixLen} chars`;
  }
  if (numericRatio > 0) {
    details += `, Numeric increment: ${(numericRatio * 100).toFixed(1)}%`;
  }

  return {
    name: "Sequential Pattern",
    description: "Detects incrementing/decrementing patterns",
    value: sequentialRatio,
    threshold: 0.1,
    status,
    details,
    recommendation,
  };
}

function lengthConsistencyTest(tokens: string[]): TestResult {
  if (tokens.length === 0) {
    return {
      name: "Length Consistency",
      description: "Checks if token lengths are consistent",
      value: 0,
      threshold: 0.1,
      status: "fail",
      details: "No tokens",
      recommendation: "Collect tokens for analysis",
    };
  }

  const lengths = tokens.map((t) => t.length);
  const uniqueLengths = new Set(lengths);
  const minLen = Math.min(...lengths);
  const maxLen = Math.max(...lengths);
  const avgLen = lengths.reduce((a, b) => a + b, 0) / lengths.length;

  // Length variation (0 = all same length, 1 = highly variable)
  const variance =
    lengths.reduce((sum, l) => sum + Math.pow(l - avgLen, 2), 0) /
    lengths.length;
  const stdDev = Math.sqrt(variance);
  const cv = avgLen > 0 ? stdDev / avgLen : 0;

  let status: TestStatus = "pass";
  let recommendation = "Token lengths are consistent";

  // Very short tokens are suspicious
  if (avgLen < 8) {
    status = "fail";
    recommendation = "Tokens are too short for security";
  } else if (avgLen < 16) {
    status = "weak";
    recommendation = "Consider using longer tokens";
  } else if (cv > 0.3) {
    status = "weak";
    recommendation = "Variable token lengths may indicate issues";
  }

  return {
    name: "Length Consistency",
    description: "Checks if token lengths are consistent and sufficient",
    value: avgLen,
    threshold: 16,
    status,
    details: `Avg: ${avgLen.toFixed(1)}, Range: ${minLen}-${maxLen}, Unique lengths: ${uniqueLengths.size}`,
    recommendation,
  };
}

function characterSetTest(tokens: string[]): TestResult {
  const allChars = tokens.join("");
  const uniqueChars = new Set(allChars);
  const charSet = Array.from(uniqueChars).sort().join("");

  // Detect character set type
  let charset = "mixed";
  let expectedEntropy = 0;

  const isNumericOnly = /^[0-9]+$/.test(charSet);
  const isHexOnly = /^[0-9a-fA-F]+$/.test(charSet);
  const isBase64 = /^[A-Za-z0-9+/=_-]+$/.test(charSet);
  const isAlphanumeric = /^[A-Za-z0-9]+$/.test(charSet);

  if (isNumericOnly) {
    charset = "numeric";
    expectedEntropy = Math.log2(10); // ~3.32 bits per char
  } else if (isHexOnly && uniqueChars.size <= 22) {
    charset = "hex";
    expectedEntropy = Math.log2(16); // 4 bits per char
  } else if (isBase64) {
    charset = "base64";
    expectedEntropy = Math.log2(64); // 6 bits per char
  } else if (isAlphanumeric) {
    charset = "alphanumeric";
    expectedEntropy = Math.log2(62); // ~5.95 bits per char
  } else {
    charset = "mixed";
    expectedEntropy = Math.log2(uniqueChars.size);
  }

  // Score based on charset strength
  let status: TestStatus = "pass";
  let recommendation = `Using ${charset} character set (${uniqueChars.size} unique chars)`;

  if (charset === "numeric") {
    status = "fail";
    recommendation =
      "Numeric-only tokens have low entropy - use alphanumeric or base64";
  } else if (charset === "hex" && uniqueChars.size < 16) {
    status = "weak";
    recommendation = "Limited hex characters - not using full range";
  } else if (uniqueChars.size < 16) {
    status = "weak";
    recommendation = "Limited character set reduces security";
  }

  return {
    name: "Character Set",
    description: "Analyzes the character set used in tokens",
    value: uniqueChars.size,
    threshold: 16,
    status,
    details: `Type: ${charset}, Unique: ${uniqueChars.size}, Max entropy: ${expectedEntropy.toFixed(2)} bits/char`,
    recommendation,
  };
}

function timeCorrelationTest(tokens: string[]): TestResult {
  // Look for time-based patterns in tokens
  // Check for common time-related substrings or patterns

  if (tokens.length < 5) {
    return {
      name: "Time Correlation",
      description: "Detects time-based token generation",
      value: 0,
      threshold: 0.2,
      status: "pass",
      details: "Not enough tokens for time analysis",
      recommendation: "Collect more tokens over time",
    };
  }

  // Check for Unix timestamp patterns
  let timePatterns = 0;
  const now = Math.floor(Date.now() / 1000);
  const hourAgo = now - 3600;

  for (const token of tokens) {
    // Check for 10-digit numbers that could be Unix timestamps
    const matches = token.match(/\d{10}/g);
    if (matches) {
      for (const match of matches) {
        const ts = parseInt(match, 10);
        if (ts >= hourAgo && ts <= now + 60) {
          timePatterns++;
          break;
        }
      }
    }

    // Check for UUID1 pattern (contains timestamp)
    if (
      token.match(
        /^[0-9a-f]{8}-[0-9a-f]{4}-1[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
      )
    ) {
      timePatterns++;
    }
  }

  const timeRatio = timePatterns / tokens.length;

  let status: TestStatus = "pass";
  let recommendation = "No obvious time-based patterns";

  if (timeRatio > 0.5) {
    status = "fail";
    recommendation = "Tokens appear to be time-based - highly predictable";
  } else if (timeRatio > 0.2) {
    status = "weak";
    recommendation = "Some tokens may contain time components";
  }

  return {
    name: "Time Correlation",
    description: "Detects time-based token generation",
    value: timeRatio,
    threshold: 0.2,
    status,
    details: `Time-based patterns: ${timePatterns}/${tokens.length} (${(timeRatio * 100).toFixed(1)}%)`,
    recommendation,
  };
}

// ============================================================================
// Analysis Aggregation
// ============================================================================

export function runAllTests(tokens: string[]): TestResult[] {
  return [
    uniquenessTest(tokens),
    sequentialPatternTest(tokens),
    shannonEntropy(tokens),
    characterSetTest(tokens),
    lengthConsistencyTest(tokens),
    frequencyTest(tokens),
    runsTest(tokens),
    chiSquareTest(tokens),
    characterDistribution(tokens),
    timeCorrelationTest(tokens),
  ];
}

export function generateKeyFindings(tests: TestResult[]): KeyFinding[] {
  const findings: KeyFinding[] = [];

  for (const test of tests) {
    if (test.status === "fail") {
      let impact: "critical" | "high" | "medium" | "low" = "high";

      // Critical findings
      if (test.name === "Uniqueness" && test.value < 0.5) {
        impact = "critical";
      } else if (test.name === "Sequential Pattern" && test.value > 0.5) {
        impact = "critical";
      } else if (test.name === "Character Set" && test.value < 10) {
        impact = "critical";
      } else if (test.name === "Length Consistency" && test.value < 8) {
        impact = "critical";
      }

      findings.push({
        status: "fail",
        message: test.recommendation ?? `${test.name} failed`,
        impact,
      });
    } else if (test.status === "weak") {
      findings.push({
        status: "weak",
        message: test.recommendation ?? `${test.name} shows weakness`,
        impact: "medium",
      });
    }
  }

  // Add positive findings if everything passes
  if (findings.length === 0) {
    findings.push({
      status: "pass",
      message: "All security tests passed",
      impact: "low",
    });
  }

  // Sort by impact
  const impactOrder = { critical: 0, high: 1, medium: 2, low: 3 };
  findings.sort((a, b) => impactOrder[a.impact] - impactOrder[b.impact]);

  return findings;
}

export function calculatePredictabilityScore(tests: TestResult[]): number {
  // Score from 0 (unpredictable/good) to 100 (predictable/bad)
  let score = 0;
  let weights = 0;

  const testWeights: Record<string, number> = {
    Uniqueness: 25,
    "Sequential Pattern": 25,
    "Shannon Entropy": 15,
    "Character Set": 10,
    "Length Consistency": 10,
    "Frequency (Monobit)": 5,
    "Runs Test": 5,
    "Chi-Square": 3,
    "Character Distribution": 2,
    "Time Correlation": 10,
  };

  for (const test of tests) {
    const weight = testWeights[test.name] ?? 5;
    weights += weight;

    if (test.status === "fail") {
      score += weight;
    } else if (test.status === "weak") {
      score += weight * 0.5;
    }
  }

  return weights > 0 ? Math.round((score / weights) * 100) : 0;
}

export function getSecurityRating(
  score: number,
): "secure" | "moderate" | "weak" | "critical" {
  if (score <= 10) return "secure";
  if (score <= 30) return "moderate";
  if (score <= 60) return "weak";
  return "critical";
}

export function generateRecommendation(
  score: number,
  rating: string,
  findings: KeyFinding[],
): string {
  if (rating === "secure") {
    return "Token generation appears secure. The randomness quality is sufficient for security-sensitive applications.";
  }

  if (rating === "critical") {
    const criticalIssues = findings
      .filter((f) => f.impact === "critical")
      .map((f) => f.message)
      .join("; ");
    return `CRITICAL: Token is highly predictable and vulnerable to attack. ${criticalIssues}. Immediate remediation required.`;
  }

  if (rating === "weak") {
    return "Token generation has significant weaknesses. An attacker may be able to predict or guess tokens. Consider using a cryptographically secure random generator.";
  }

  return "Token generation shows some weaknesses. While not immediately exploitable, improvements are recommended for security-sensitive applications.";
}

export function detectCharacterSet(tokens: string[]): {
  uniqueChars: number;
  charset: string;
  averageLength: number;
} {
  const allChars = tokens.join("");
  const uniqueChars = new Set(allChars);
  const charSet = Array.from(uniqueChars).sort().join("");
  const averageLength =
    tokens.length > 0
      ? tokens.reduce((sum, t) => sum + t.length, 0) / tokens.length
      : 0;

  let charset = "mixed";

  if (/^[0-9]+$/.test(charSet)) {
    charset = "numeric";
  } else if (/^[0-9a-fA-F]+$/.test(charSet) && uniqueChars.size <= 22) {
    charset = "hex";
  } else if (/^[A-Za-z0-9+/=_-]+$/.test(charSet)) {
    charset = "base64";
  } else if (/^[A-Za-z0-9]+$/.test(charSet)) {
    charset = "alphanumeric";
  }

  return {
    uniqueChars: uniqueChars.size,
    charset,
    averageLength,
  };
}
