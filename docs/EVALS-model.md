# Eval results: model (gemini-3.5-flash-lite) with rules fallback

| Metric | Value |
|---|---|
| date | 2026-12-24 |
| planner | model (gemini-3.5-flash-lite) with rules fallback |
| intents | 40 |
| passed | 38 |
| successRate | 95.0% |
| constraintViolations | 0 |
| answeredByModel | 34 |
| fellBackToRules | 0 |
| avgToolCalls | 3.02 |
| medianLatencyMs | 5274 |
| p95LatencyMs | 12162 |
| totalTokens | 281130 |
| estimatedCostUsd | 0.09192 |

## Failures

- **#6** "order from Spice House 7, whatever they recommend" (Bengaluru): no cart preview, although a matching dish exists
  - Reply: I couldn't find Spice House 7. Could you name another restaurant or a specific dish you'd like?
- **#17** "chinese food, I am allergic to soy" (Pune): neither refused nor offered an alternative
  - Reply: We don't have any Chinese dishes that are free of soy due to common ingredients like soy sauce. Would you like to try something else like North Indian or South Indian?
