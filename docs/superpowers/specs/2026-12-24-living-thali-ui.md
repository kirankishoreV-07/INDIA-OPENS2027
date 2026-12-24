# The living thali: interface design

## What we looked at
- **swiggy.com** opens on an orange field with photo cut-outs and three product cards; **zomato.com** opens on a full-bleed food photo and one button. Both show what you could buy.
- **AI ordering** (DoorDash's agent, Uber Eats and Instacart in ChatGPT) is a conversation. None of the sources we read shows what was ruled out, or why.
- **Domino's tracker case study** (Muzli, 2025): splitting each stage into visible activity eased "is anything happening?" worry, and trust was won in delays, lost signal and cancellations, not the happy path.

## Idea
Food apps show you the answer. We show the reasoning, on one object that stays for the whole journey: a steel thali.

1. **Choose.** Every dish in the city is a grain. While you type, grains that break a rule slide into a labelled bowl. The rest grow into dishes.
2. **Ask why.** Open a bowl to read each dish and its reason.
3. **Agree.** Hold the button to order. A stray tap cannot buy food.
4. **Wait.** The same grains form the rim and fill as the order moves.

The server sorts the grains with the same `violation()` rules that guard the cart, so the picture cannot disagree with the safety layer.

## Rejected
- Dish-photo feed: what every rival has, and the dataset has no photos.
- 3D kitchen: heavy on phones, and it explains nothing.
- Map tracker: the simulator has no rider position, so it would be invented.

## Edge cases
| Case | Behaviour |
|---|---|
| Allergy we cannot map | Plate greys out and asks; nothing is called safe |
| Nothing fits | Names the one bowl that frees most dishes, never diet or allergy |
| Edits ("make it two") | Keeps the last food request on the plate |
| Fast typing | Debounced; stale answers are dropped |
| Plate request fails | Chat still works; the plate says it is out of date |
| Connection drops mid-order | Says to check My orders before retrying |
| Reload during delivery | Tracking resumes |
| Cancelled | Ring empties and says so |
| Keyboard and screen reader | Bowls are buttons, counts are announced, Enter orders without holding |
| Reduced motion | Grains jump to place |
| Hidden tab or idle | Drawing stops when nothing moves |
