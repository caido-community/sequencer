import type { TestResult, TestStatus } from "./types";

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

export function frequencyTest(tokens: string[]): TestResult {
  const binary = toBinaryString(tokens);
  const n = binary.length;

  if (n === 0) {
    return {
      name: "Frequency (Monobit)",
      description: "Vérifie que la proportion de 1 et 0 est équilibrée",
      value: 0,
      threshold: 0.01,
      status: "fail",
      details: "Pas assez de données",
    };
  }

  let sum = 0;
  for (const bit of binary) {
    sum += bit === "1" ? 1 : -1;
  }

  const sObs = Math.abs(sum) / Math.sqrt(n);
  const pValue = erfcc(sObs / Math.sqrt(2));

  return {
    name: "Frequency (Monobit)",
    description: "Vérifie que la proportion de 1 et 0 est équilibrée",
    value: pValue,
    threshold: 0.01,
    status: getStatus(pValue),
    details: `p-value: ${pValue.toFixed(6)}, S_obs: ${sObs.toFixed(4)}`,
  };
}

export function runsTest(tokens: string[]): TestResult {
  const binary = toBinaryString(tokens);
  const n = binary.length;

  if (n < 100) {
    return {
      name: "Runs Test",
      description: "Vérifie l'oscillation entre 0 et 1",
      value: 0,
      threshold: 0.01,
      status: "fail",
      details: "Minimum 100 bits requis",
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
      description: "Vérifie l'oscillation entre 0 et 1",
      value: 0,
      threshold: 0.01,
      status: "fail",
      details: "Frequency test doit passer d'abord",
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

  return {
    name: "Runs Test",
    description: "Vérifie l'oscillation entre 0 et 1",
    value: pValue,
    threshold: 0.01,
    status: getStatus(pValue),
    details: `p-value: ${pValue.toFixed(6)}, Runs: ${runs}, Expected: ${expectedRuns.toFixed(0)}`,
  };
}

export function chiSquareTest(tokens: string[]): TestResult {
  const allChars = tokens.join("");
  const n = allChars.length;

  if (n < 50) {
    return {
      name: "Chi-Square",
      description: "Vérifie la distribution uniforme des caractères",
      value: 0,
      threshold: 0.01,
      status: "fail",
      details: "Minimum 50 caractères requis",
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

  return {
    name: "Chi-Square",
    description: "Vérifie la distribution uniforme des caractères",
    value: pValue,
    threshold: 0.01,
    status: getStatus(pValue),
    details: `p-value: ${pValue.toFixed(6)}, χ²: ${chiSquare.toFixed(4)}, Unique chars: ${uniqueChars}`,
  };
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
      ser += c[j] / ++y;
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

export function shannonEntropy(tokens: string[]): TestResult {
  const allChars = tokens.join("");
  const n = allChars.length;

  if (n === 0) {
    return {
      name: "Shannon Entropy",
      description: "Mesure les bits d'entropie par caractère",
      value: 0,
      threshold: 3.5,
      status: "fail",
      details: "Pas de données",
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

  return {
    name: "Shannon Entropy",
    description: "Mesure les bits d'entropie par caractère",
    value: entropy,
    threshold: 3.5,
    status: getEntropyStatus(entropy),
    details: `Entropie: ${entropy.toFixed(4)} bits/char, Max possible: ${maxEntropy.toFixed(4)}, Normalized: ${(normalizedEntropy * 100).toFixed(1)}%`,
  };
}

export function characterDistribution(tokens: string[]): TestResult {
  const allChars = tokens.join("");
  const n = allChars.length;

  if (n < 50) {
    return {
      name: "Character Distribution",
      description: "Vérifie l'uniformité de la distribution des caractères",
      value: 0,
      threshold: 0.1,
      status: "fail",
      details: "Minimum 50 caractères requis",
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

  return {
    name: "Character Distribution",
    description: "Vérifie l'uniformité de la distribution des caractères",
    value: coefficientOfVariation,
    threshold: 0.15,
    status,
    details: `CV: ${(coefficientOfVariation * 100).toFixed(2)}%, StdDev: ${stdDev.toFixed(2)}, Mean: ${mean.toFixed(2)}`,
  };
}

export function runAllTests(tokens: string[]): TestResult[] {
  return [
    frequencyTest(tokens),
    runsTest(tokens),
    chiSquareTest(tokens),
    shannonEntropy(tokens),
    characterDistribution(tokens),
  ];
}
