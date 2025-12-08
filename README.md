# Sequencer - Token Randomness Analyzer for Caido

<p align="center">
  <img src="https://img.shields.io/badge/Caido-Plugin-blue" alt="Caido Plugin">
  <img src="https://img.shields.io/github/v/release/caido-community/sequencer?label=Version&color=green" alt="GitHub Release">
  <img src="https://img.shields.io/badge/License-MIT-yellow" alt="License">
</p>

**[English](#english) | [Français](#français)**

---

<a name="english"></a>

# English

## Overview

Sequencer is a Caido plugin for analyzing the randomness quality and predictability of security tokens (Session IDs, CSRF tokens, password reset tokens, API keys, etc.). Similar to Burp Suite's Sequencer, it helps security testers identify weak or predictable token generation that could lead to security vulnerabilities.

## Features

- **Multiple Token Collection Methods**: Automatic replay, manual entry, or live capture
- **Flexible Token Extraction**: Regex, Cookie, HTTP Header, Position, or JSONPath
- **10 Statistical Tests**: Comprehensive analysis covering entropy, distribution, and pattern detection
- **Security Rating**: Clear scoring system (Secure, Moderate, Weak, Critical)
- **Actionable Recommendations**: Detailed findings with remediation guidance

## Installation

1. Open Caido
2. Go to Plugins → Community Store
3. Search for "Sequencer"
4. Click Install

## Usage

### 1. Create a Session

- Right-click on any request in Caido → "Send to Sequencer"
- Or create a new session manually in the Sequencer tab

### 2. Configure Token Extraction

Choose one of the extraction methods in the **Extraction** tab:

| Method       | Use Case                             | Example             |
| ------------ | ------------------------------------ | ------------------- |
| **Regex**    | Pattern matching with capture groups | `token=([a-f0-9]+)` |
| **Cookie**   | Extract from Set-Cookie headers      | Select cookie name  |
| **Header**   | Extract from response headers        | Select header name  |
| **Position** | Fixed character positions            | Start: 0, End: 32   |
| **JSONPath** | JSON response bodies                 | `$.data.session_id` |

### 3. Collect Tokens

- **Replay Tab**: Send the request multiple times automatically (10-10,000 requests)
- **Manual Tab**: Paste tokens directly (one per line)

### 4. Run Analysis

Click **Analyze** (minimum 10 tokens required) to get:

- Security Rating with predictability score
- Detailed test results by category
- Key findings with impact levels
- Actionable recommendations

## Algorithms

Sequencer implements **10 statistical tests** grouped into three categories:

### Critical Detection Tests

These detect obvious vulnerabilities that indicate exploitable token generation:

| Test                   | Description                                              | Fail Criteria         |
| ---------------------- | -------------------------------------------------------- | --------------------- |
| **Uniqueness**         | Checks for duplicate tokens                              | < 50% unique          |
| **Sequential Pattern** | Detects incrementing/decrementing patterns               | > 50% sequential      |
| **Time Correlation**   | Identifies timestamp-based generation (UUID1, Unix time) | > 50% time-correlated |

### Entropy Analysis

These measure the theoretical strength of token randomness:

| Test                   | Description                       | Pass Criteria            |
| ---------------------- | --------------------------------- | ------------------------ |
| **Shannon Entropy**    | Bits of information per character | ≥ 4.0 bits/char          |
| **Character Set**      | Analyzes charset strength         | Matches expected entropy |
| **Length Consistency** | Checks token length quality       | ≥ 16 chars, CV < 0.1     |

### Statistical Distribution Tests

These apply formal statistical tests to detect subtle patterns:

| Test                       | Description                             | Pass Criteria  |
| -------------------------- | --------------------------------------- | -------------- |
| **Frequency (Monobit)**    | Balance of 0s and 1s in binary          | p-value > 0.05 |
| **Runs Test**              | Oscillation patterns in bit sequence    | p-value > 0.05 |
| **Chi-Square**             | Uniform character distribution          | p-value > 0.05 |
| **Character Distribution** | Coefficient of variation of frequencies | CV < 0.15      |

## Sample Requirements

| Analysis         | Minimum       | Optimal    | Notes                       |
| ---------------- | ------------- | ---------- | --------------------------- |
| **Run Analysis** | **10 tokens** | 100+       | Hard minimum to run         |
| Runs Test        | 100 bits      | 200+ bits  | Most demanding test         |
| Chi-Square       | 50 chars      | 100+ chars | Depends on total characters |
| Shannon Entropy  | 50 chars      | 100+ chars | More data = better accuracy |

**Recommendation**: Collect at least **100 tokens** for reliable statistical analysis.

## Scoring System

| Score  | Rating       | Interpretation                                   |
| ------ | ------------ | ------------------------------------------------ |
| 0-10   | **Secure**   | Tokens appear cryptographically random           |
| 11-30  | **Moderate** | Minor weaknesses detected, review recommended    |
| 31-60  | **Weak**     | Significant vulnerabilities, fix required        |
| 61-100 | **Critical** | Highly predictable, immediate remediation needed |

### Test Weights in Score Calculation

- Uniqueness: 25%
- Sequential Pattern: 25%
- Shannon Entropy: 15%
- Time Correlation: 10%
- Character Set: 10%
- Length Consistency: 10%
- Statistical Tests: 5%

## Character Set Reference

| Type         | Characters          | Entropy/char | Example    |
| ------------ | ------------------- | ------------ | ---------- |
| Numeric      | 0-9                 | 3.32 bits    | `48291037` |
| Hexadecimal  | 0-9, a-f            | 4.0 bits     | `a3f2b1c9` |
| Base64       | A-Z, a-z, 0-9, +, / | 6.0 bits     | `dG9rZW4=` |
| Alphanumeric | A-Z, a-z, 0-9       | 5.95 bits    | `Token123` |

---

<a name="français"></a>

# Français

## Présentation

Sequencer est un plugin Caido pour analyser la qualité aléatoire et la prévisibilité des tokens de sécurité (Session IDs, tokens CSRF, tokens de réinitialisation de mot de passe, clés API, etc.). Similaire au Sequencer de Burp Suite, il aide les testeurs de sécurité à identifier les générations de tokens faibles ou prévisibles pouvant mener à des vulnérabilités.

## Fonctionnalités

- **Plusieurs méthodes de collecte** : Replay automatique, saisie manuelle ou capture en direct
- **Extraction flexible** : Regex, Cookie, En-tête HTTP, Position ou JSONPath
- **10 tests statistiques** : Analyse complète couvrant l'entropie, la distribution et la détection de patterns
- **Note de sécurité** : Système de score clair (Sécurisé, Modéré, Faible, Critique)
- **Recommandations actionnables** : Résultats détaillés avec guide de remédiation

## Installation

1. Ouvrir Caido
2. Aller dans Plugins → Community Store
3. Rechercher "Sequencer"
4. Cliquer sur Installer

## Utilisation

### 1. Créer une Session

- Clic droit sur une requête dans Caido → "Send to Sequencer"
- Ou créer une nouvelle session manuellement dans l'onglet Sequencer

### 2. Configurer l'Extraction de Token

Choisir une méthode d'extraction dans l'onglet **Extraction** :

| Méthode      | Cas d'utilisation                                 | Exemple                          |
| ------------ | ------------------------------------------------- | -------------------------------- |
| **Regex**    | Correspondance de pattern avec groupes de capture | `token=([a-f0-9]+)`              |
| **Cookie**   | Extraire depuis les en-têtes Set-Cookie           | Sélectionner le nom du cookie    |
| **Header**   | Extraire depuis les en-têtes de réponse           | Sélectionner le nom de l'en-tête |
| **Position** | Positions de caractères fixes                     | Début: 0, Fin: 32                |
| **JSONPath** | Corps de réponse JSON                             | `$.data.session_id`              |

### 3. Collecter les Tokens

- **Onglet Replay** : Envoyer la requête plusieurs fois automatiquement (10-10 000 requêtes)
- **Onglet Manual** : Coller les tokens directement (un par ligne)

### 4. Lancer l'Analyse

Cliquer sur **Analyze** (minimum 10 tokens requis) pour obtenir :

- Note de sécurité avec score de prévisibilité
- Résultats détaillés par catégorie
- Conclusions clés avec niveaux d'impact
- Recommandations actionnables

## Algorithmes

Sequencer implémente **10 tests statistiques** groupés en trois catégories :

### Tests de Détection Critique

Ces tests détectent les vulnérabilités évidentes indiquant une génération de token exploitable :

| Test                       | Description                                                   | Critère d'échec         |
| -------------------------- | ------------------------------------------------------------- | ----------------------- |
| **Unicité**                | Vérifie les tokens dupliqués                                  | < 50% uniques           |
| **Pattern Séquentiel**     | Détecte les patterns incrémentaux/décrémentaux                | > 50% séquentiels       |
| **Corrélation Temporelle** | Identifie la génération basée sur le temps (UUID1, Unix time) | > 50% corrélés au temps |

### Analyse d'Entropie

Ces tests mesurent la force théorique de l'aléatoire des tokens :

| Test                      | Description                       | Critère de réussite              |
| ------------------------- | --------------------------------- | -------------------------------- |
| **Entropie de Shannon**   | Bits d'information par caractère  | ≥ 4.0 bits/car                   |
| **Jeu de Caractères**     | Analyse la force du charset       | Correspond à l'entropie attendue |
| **Cohérence de Longueur** | Vérifie la qualité de la longueur | ≥ 16 cars, CV < 0.1              |

### Tests de Distribution Statistique

Ces tests appliquent des tests statistiques formels pour détecter des patterns subtils :

| Test                            | Description                                     | Critère de réussite |
| ------------------------------- | ----------------------------------------------- | ------------------- |
| **Fréquence (Monobit)**         | Équilibre des 0 et 1 en binaire                 | p-value > 0.05      |
| **Test des Runs**               | Patterns d'oscillation dans la séquence binaire | p-value > 0.05      |
| **Chi-Carré**                   | Distribution uniforme des caractères            | p-value > 0.05      |
| **Distribution des Caractères** | Coefficient de variation des fréquences         | CV < 0.15           |

## Échantillons Requis

| Analyse              | Minimum       | Optimal   | Notes                                 |
| -------------------- | ------------- | --------- | ------------------------------------- |
| **Lancer l'analyse** | **10 tokens** | 100+      | Minimum absolu                        |
| Test des Runs        | 100 bits      | 200+ bits | Test le plus exigeant                 |
| Chi-Carré            | 50 cars       | 100+ cars | Dépend du total de caractères         |
| Entropie de Shannon  | 50 cars       | 100+ cars | Plus de données = meilleure précision |

**Recommandation** : Collecter au moins **100 tokens** pour une analyse statistique fiable.

## Système de Score

| Score  | Note         | Interprétation                                         |
| ------ | ------------ | ------------------------------------------------------ |
| 0-10   | **Sécurisé** | Les tokens semblent cryptographiquement aléatoires     |
| 11-30  | **Modéré**   | Faiblesses mineures détectées, révision recommandée    |
| 31-60  | **Faible**   | Vulnérabilités significatives, correction requise      |
| 61-100 | **Critique** | Hautement prévisible, remédiation immédiate nécessaire |

### Poids des Tests dans le Calcul du Score

- Unicité : 25%
- Pattern Séquentiel : 25%
- Entropie de Shannon : 15%
- Corrélation Temporelle : 10%
- Jeu de Caractères : 10%
- Cohérence de Longueur : 10%
- Tests Statistiques : 5%

## Référence des Jeux de Caractères

| Type           | Caractères          | Entropie/car | Exemple    |
| -------------- | ------------------- | ------------ | ---------- |
| Numérique      | 0-9                 | 3.32 bits    | `48291037` |
| Hexadécimal    | 0-9, a-f            | 4.0 bits     | `a3f2b1c9` |
| Base64         | A-Z, a-z, 0-9, +, / | 6.0 bits     | `dG9rZW4=` |
| Alphanumérique | A-Z, a-z, 0-9       | 5.95 bits    | `Token123` |

---

## Acknowledgments / Remerciements

- Inspired by Burp Suite's Sequencer / Inspiré par le Sequencer de Burp Suite
- Built for the [Caido](https://caido.io) security platform / Construit pour la plateforme de sécurité [Caido](https://caido.io)
