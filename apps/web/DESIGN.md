# Bhaga-Banti web: design plan

Subject: shared expenses among Indian friends, flatmates and families (trips to Puri, a
Bhubaneswar flat, a wedding fund). Audience: people on phones first, settling in rupees over
UPI. Primary job: show in one glance who owes whom, and make adding an expense take seconds.

## Colour

| Name        | Light     | Night     | Role                                                                                                                       |
| ----------- | --------- | --------- | -------------------------------------------------------------------------------------------------------------------------- |
| Sindura     | `#C2361F` | `#A3311F` | Brand field. Flat bands that reach the screen edge: app header, landing hero, balance hero. Never used for "you owe".      |
| Haldi       | `#E7A318` | `#E9AE3C` | Support. The Pattachitra border motif, the add (FAB) button, selected chips.                                               |
| Kajal       | `#1D1712` | `#F2ECE4` | Ink: text, icons, the sidebar text.                                                                                        |
| Khadi       | `#F6F3EE` | `#211C26` | Page ground. Light: unbleached cotton white. Night: dusk plum-slate, a colour of its own, not black.                       |
| Owed (teal) | `#0E7468` | `#4CC9B4` | "You are owed". Always with a + sign, arrow-down-left icon and the words "you get back".                                   |
| Owe (ochre) | `#A94F08` | `#F2A05A` | "You owe". Always with a minus sign, arrow-up-right icon and the words "you owe". Orange-brown, clearly not the brand red. |

Surfaces: `#FFFFFF` light / `#2B2531` night. Hairlines from kajal at low alpha. All text pairs
meet WCAG AA (owed/owe colours checked on both white and khadi).

## Type

- **Red Hat Display** (variable, 600-800): screen titles, group names and every large money
  figure. Tight leading (1.05), slight negative tracking at display sizes, `tabular-nums`.
- **Inter** (variable): body and UI at 16px base; nothing below 13px.
- **Noto Sans Oriya** (variable): Odia script, appended to both stacks so Odia text never falls
  back to a system font.

Scale (rem): 0.8125 / 0.875 / 1 / 1.125 / 1.375 / 1.75 / 2.25 / 3 / 3.75. Labels are sentence
case, never tracked caps.

## Layout

Phone (360-767px): header band in sindura with the haldi border motif along its bottom edge;
content on khadi; bottom tab bar with a raised haldi add button in the centre; safe-area insets.

Desktop (>=768px): left sidebar (icon rail at md, expandable, full labels from lg, collapse
state remembered); the sindura band spans the full main width; content column max 1240px.

### (a) Landing, signed out

```
phone                              desktop
+----------------------------+     +--------------------------------------------------------+
| sindura field              |     | sindura field (full bleed)                             |
| Bhaga-Banti      Sign in   |     | Bhaga-Banti                          Sign in  Sign up  |
|                            |     |                                                        |
| Split shared costs.        |     | Split shared costs.           +----------------------+ |
| Settle up over UPI.        |     | Settle up over UPI.           | Puri trip   (sample) | |
| [Create free account]      |     | [Create free account]         | you get back +₹2,340 | |
| [Sign in]                  |     | short supporting line         | Asha owes you ₹1,200 | |
| +------------------------+ |     |                               | you owe Ravi  −₹460  | |
| | product mock (sample)  | |     |                               +----------------------+ |
| +------------------------+ |     |/\/\/\/\/\/\/\/\/\/\ haldi border /\/\/\/\/\/\/\/\/\/\/\/|
|/\/\/\/\ border /\/\/\/\/\/ |     | khadi: "Six debts, two payments" simplify diagram      |
| khadi: simplify diagram    |     |   before: 6 arrows        after: 2 arrows              |
| how it works (a sequence)  |     | how it works: add, split four ways, settle (a sequence) |
| footer: roadmap link       |     | footer                                                 |
+----------------------------+     +--------------------------------------------------------+
```

### (b) Group page, balance hero

```
phone                              desktop
+----------------------------+     +------+-------------------------------------------------+
| < Groups   Puri trip   ... |     | rail | sindura band: Puri trip            [Add expense]|
| sindura band               |     |      | you get back      +₹2,340                       |
| you get back               |     |      | Asha owes you ₹1,200   You owe Ravi ₹460         |
|   +₹2,340  (display 48px)  |     |      |/\/\/\/\/\/\/\/\/\ border /\/\/\/\/\/\/\/\/\/\/\/|
| Asha owes you ₹1,200       |     |      | Expenses | Balances | Settle up | Members       |
| You owe Ravi ₹460 [Settle] |     |      | list rows (no cards): date, title, payer, amount|
|/\/\/\/\ border /\/\/\/\/\/ |     |      |                                                 |
| Expenses Balances Settle.. |     |      |                                                 |
| rows...                    |     |      |                                                 |
| [tab bar with + ]          |     |      |                                                 |
+----------------------------+     +------+-------------------------------------------------+
```

### (c) Add-expense sheet

```
phone: bottom sheet                desktop: centred dialog, same content
+----------------------------+
|           ----             |
| Add expense            x   |
| ₹ [   1,250.00   ]  (40px) |
| What for? [Dinner at ...]  |
| Paid by  (Me) (Asha) (Ravi)|   chips, haldi when selected
| Split    Equal Exact % Shr |   segmented control
| Asha  ₹416.67              |   live preview
| Ravi  ₹416.67              |
| Me    ₹416.66              |
| [ Add expense ]            |
+----------------------------+
```

## Principles

1. **The balance is the picture.** Each screen leads with the working thing (who owes whom,
   in large Red Hat Display figures) rather than decoration or marketing tiles.
2. **One bold move.** Boldness is spent on the sindura band with its haldi Pattachitra border;
   everything below it is quiet: khadi ground, list rows divided by hairlines, no card grids.
3. **Money is never colour alone.** Owed and owe always carry a sign, an arrow icon and words,
   and neither uses the brand red.
4. **Native on a phone.** Thumb-reach tab bar, bottom sheets, 44px targets, 16px inputs, no
   horizontal scroll at 360px, safe-area insets.
5. **Plain words, same words.** "Add expense" produces "Expense added". Empty states name the
   next action; errors say what to do.

## Review against the brief and the generated-design defaults

- First draft used a near-black warm brown (`#1A1210`) for the night ground with the vermilion
  band on top. That is the "near-black with a single vermilion accent" tell. Changed: night is
  a dusk plum-slate (`#211C26`) and sindura stays a field, not an accent.
- First draft's light ground was a warmer cream (`#FBF8F3`). Paired with a red, that drifts to
  the cream + terracotta look. Changed: khadi is cooler and lighter (`#F6F3EE`), the type is
  sans, and the red is a saturated vermilion, not clay.
- First draft had "you owe" in a red. Changed to ochre-brown so the brand colour never means
  debt.
- The landing originally had three feature tiles. Replaced by a product mock marked as sample
  data plus one real diagram (simplified debts), because tiles are the SaaS-card kit default.
- "How it works" keeps numbering only because it is a real sequence (add, split, settle).
- Removed one accessory: a dotted texture behind the hero. The border motif is enough.
- Motion: one moment only, the balance figure easing in on the group page; off under
  `prefers-reduced-motion`. No per-section entrances, no hover lifts on rows.
