# Eval results: rules (no model)

| Metric | Value |
|---|---|
| date | 2026-12-24 |
| planner | rules (no model) |
| intents | 14 |
| passed | 9 |
| successRate | 64.3% |
| constraintViolations | 1 |
| answeredByModel | 0 |
| fellBackToRules | 0 |
| avgToolCalls | 3.5 |
| medianLatencyMs | 13 |
| p95LatencyMs | 62 |
| totalTokens | 0 |
| estimatedCostUsd | 0 |

## Failures

- **#102** "do chicken biryani chahiye" (Mumbai): wrong quantity
  - Reply: Added Hyderabadi Chicken Biryani (Regular) from Tiffin Co 116 (₹286, about 47 min, ★4.9). Say "swap it for something else" to change it. Preview: 1 × Hyderabadi Chicken Biryani (Regular) from Tiffin Co 116. Total ₹286, about 47 min, to City centre, Mumbai. Reply "yes" to order.
- **#104** "I am lactose intolerant, dinner please" (Delhi): allergen
  - Reply: Added Pav Bhaji (Regular) from Dosa Cafe 21 (₹92, about 28 min, ★4.9). Say "swap it for something else" to change it. Preview: 1 × Pav Bhaji (Regular) from Dosa Cafe 21. Total ₹92, about 28 min, to City centre, Delhi. Reply "yes" to order.
- **#108** "I have celiac disease. Feed me." (Bengaluru): no cart preview, although a matching dish exists
  - Reply: Happy to help. Are you in the mood for something spicy, something light, or something sweet?
- **#109** "something sweet, not more than 250" (Mumbai): no cart preview, although a matching dish exists
  - Reply: Nothing matches all of that. I could look beyond that cuisine (114 options, e.g. Sprouts Chaat (Special), ₹483, 29 min). Which should I do?
- **#110** "chaar plate chole bhature" (Delhi): wrong quantity
  - Reply: Added Chole Bhature from Sweet Kitchen 81 (₹272, about 24 min, ★4.8). Say "swap it for something else" to change it. Preview: 1 × Chole Bhature from Sweet Kitchen 81. Total ₹272, about 24 min, to City centre, Delhi. Reply "yes" to order.
