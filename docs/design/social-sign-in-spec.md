# Social sign-in buttons: spec

The maintainer chose direction C and the gold button's edge on 2026-12-20, on the Design canvas. The build follows this spec.

**Inputs**

- The redesign brief (2026-12-20): six problems with today's Apple and Google buttons (§1).
- [`576-error-pattern-spec.md`](576-error-pattern-spec.md). This spec builds on it. "576 §2.2" means section 2.2 there.
- Provider rules, both read on 2026-12-20:
  - [HIG-SIWA]: Apple's HIG page [Sign in with Apple](https://developer.apple.com/design/human-interface-guidelines/sign-in-with-apple). Its change log ends on 2022-09-14.
  - [G-BRAND]: Google's [Sign in with Google branding guidelines](https://developers.google.com/identity/branding-guidelines), last updated 2026-07-07.
- Code: `apps/mobile/src/app/sign-in.tsx`, `features/account/apple-button.tsx`, `social-sign-in.ts`, `social-sign-in-native.ts`, `components/button.tsx`, `form-error.tsx`.
- Sketches: the Design canvas [«Кавця social sign-in buttons»](https://claude.ai/artifact/RnbtoZx1LLoorKvo4EvwvU) (§11).

**Notation**

- As in the #576 spec: `t = useTheme()`, `c = t.c`, sizes in pt on iOS and dp on Android, and `fontScale` from `useWindowDimensions()`.
- The Light and Dark columns name the primitive each token resolves to in `packages/shared/design-tokens.json`.
- Provider colours have no token, because Apple and Google fix them. They appear as hex, and in code they live in one provider table.

## Decisions at a glance

1. **One verb.** «Продовжити з Apple», «Продовжити з Google» and «Продовжити з email». Each button's visible title is also its accessibility label. Apple needs a custom button to say this. [HIG-SIWA] allows custom buttons, and App Review evaluates every one.
2. **One anatomy for both providers.** The same height, radius, bezel, logo slot and title size. The title is centred on the button's axis, as on «Продовжити з email».
3. **A quiet pair, so the gold email button leads.** In light, Apple white sits beside Google's light theme, each with a 1 pt `#747775` bezel. In dark, Apple black sits beside Google's dark theme, each with a 1 pt `#8E918F` bezel. The pair stays first in the column. This replaces the brief's goal that social sign-in reads as the fastest path.
4. **«або» separates the two ways in.** Rules in `c.border`, the word in `c["text-secondary"]`, and 24 pt above and below. Screen readers read «або»; the rules are hidden from them.
5. **Nothing dims.** Only the tapped button is busy. Every other sign-in action keeps full contrast, ignores a press and says why (576 §3).
6. **A failed sign-in is a form-level strip above the pair** (576 §2.1, §2.2). A cancelled one shows nothing.
7. **The gold button gets an edge.** A new semantic token, `c["primary-border"]`, is `color.primary.600` in light and `color.primary.400`, the fill itself, in dark. Every primary button gets it (§7).

## 1. Problems and fixes

| Problem in the brief | Fix |
| --- | --- |
| Two verbs. The native Apple button shows «Використати Apple» in the device's language, VoiceOver reads «Продовжити з Apple», and Google says «Продовжити з Google». | A custom Apple button titled «Продовжити з Apple», with the label equal to the title (decision 1). |
| Google has no G. | The standard G, unmodified (§2.2). |
| The two don't read as a pair: SF Semibold on a fill beside Manrope on an outline. | One anatomy and one font for both (§2). |
| «або» is weak: small, low-contrast text, no rules, uneven spacing. | A separator row (§3). |
| In dark, the white Apple button is the brightest thing on screen and pulls attention from the gold button. | The quiet pair (decision 3, §2.3). |
| While one sign-in runs, the other button dims to opacity 0.6, which 576 §3 rejects. | Inert at full contrast (§4). |

## 2. Social button

### 2.1 Anatomy

```
╭───────────────────────────────────────────────╮
│ [G]         Продовжити з Google               │   ← 48 pt at the default size
╰───────────────────────────────────────────────╯
 16 · 24 · 12 · title, centred on the axis · 12 · 24 · 16
 inset  logo  gap                            gap  mirror  inset
```

Radius 14, a 1 pt bezel inside the edge, and a logo slot as tall as the title's line box. The empty mirror slot on the trailing side keeps the title on the button's axis, so all three titles line up with «Продовжити з email».

### 2.2 Spec table

| Element | Token or value | Size | Spacing | Alignment | Light | Dark |
| --- | --- | --- | --- | --- | --- | --- |
| Apple fill | Provider colour: black or white only [HIG-SIWA] | Min height `useButtonMinHeight`: `max(48, ⌈base × lineHeight.normal × fontScale⌉ + 2 × t.space[3])` | Padding `t.space[3]` (12) top and bottom, `t.space[4]` (16) left and right | Full width of the form column | `color.base.white` | `color.base.black` |
| Google fill | Provider colour: Google's light or dark theme [G-BRAND] | As Apple | As Apple | As Apple | `#FFFFFF` | `#131314` |
| Bezel | 1 pt stroke inside the edge, on both buttons. It draws the button's edge (§8). | 1 | — | — | `#747775` | `#8E918F` |
| Shape | `t.radius.md` | 14 | — | — | — | — |
| Logo slot | Google: the standard G, unmodified. Apple: Apple's left-aligned logo file. | `⌈24 × fontScale⌉` square, 24 at default. Apple's Large left-aligned file (39 × 44) is drawn at twice the slot, so it is as tall as the one-line button (48), as [HIG-SIWA] asks. Its glyph, about 21 × 26, is centred in the slot like the G, and the button clips the file's opaque background at its rounded edge. Both glyphs stay about the same size at every text size (maintainer, 2026-12-21). | `t.space[3]` (12) to the title | Leading edge, centred on the first line | Apple logo `#000000`; G standard | Apple logo `#FFFFFF`; G standard |
| Title | `fontFamily.body.medium` | `max(0.43 × 48, t.font.size.base × fontScale)`, so 20.6 at default. Line box `⌈24 × fontScale⌉`; on Android `⌈28 × fontScale⌉` with padding 10 top and bottom, so the button stays 48 (§13). Wraps; never truncated. | — | Centred on the button's axis. Left-aligned when stacked. | Apple `#000000`, Google `#1F1F1F` | Apple `#FFFFFF`, Google `#E3E3E3` |
| Mirror slot | Empty, as wide as the logo slot | Logo slot width | `t.space[3]` from the title | Trailing edge | — | — |
| Pressed layer | A state layer over the fill. Google's sits under the G and title. Apple's covers the whole button, because Apple's logo file has an opaque background that would show as a box on a pressed fill (maintainer, 2026-12-21). | Whole button, 12 % opacity | — | — | `#303030` 12 % | white 12 % |
| Spinner | `ActivityIndicator` in the title's colour | `small`; `large` from `fontScale` 1.786 | — | Centred. The logo and title stay laid out but invisible, so the size holds. | `#000000` / `#1F1F1F` | `#FFFFFF` / `#E3E3E3` |
| Focus ring | `c.focus`, as in 576 §1.4 | 2 pt stroke with a 2 pt gap, radius `t.radius.lg` (18) | Margin `−t.space[1]`; takes no layout space | Outside the edge | `color.secondary.800` | `color.primary.400` |
| Stacked layout | From `fontScale` 1.786 (576 §1.7) | The logo slot gets its own row, and the title gets the full inner width (322 at 354). | `t.space[2]` (8) from logo to title | Leading edge, left-aligned | — | — |

- **Title size.** [HIG-SIWA] fixes a custom title at 43 % of the button's height, and 0.43 × 48 = 20.6. That size is off the type scale (§9). Google lets the button scale, so its title matches.
- **The pair differs only where a provider fixes a colour.** In dark, the fills are `#000000` against `#131314`, and the titles white against `#E3E3E3`. In light, the titles are black against `#1F1F1F`.
- **Apple's title and logo share one colour,** as [HIG-SIWA] requires.
- **Artwork.** The build ships Apple's logo file from Apple Design Resources and Google's G from the download bundle on [G-BRAND]. Neither is ever redrawn. The canvas draws the Apple glyph from a vector stand-in.
- **A no-break space follows «з»** in all three titles, so a wrap never leaves «з» at the end of a line.

### 2.3 Why the pair is quiet

Gold leads because the maintainer chose email as the strongest path on 2026-12-20. The pair stays first in the column and in reading order.

- **Light** uses the outlined white style that [HIG-SIWA] gives for white or light backgrounds. The fill is 1.08:1 against cream, so the `#747775` bezel draws the edge at 4.20:1.
- **Dark** departs from one line of [HIG-SIWA]: the black style is for light backgrounds, and the guidance says not to use it on dark ones. The rules for a custom button still hold: its background stays black overall, and a stroke may emphasize the bezel. The fills are 1.29:1 and 1.14:1 against the indigo screen, so the `#8E918F` bezel draws the edge at 5.10:1. App Review evaluates every custom button, so this is a review risk. §10 gives the fallback.

### 2.4 States

| State | Fill | Content | `accessibilityState` | Announced by the shared announcer | A press does |
| --- | --- | --- | --- | --- | --- |
| Default | Provider fill | Logo + title | — | — | Starts that provider's sign-in |
| Pressed | Fill + 12 % layer | Logo + title | — | — | — |
| Busy, the tapped button | Provider fill | Spinner; the size holds | `{ busy: true }` | «Входимо через Apple…» or «Входимо через Google…», once | Nothing; its request runs |
| Inert, while another sign-in runs | Provider fill, full contrast | Logo + title | Not `disabled` | On each press: «Зачекай: входимо через Apple…», «Зачекай: входимо через Google…» or «Зачекай: надсилаємо код…» | Shows no layer and starts no request |
| Keyboard focus | Fill + the 576 §1.4 ring | Logo + title | — | — | — |
| Failed | Provider fill; the button is back at rest | Logo + title | — | The strip, as «title. detail», once | Starts again; the strip clears |
| Disabled | Never (576 §3) | — | — | — | — |

### 2.5 Accessibility

- **Role and label.** Each button has the role `button`, and its label is exactly its visible title, so the label is in the name (WCAG 2.5.3).
- **Busy** sets `accessibilityState.busy` and keeps the label. The shared announcer (576 §1.6) speaks the progress once: queued on iOS, a polite live region on Android. The `AnnouncedText` lines under the buttons go away.
- **Inert** buttons are not marked disabled, so VoiceOver doesn't say "dimmed" without a reason. Each press is announced (§4).
- **Order:** Apple, Google, «або», the Email label and field, then «Продовжити з email».
- **Touch targets** are 48 pt at the default size, and taller from there.

### 2.6 Large text

|  | 1.0 | 1.353 (iOS xxxL) | 2.0 (Android max) | 3.571 (iOS max) |
| --- | --- | --- | --- | --- |
| Social title | 20.6 | 21.6 | 32 | 57.1 |
| Line box = logo slot | 24 | 33 | 48 | 86 |
| Logo placement | beside | beside | above | above |
| Social title lines | 1 | 1 | 2: «Продовжити / з Google» | 2: «Продовжит / и з Apple» |
| Social button height | 48 | 57 | 176 | 290 |
| Email button lines / height | 1 / 48 | 1 / 57 | 1 / 72 | 2 / 196 |
| «або» size / line | 14 / 18.9 | 18.9 / 25.6 | 28 / 37.8 | 50 / 67.5 |
| Gaps | 8 / 24 | 8 / 24 | 8 / 24 | 8 / 24 |

- **The logo goes above the title from 1.786.** This is the 576 §1.7 rule for icons. Beside the logo, «Продовжити» would break mid-word from iOS AX3 (2.643). On its own row it stays whole through AX4 (3.143). The strip's icon stacks too, at `22 × fontScale`.
- **Below 1.786, iOS never wraps the title.** «Продовжити з Google» is 223 pt at 21.6 pt, in a 232 pt column. Android first wraps it at 1.5.
- **At 3.571, «Продовжити» is 346 pt** in Manrope Medium, wider than any button. All three buttons break it after «Продовжит», as the Email button already does, so the three stay the same height.
- **The Apple button stays above the fold** at 3.571 on an iPhone 17 Pro, so nobody scrolls to reach it, as [HIG-SIWA] asks.

Line breaks come from Manrope's advance widths without kerning, as in 576 §1.8.

## 3. Separator «або»

| Element | Token | Size | Spacing | Alignment | Light | Dark |
| --- | --- | --- | --- | --- | --- | --- |
| Row | Shown only when at least one provider button shows | Full column width; one text line high | `t.space[6]` (24) above and below | — | — | — |
| Rules | `c.border`, decorative (576 §5) | 1 pt high; each fills the space on its side | `t.space[4]` (16) to the word | Centred on the word's line | `color.neutral.200` | `color.secondary.700` |
| Word | `c["text-secondary"]`, `fontFamily.body.regular` | `t.font.size.sm` (14), line height `sm × t.font.lineHeight.snug` (18.9), scaling with `fontScale` | — | Centred | `color.neutral.700` | `color.neutral.300` |

«або» is plain text with no role, read in order between the last social button and the Email field. That tells a screen-reader user the field is the other way in. The rules are hidden with `accessibilityElementsHidden` and `importantForAccessibility="no-hide-descendants"`.

## 4. Busy and inert: nothing dims

While any sign-in runs, every other sign-in action stays at full contrast and is not marked disabled. That covers the other provider, «Продовжити з email» and the keyboard's Go. A press on one of them shows no layer, starts no request, and makes the announcer say what is running: «Зачекай: входимо через Apple…», «Зачекай: входимо через Google…» or «Зачекай: надсилаємо код…».

The rule is the same for every sign-in action while any sign-in runs, including the email send, so the same action always gives the same result. The spinner on the busy button is the visible reason.

## 5. A failed sign-in

No field could fix a failed social sign-in, so it is a form-level error (576 §2.1).

- **Placement.** 576 §2.2 puts the strip directly above the action that failed. Here that action is the pair, so the strip sits 16 pt above the first social button, never between the two. The email path keeps its own strip above «Продовжити з email». Only one strip shows at a time.
- **Announcement.** The shared announcer reads it once, as «title. detail». The strip itself is silent (`StatusStrip silent`, 576 §2.3).
- **Lifetime.** The strip stays until the next sign-in starts, from either provider or from email. The typed email stays.
- **Cancel.** A sign-in cancelled in the Apple or Google sheet shows nothing and says nothing. Focus returns to the tapped button.

| Case | Title | Detail: what to do | Characters |
| --- | --- | --- | --- |
| No connection, or the server fails | «Не вдалося увійти через Apple» or «…через Google» | «Перевір з’єднання й спробуй ще раз.» | 29–30 + 35 |
| iOS: no Apple Account signed in (`ERR_REQUEST_UNKNOWN`) | «Не вдалося увійти через Apple» | «Увійди в Apple Account у Налаштуваннях або продовж з email.» | 29 + 59 (today 82) |
| Android: Google Play services missing or out of date | «Не вдалося увійти через Google» | «Онови Сервіси Google Play або продовж з email.» | 30 + 46 |
| Any other native failure, such as a misconfigured OAuth client (#567) | «Не вдалося увійти через Google» or «…через Apple» | «Спробуй пізніше або продовж з email.» | 30 + 36 |
| The email already has a Кавця account (`OAUTH_LINK_ERROR`) | «Не вдалося увійти через Google» or «…через Apple» | «Цей email уже має акаунт Кавці. Увійди кодом із листа нижче.» | 30 + 60 |
| Cancelled in the provider's sheet | — | Nothing (see Cancel above) | — |

Every detail stays under 576 §4's 80 characters and says what to do. The "any other native failure" row is added here for #567: the canvas doesn't show it. It stops a failure that isn't a network problem from blaming the connection.

## 6. Layouts and spacing

| Layout | When | Order, top to bottom |
| --- | --- | --- |
| Apple + Google | iOS, both enabled, and `isAvailableAsync()` is true | Apple, 8, Google, 24, «або», 24, Email group |
| Google only | Android with Google enabled, or iOS with Apple off | Google, 24, «або», 24, Email group |
| Apple only | iOS with Google off | Apple, 24, «або», 24, Email group |
| Neither | No provider enabled, or the provider list failed to load | Email group only, with no «або» |

Apple comes first wherever it shows. [HIG-SIWA] asks that it be no smaller than the other sign-in buttons and need no scrolling to reach. [G-BRAND] asks only for the same size and a similar weight, which the pair gives.

| Gap | Token | pt |
| --- | --- | --- |
| Wordmark to the first item (the `Screen` gap, unchanged) | `t.space[4]` | 16 |
| Form-level strip to the first social button (576 §2.2) | `t.space[4]` | 16 |
| Apple to Google | `t.space[2]` | 8 |
| Last social button to the «або» row | `t.space[6]` | 24 |
| «або» row to the Email label | `t.space[6]` | 24 |
| Label to field, field to slot (576 §1.3, unchanged) | `t.space[2]` | 8 |
| Slot to «Продовжити з email» (576 §1.3, unchanged) | `t.space[6]` | 24 |
| Rule to «або», on each side | `t.space[4]` | 16 |
| Logo slot to title, inside the button | `t.space[3]` | 12 |
| Logo row to title, stacked | `t.space[2]` | 8 |

The form sets these gaps itself. The `Card`'s 12 pt gap no longer spaces this group, just as 576 §3 removed the secondary `Button`'s `marginTop`. The 8 pt gap inside the pair and the 24 pt gaps between groups make the pair read as one unit, and the 8 pt gap leaves room for the 4 pt focus ring.

Unchanged and outside this spec: the buttons appear once `/api/sign-in/providers` answers, and the email group moves down when they do.

## 7. The gold button's edge

With the pair quiet, the gold «Продовжити з email» leads. Its fill is 1.76:1 against cream, below the brief's 3:1 bar for button edges. WCAG 1.4.11 doesn't require a boundary when the label identifies the button, but the brief does.

This adds one semantic token, with no new colour:

```diff
 "semantic": {
   "light": {
+    "primary-border": { "$value": "{color.primary.600}", "$type": "color" },
   …
   "dark": {
+    "primary-border": { "$value": "{color.primary.400}", "$type": "color" },
```

The primary `Button` draws it as a 1 pt border, so every primary button in the app gets it. The border sits inside the button's box, like the secondary `Button`'s, so the button keeps `useButtonMinHeight` (§13). In dark the token is the fill itself, so dark looks as it does today.

| Pair | Light | Dark |
| --- | --- | --- |
| Gold fill, `c.primary` on `c.background` | 1.76 | 8.55 |
| Edge, `c["primary-border"]` on `c.background` | **4.47** | 8.55 (the fill) |
| Edge on the gold fill. Informative: the screen side draws the boundary. | 2.54 | — |
| Label, `c["primary-foreground"]` on `c.primary` | 7.84 | 7.84 |

**Rejected: `c["border-strong"]` in both themes.** It needs no new token, and it is what the secondary `Button` and the text field use. But it clears 3:1 in light by only 0.07 (3.07:1). In dark it draws a lavender edge (6.58:1) that the gold doesn't need. The product principles rank UX above architectural elegance, and saving a token is all that edge buys.

The Figma-derived design system needs the same token, or the canvas and the app drift apart.

## 8. Contrast

Each ratio comes from `contrastRatio` in `apps/mobile/scripts/check-contrast.mjs`, run on 2026-12-20 against the committed `theme.generated.ts`. Pressed colours are the 12 % layers composited over the fill: `#E6E6E6` in light, and `#1F1F1F` (Apple) and `#2F2F30` (Google) in dark.

**Text: needs 4.5**

| Pair | Light | Dark |
| --- | --- | --- |
| Apple title and logo on the Apple fill | 21.00 | 21.00 |
| Google title on the Google fill | 16.48 | 14.47 |
| Apple title, pressed (the layer tints the title too, §2.2) | 16.23 | 16.48 |
| Google title, pressed | 13.21 | 10.42 |
| «або», `c["text-secondary"]` on `c.background` | 7.77 | 6.52 |
| Today's «або», `c["text-muted"]`, for comparison | 5.68 | 4.91 |
| Strip title, `c.danger` on `c["danger-surface"]` (576 §2.4) | 5.86 | 5.85 |
| Strip detail, `c["text-secondary"]` on `c["danger-surface"]` (576 §2.4) | 7.51 | 4.97 |

**Boundaries and icons: needs 3**

| Pair | Light | Dark |
| --- | --- | --- |
| Bezel on `c.background`: the social buttons' edge | 4.20 | 5.10 |
| Bezel on its own fill, Apple / Google | 4.53 / 4.53 | 6.60 / 5.83 |
| Bezel on the pressed fill, Apple / Google | 3.63 / 3.63 | 5.18 / 4.20 |
| Spinner on the fill, Apple / Google | 21.00 / 16.48 | 21.00 / 14.47 |
| Focus ring, `c.focus` on `c.background` | 9.35 | 8.55 |
| Strip icon, `c.danger` on `c["danger-surface"]` | 5.86 | 5.85 |
| Gold button edge, `c["primary-border"]` on `c.background` (§7) | 4.47 | 8.55 |

**Informative and decorative**

| Pair | Light | Dark |
| --- | --- | --- |
| Social fill on `c.background`, Apple / Google; pressed in brackets. The bezel draws the edge. | 1.08 / 1.08 (1.16) | 1.29 / 1.14 (1.01 / 1.21) |
| «або» rules, `c.border` on `c.background`. Decorative, no minimum (576 §5). | 1.57 | 2.29 |
| Email field border, `c["border-strong"]` on `c.surface` / `c.background` (unchanged) | 3.31 / 3.07 | 4.08 / 6.58 |

## 9. Rules relied on and departed from

**Relies** means the rule is followed as written. **Extends** means a rule from another element is applied to the buttons. **Departs** means the rule is not met, with the reason.

**The #576 spec**

| Rule | Section | Status | How, or why |
| --- | --- | --- | --- |
| Gaps: 8 within a group, 24 between groups, 16 from strip to button | 576 §1.3 | Relies | §6 |
| The focus ring sits outside and takes no layout space | 576 §1.4 | Extends | Applied from fields to the social buttons. The 8 pt gap in the pair leaves room for it. |
| One shared announcer per screen | 576 §1.6 | Relies | Busy, inert presses and failures are each announced once. |
| Type scales; nothing is capped or truncated | 576 §1.7 | Relies | «Продовжити» breaks mid-word at 3.571, as «Зареєструвати» does in 576 §1.7. |
| At accessibility sizes the icon goes above the text | 576 §1.7 | Extends | The provider logo stacks from 1.786. |
| A failure that no edit fixes is form-level | 576 §2.1 | Relies | §5 |
| The strip sits directly above the submit button | 576 §2.2 | Extends | For social sign-in, the pair is the submit button. |
| Buttons are always enabled | 576 §3 | Relies | Other sign-in actions go inert, not disabled, and say why. |
| Copy: «Не вдалося {дія}» plus the fix, about 80 characters at most | 576 §4 | Relies | The longest detail is 60 characters. |
| `c.border` is decoration only | 576 §5 | Relies | Only the «або» rules use it. |
| One token change; no hex in components | 576 decision 6, §5.1 | Departs | Adds `c["primary-border"]` (§7). The provider colours are hex because Apple and Google fix them, and they live in one provider table. |
| Type sizes come from the scale | `t.font.size` | Departs | The title is 20.6 pt, for Apple's 43 % rule. |

**[HIG-SIWA]**

| Rule | Status | How, or why |
| --- | --- | --- |
| A custom button may change its font, bezel and background appearance, for example to align logos | Relies | This makes one verb possible. App Review evaluates every custom button. |
| The title is Sign in, Sign up or Continue with Apple | Relies | «Продовжити з Apple» is Continue with Apple. Whether review accepts it is unverified (§13). |
| Logo and title are both black or both white; the fill stays black or white overall | Relies | Black on white in light, white on black in dark. The bezel and the pressed layer keep the overall colour. |
| Use only Apple's logo files, as tall as the button | Relies, then Departs | Met on one line. At larger sizes the file is twice the G's slot, so the two glyphs match, and the button clips its background. |
| The title's font size is 43 % of the button's height | Relies | 20.6 of 48 at the default size. Larger sizes follow the text scale. |
| At least 8 % of the width between the title and the trailing edge | Departs when stacked | Met beside the logo (52 ≥ 28). Stacked, it is 16, so the pair breaks at the same letter as «Продовжити з email». |
| A margin of at least 1/10 of the button's height around it | Departs at large sizes | Met below 1.786: the tallest one-line button is 57, and 8 ≥ 5.7. Stacked buttons reach 290 pt, and gaps don't scale (576 §1.7). |
| Display it prominently: no smaller than other sign-in buttons, no scrolling to reach it | Relies | First in the column and the same size as Google. Above the fold at 3.571. |
| White on dark backgrounds, black on light, outlined white never on dark | Departs in dark | §2.3. |

**[G-BRAND]**

| Rule | Status | How, or why |
| --- | --- | --- |
| Text: Sign in, Sign up or Continue with Google, translated | Relies | «Продовжити з Google». |
| A light, dark or neutral theme, in Google's exact colours | Relies | Light (`#FFFFFF`, `#747775`, `#1F1F1F`) on the light screen; dark (`#131314`, `#8E918F`, `#E3E3E3`) on the dark screen. |
| The standard-colour G, unmodified, never monochrome, never on another coloured background | Relies | On dark, the G sits on `#131314`, as Google's own dark sample shows. |
| Scale freely; never stretch the logo | Relies | The G is 24 in a 48 button, the same 50 % as Google's 20 in 40. |
| Padding: iOS 16 / 12 / 16; Android 12 / 10 / 12 at 40 dp | Departs | One spec for both platforms: 16 / 12. Scaled to 48 dp, Android's would be 14.4 / 12. |
| Font: Google Sans Medium 14/20 | Departs | Manrope Medium, our one UI face. Google's own button configurator outputs Roboto 500, so the family is not what identifies the button. If verification objects, Google Sans is on Google Fonts with Cyrillic. |
| Title size 14 in a 40 dp button | Departs | 20.6 in 48, to match Apple's 43 %. |
| At least as prominent as other third-party options | Relies | The pair shares one fill weight in each theme. |

## 10. Alternatives and fallbacks

- **A: the same pair with a contrasting fill.** Black in light, white in dark. It meets every provider colour rule, and social reads as the fastest path, but in dark the white pair outshines the gold button. Its dark theme is the fallback if App Review objects only to the black Apple button on the dark screen.
- **B: Apple's native button, with Google matched.** It carries the least review risk. It uses only the native styles: outlined white in light and white in dark, with Google's light theme beside it. It keeps problem 1 («Використати Apple» beside «Продовжити з Google»), and its title doesn't scale with text size. It is the fallback if App Review rejects the custom Apple button itself.
- **Rejected: a logo-only pair.** It is the least bright in dark, but it has no visible text.
- **Rejected: a custom fill colour,** such as a brand violet, or the grey that claude.ai's web sign-in uses (`#343434`, measured from a screenshot on 2026-12-20). For a custom button, [HIG-SIWA] keeps the overall colour black or white. [G-BRAND] forbids putting the G on any coloured background other than its light, dark and neutral themes. App Review evaluates the Apple button in our iOS app, whereas no one reviews a website's.

## 11. Sketches

The canvas is private to the maintainer, so a link opens only for them until they share it.

| Board | Shows |
| --- | --- |
| [Main](https://claude.ai/artifact/RnbtoZx1LLoorKvo4EvwvU#artboard-Main) | The four screens: iOS and Android, light and dark |
| [Rationale](https://claude.ai/artifact/RnbtoZx1LLoorKvo4EvwvU#artboard-Rationale) | One paragraph per problem |
| [Alternatives](https://claude.ai/artifact/RnbtoZx1LLoorKvo4EvwvU#artboard-Alternatives) | C, A and B side by side |
| [Gold edge](https://claude.ai/artifact/RnbtoZx1LLoorKvo4EvwvU#artboard-GoldEdge) | The two edges compared for the gold button |
| [States](https://claude.ai/artifact/RnbtoZx1LLoorKvo4EvwvU#artboard-States) | Every state of §2.4, light and dark |
| [Failed](https://claude.ai/artifact/RnbtoZx1LLoorKvo4EvwvU#artboard-Failed) | The failure strip on full screens, and its copy |
| [No providers](https://claude.ai/artifact/RnbtoZx1LLoorKvo4EvwvU#artboard-NoProviders) | Email alone, and the layout table |
| [Large text](https://claude.ai/artifact/RnbtoZx1LLoorKvo4EvwvU#artboard-LargeText) | iOS at 3.571 and Android at 2.0 |
| [Spec 1](https://claude.ai/artifact/RnbtoZx1LLoorKvo4EvwvU#artboard-SpecButton), [Spec 2](https://claude.ai/artifact/RnbtoZx1LLoorKvo4EvwvU#artboard-SpecLayout) | The tables of §2, §3 and §6 |
| [Contrast](https://claude.ai/artifact/RnbtoZx1LLoorKvo4EvwvU#artboard-Contrast), [Rules](https://claude.ai/artifact/RnbtoZx1LLoorKvo4EvwvU#artboard-Rules) | §8 and §9 |

The canvas renders with the app's fonts, and its line breaks come from Manrope's advance widths.

## 12. For the build

- **`SocialSignInButton({ provider, busy, inert, onPress })`** in `features/account/` draws both providers (§2). It replaces `apple-button.tsx` and the Google `Button variant="secondary"` in `sign-in.tsx`. Apple still signs in through `AppleAuthentication.signInAsync`: the native button only drew it.
- **Artwork as files:** Apple's left-aligned logo, black and white SVG, from Apple Design Resources, and Google's G from the bundle on [G-BRAND].
- **Gaps:** the email step sets §6's gaps instead of the `Card` gap.
- **The failed action.** The form error records which action failed (a provider or the send), so the strip can sit above it (§5). Today `sign-in.tsx` renders one `FormErrorStrip` above «Продовжити з email».
- **Copy:** `failureMessage` returns the titles and details of §5, including the new "any other native failure" case for #567.
- **Announcements** go through the shared announcer. The `AnnouncedText` lines under the buttons go away.
- **The token:** add `primary-border` to `design-tokens.json` (§7), rebuild the theme, and draw a 1 pt `c["primary-border"]` border on the primary `Button`.
- **`check-contrast.mjs`:** add `{ role: "primary button edge on screen", fg: "primary-border", bg: "background", kind: "non-text", where: "button.tsx primary" }`. The script compares tokens, and the provider colours are hex, so a unit test on the provider table checks §8's provider ratios.
- **Tests:** the label equals the visible title; busy sets `busy`; an inert press starts nothing and announces once; the strip sits above the pair; cancelling shows nothing; each failure case of §5 maps to its copy.
- **Captures:** re-capture the sign-in shots in light, dark and large text (`docs/flows/README.md`).

## 13. Unverified

Each item needs a device run or a review result. Device results from the build (2026-12-21, iPhone 17 Pro simulator on iOS 26.5, Pixel 9 emulator on API 35) follow the list.

- Whether App Review accepts the title «Продовжити з Apple». Apple's own Ukrainian title for this button type is «Використати Apple», as the native button shows on a Ukrainian device.
- Whether App Review accepts a black Apple button on the dark screen (§2.3).
- Whether Google's app verification accepts Manrope in place of Google Sans (§9).
- The size of Apple's glyph inside its 48 pt logo file. The canvas uses a vector stand-in.
- Whether Android clips descenders of the 20.6 pt title in its 24 pt line box (about 1.16 em).
- Whether a 1 pt border keeps the primary button at `useButtonMinHeight` on Android, where font padding can make the label's line box taller (§7).
- The line breaks at the largest sizes, which come from Manrope's advance widths without kerning. At AX4 (3.143), «Продовжити» is 304.5 pt: it fits the social title's 322 pt row, but the Email button's 306 pt row by only 1.5 pt.
- The Android insets on the canvas, which are illustrative.

**Device results**

- Apple's glyph in the Large file at 48 pt measures 20.7 × 25.7, beside the G's 23.7 × 24.0, both centred at x 51.5 (measured from a 3× screenshot). The Small file's glyph was about 16 tall, which looked smaller than the G.
- Android clipped the descenders of the 20.6 title in a 24 line box. Fixed with a 28 line box and padding 10 on Android (§2.2).
- The primary button's 1 pt border, drawn as a border, made it 51 dp on Android. Drawn as an overlay it is 49 dp; the extra 1 dp is Android's font padding on the label, as before this change. iOS stays at 48.
- At 3.571 on iOS, the three buttons break after «Продовжит», and Apple stays above the fold when no strip shows. A failure strip pushes it below the fold.
- At Android's 2.0, the social title stays on one line: Android 14 and later scale text non-linearly (576 §1.7).
- Still open: App Review on the title and the dark black button, and Google's verification of Manrope.
