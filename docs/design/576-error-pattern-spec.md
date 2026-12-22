# Form error pattern: spec (#576, Phase 3)

Approved by the maintainer on 2026-12-19, with its 12 sketches. Phase 4 builds from it.

**Inputs**

- Sources: [`docs/research/form-validation-patterns.md`](../research/form-validation-patterns.md). Tags like [HIG-TF] and [M3-TF] refer to its source table.
- Findings F1 to F13: the Phase 2 review comment on #576.
- Screenshots: `docs/flows/shots/ios/` and `docs/flows/shots/576-before/`, taken on an iPhone 17 Pro, iOS 26.5, 402 × 874 pt.
- Components: `text-field.tsx`, `status-strip.tsx`, `notice-banner.tsx`, `text.tsx`, `button.tsx`, `icon.tsx`, `screen.tsx`.
- Sketches: the Design canvas [«Кавця form error pattern (#576)»](https://claude.ai/artifact/Sw9pbWYj2KwPk7sbWaTGXp) (§6).

**Notation**

- `t = useTheme()` and `c = t.c`.
- Sizes are in pt on iOS and dp on Android.
- `fontScale` is `useWindowDimensions().fontScale`.
- Colours are semantic tokens. The Light and Dark columns name the primitive each token resolves to in `packages/shared/design-tokens.json`. This spec adds no hex values.

## Decisions at a glance

1. **One field anatomy for every form.** Each field has a visible label, the field itself, and one supporting-text slot. The slot holds the hint. An error replaces the hint in the same place.
2. **The border shows validity, an outer ring shows focus.** Neither stands in for the other, and both can show at once.
3. **A server answer about a typed value is a field error.** A form-level error is only a failure that no edit can fix. It is a danger strip directly above the submit button.
4. **The form stays.** It never gives way to a full-screen rejection, and an error never clears the typed value.
5. **Submit buttons are always enabled.** A button is disabled only while its request runs (§3).
6. **One token change.** `c["border-strong"]` gets darker in light and lighter in dark, so a field border reaches 3:1 on every background (§5.1). `c.border` stays as it is and is only used for decoration.
7. **No placeholders.** The example moves into the hint.

## 1. Field-level error

Use it when one field is invalid: empty, wrong format, too long, or a value the server refused (wrong code, unknown code).

### 1.1 Anatomy

```
Код із листа                                   ← label, above the field
╭──────────────────────────────────────────╮
│ 482913                                   │   ← field: its border shows validity
╰──────────────────────────────────────────╯     (the focus ring sits 2 pt outside)
(!) Код не підходить. Перевір цифри або        ← supporting-text slot: the hint,
    запроси новий код.                            or the icon and the error
```

### 1.2 Spec table

| Element | Token | Size | Spacing | Alignment | Light | Dark |
| --- | --- | --- | --- | --- | --- | --- |
| Label | `c.foreground`, `fontFamily.body.semibold` | `t.font.size.sm` (14), line height `sm × t.font.lineHeight.snug` (18.9) | `t.space[2]` (8) to the field | Field's leading edge, left-aligned, wraps | `color.neutral.900` | `color.neutral.100` |
| Field fill | `c.surface` | Min height = the button rule (`useButtonMinHeight`): `max(48, ⌈base × lineHeight.normal × fontScale⌉ + 2 × t.space[3])` | Padding `t.space[3]` (12) minus any border width over 1 pt | Full width of the form column | `color.base.white` | `color.secondary.800` |
| Field border, rest | `c["border-strong"]` | 1 pt, radius `t.radius.md` (14) | — | — | `color.neutral.400` (proposed, now `neutral.300`) | `color.secondary.400` (proposed, now `secondary.600`) |
| Field border, error | `c.danger` | 2 pt, radius `t.radius.md` | Padding drops to 11 pt, so the outer size and the value never move | — | `color.danger.700` | `color.danger.400` |
| Focus ring | `c.focus` | 2 pt stroke with a 2 pt gap outside the border, radius `t.radius.lg` (18 = 14 + 4, concentric) | Takes no layout space (§1.4) | — | `color.secondary.800` | `color.primary.400` |
| Value | `c.foreground`, `fontFamily.body.regular` | `t.font.size.base` (16) | — | Left | `color.neutral.900` | `color.neutral.100` |
| Supporting slot | — | At least one line: `18.9 × fontScale` | `t.space[2]` (8) below the field; `t.space[6]` (24) to whatever follows | Starts at the field's leading edge; never centred | — | — |
| Hint text | `c["text-secondary"]`, `fontFamily.body.regular` | `sm` (14) / 18.9 | — | Left, wraps | `color.neutral.700` | `color.neutral.300` |
| Error icon | `alert` from `icon.tsx`, stroke 1.8, `c.danger` | `16 × fontScale`, centred on the first line (top offset `1.45 × fontScale`) | `t.space[2]` (8) to the error text | Field's leading edge. At accessibility sizes it sits on its own line, above the text (§1.7). | `color.danger.700` | `color.danger.400` |
| Error text | `c.danger`, `fontFamily.body.medium` | `sm` (14) / 18.9 | — | Left, wraps. Full width at accessibility sizes. | `color.danger.700` | `color.danger.400` |

The error differs from the hint in four ways besides colour:

- the `alert` icon;
- medium weight instead of regular;
- the field's 2 pt danger border;
- the «Помилка:» prefix in the accessibility label (§1.6).

This follows [M3-TF] ("Use an error icon") and [HIG-A11Y] ("more than color alone").

### 1.3 Spacing

| Gap | Token | pt |
| --- | --- | --- |
| Label → field | `t.space[2]` | 8 |
| Field → supporting text | `t.space[2]` | 8 |
| Supporting text → next field's label | `t.space[6]` | 24 |
| Supporting text → next control (a button or link) | `t.space[6]` | 24 |
| Last field → form-level error | `t.space[6]` | 24 |
| Form-level error → submit button | `t.space[4]` | 16 |
| Last field → submit button, when there is no form-level error | `t.space[6]` | 24 |
| Error icon → error text | `t.space[2]` | 8 |

From one field to the next is 8 + one line + 24 ≥ 51 pt. That is more than six times the 8 pt from a label to its field, so each label reads with its own field ([HIG-TF], [MWG forms]).

The gaps around the field are 8, not 4, because the focus ring reaches `t.space[1]` (4) outside the border. A 4 pt gap would let the ring touch the label or the message.

### 1.4 Field states

| State | Border | Focus ring | Slot | When |
| --- | --- | --- | --- | --- |
| Rest | 1 pt `c["border-strong"]` | none | hint, or an empty line | — |
| Focus | 1 pt `c["border-strong"]` | 2 pt `c.focus` | hint | while the field has input focus |
| Error | 2 pt `c.danger` | none | icon and error | after the person leaves an edited field, or after a submit |
| Error + focus | 2 pt `c.danger` | 2 pt `c.focus` | icon and error | while the person fixes the value |
| Busy | unchanged; typing is ignored | unchanged | a progress line in the hint style, such as «Перевіряємо код…» | while the submit request runs |

**How error differs from focus.** Focus is a ring outside the field, in `c.focus`. Error is the field's own border, in `c.danger` and twice as wide, plus the icon and text below. Focus never changes the border, and error never draws a ring. A field being fixed shows both.

**The ring takes no layout space.** It is a wrapper `View` around the `TextInput` with:

- a constant 2 pt border: transparent at rest, `c.focus` when focused;
- 2 pt padding, which is the gap;
- radius `t.radius.lg`;
- margin `−t.space[1]` on every side.

The negative margin pulls the ring into the surrounding gaps, so focus moves nothing and the field's border stays on the column edge. Wider margins (the screen's 24 pt side padding, the 8 pt gaps) leave room for it.

**The busy line.** «Перевіряємо код…» moves into the slot. Today it is a new row under the field, which pushes the buttons down (F13).

**A busy field keeps focus.** It stays editable and drops what is typed until the request ends. On iOS, `editable={false}` takes focus away from the field, which breaks §1.6: focus must stay on a code field while it submits itself. At the largest text size that left a refused code's error cut off under the keyboard (#586).

### 1.5 Behaviour

The timing rules follow the research doc, behaviour rows 1 and 2, and the modern-web-guidance cross-check.

**When an error shows**

- After the person leaves a field they edited ([HIG-TF]: email is validated "when people switch to another field").
- After a submit.
- Never on a field nobody has touched.

**When an error clears**

- A client rule's error clears on the first edit that makes the value valid.
- An edit that leaves the value invalid keeps the error.
- A server error (wrong code, unknown code) clears on the first edit.

**The value stays.** An error never clears what the person typed, and a failed submit never replaces the form.

The 8-digit code is the one case with an extra step. It keeps its eight digits and selects them with `TextInput.setSelection(0, 8)`, so the next digit replaces the old code. The error says «Перевір цифри», so the digits must stay visible. Today `use-sign-in-form.ts` clears them. Receipt: `setSelection(start, end)` is at `TextInput.d.ts:1075` in the installed `react-native@0.86.3`, read 2026-12-19.

**Several invalid fields.** After a failed submit, focus goes to the first invalid field in reading order. Every other invalid field shows its error too, but only the first one is announced (§1.6).

### 1.6 Accessibility and announcements

React Native 0.86 has no `aria-invalid` or `aria-describedby`; see the research doc, "React Native 0.86 mechanisms".

**The field's accessibility label carries everything.**

- At rest: `` `${label}. ${hint}` ``.
- In error: `` `${label}. Помилка: ${error}` ``.
- Example: «Код із листа. Помилка: Код не підходить. Перевір цифри або запроси новий код.»
- «Помилка:» speaks for the `alert` icon, which `Icon` hides from assistive tech. The visible error never starts with «Помилка».
- The error goes in the label, not in `accessibilityHint`, which VoiceOver reads only when hints are on ([RN-A11Y]).

**The visible label and the slot are hidden from assistive tech**, with `accessibilityElementsHidden` and `importantForAccessibility="no-hide-descendants"`. Otherwise a swipe would read each string twice.

**Not `accessibilityLabelledBy`.** It is Android-only, and the app's `Text` reserves `nativeID` for its font-scale workaround (`text.tsx`). So a label `Text` cannot be the target.

**One announcement per screen.** This is required by #576 and settled. Material's per-field Alert role is not used.

1. **A submit fails on a field.** Focus moves to the first invalid field: `ref.focus()` and `AccessibilityInfo.sendAccessibilityEvent(ref, 'focus')`. Its label carries the error, so the focus move is the announcement.
2. **Focus is already on that field**, as when the 8-digit code submits itself or someone presses Go. Nothing moves, so the shared announcer speaks the error instead.
3. **Any other new error is announced once by the shared announcer.** That covers an error that appears on blur, and a form-level error with no field to focus.

The shared announcer is the only place a form announces:

- **iOS:** it calls `AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true })`, which waits behind current speech, such as «Перевіряємо код…».
- **Android:** it sets the text of one polite live region.

These mechanisms come from the research doc's conclusions. Today's per-screen calls go: `useAnnounce` in `sign-in.tsx`, and `StatusStrip`'s own announcement and assertive live region when the strip is used as a form error.

Unverified: whether VoiceOver and TalkBack speak the label after a programmatic focus move (research doc). Phase 4 checks this on both. Wherever the label is not spoken, the shared announcer speaks the error, still once.

**Touch targets.** The field's minimum height is 48 at the default size. That meets 44 pt on iOS and 48 dp on Android ([HIG-A11Y], [M3-STRUCT]).

### 1.7 Large text

The largest iOS size has `fontScale` 3.571. Receipt: `RCTAccessibilityManager.mm:271` in `react-native@0.86.3`, read 2026-12-19. Android's maximum is 2.0.

**What scales:**

- **Text and line heights.** React Native multiplies `lineHeight` by the same factor on both platforms (`RCTAttributedTextUtils.mm:230` on iOS, `TextAttributes.kt:83` on Android, read 2026-12-19).
- **The icon,** by explicit multiplication: `size = 16 × fontScale`. Its top offset `(18.9 − 16) / 2 × fontScale` keeps it centred on the first line. The 1.8 stroke is in the 24-unit viewBox, so its weight grows with the glyph and stays matched to the text.
- **The field's minimum height,** by the button formula.

**What does not scale:** spacing tokens.

**Nothing is capped or truncated.** No `numberOfLines` on the label, hint or error. No `maxFontSizeMultiplier`.

| | 1.0 | 2.0 (Android max) | 3.571 (iOS max) |
| --- | --- | --- | --- |
| Label, hint and error type | 14 | 28 | 50 |
| Their line height | 18.9 | 37.8 | 67.5 |
| Alert icon | 16 | 32 | 57 |
| Value type | 16 | 32 | 57 |
| Field min height | 48 | 72 | 110 |
| Icon position | beside the first line | above the text | above the text |
| Gaps | 8 / 8 / 24 | 8 / 8 / 24 | 8 / 8 / 24 |

**At accessibility sizes the icon goes above the text.** This applies from `fontScale` 1.786, which is iOS's first accessibility size and covers Android's 1.8 and 2.0. Both the field message and the form-level strip put the icon on its own line, `t.space[2]` above the text, and the text takes the full width.

The reason is width at 3.571:

- **Field message.** Side by side, the 57 pt icon and its gap leave the text 289 of 354 pt.
- **Form-level strip.** Side by side, its 79 pt icon leaves 231 pt.

Words such as «зареєструвати» or «з'єднання» would then break mid-word. Stacking follows [HIG-TYPE]: "Make sure your app's layout adapts to all font sizes."

Even at full width, a word wider than the line breaks at a character on iOS. «Зареєструвати» at 57 pt is one such word. Nothing is clipped. The sketches show where this happens.

Unverified: on Android 14 and later, SP text scales non-linearly. `PixelUtil.kt` converts through `TypedValue.applyDimension(COMPLEX_UNIT_SP)`, but `fontScale` is linear, so at 2.0 the icon may come out slightly larger than the first line. Phase 4's Android capture checks this. If it is off, size the icon from the first line's measured height (`onTextLayout`).

The form-level strip's icon follows the same rule from its default of 22: `22 × fontScale`. It no longer stays at 22 pt beside 57 pt text (F11).

### 1.8 Keyboard: the field group stays above it

The unit that must stay visible is the **field group**: label, field and slot. Today iOS scrolls only the focused input into view, and the error below it sits under the keyboard (F4, `576-before/light-large-text_customer_e03-error-under-keyboard.png`).

These rules are for Phase 4. `Screen` owns them, and forms call one `reveal(groupRef)`.

1. **When the group is revealed:**
   - when the field is focused;
   - when the keyboard frame changes;
   - when the slot's content changes while the field is focused;
   - after the focus move of a failed submit.

   Reveal measures the group against the scroll content with `measureLayout`. The viewport is the `ScrollView`'s height, which `KeyboardAvoidingView` has already shortened. Reveal then scrolls as little as possible, with a `t.space[4]` margin at each edge:
   - group already in view: nothing moves;
   - group's bottom below the viewport: its bottom is aligned `t.space[4]` above the viewport's bottom edge;
   - group's top above the viewport: its top is aligned `t.space[4]` below the viewport's top edge;
   - group taller than the viewport: its top is aligned, so the label and field show first.
2. **While the keyboard is visible, `Screen` aligns content to the top.** It no longer centres it, so a message that grows moves only what is below the field. Without the keyboard, sign-in keeps its centred wordmark layout.
3. **The group may not fit after a failed submit.** If the group is taller than the viewport minus `2 × t.space[4]`:
   - the keyboard closes with `Keyboard.dismiss()`;
   - on `keyboardDidHide` the group is revealed again;
   - focus from assistive tech still lands on the field, and a tap on the field reopens the keyboard.

   Only a failed submit closes the keyboard. Focusing a field never does, because the person needs the keyboard to type.
4. **Hints stay short (≤ 30 characters, §4),** so the group fits above the keyboard while the person types, even at the largest size.
5. **At accessibility sizes the screen header scrolls with the content.** From `fontScale` 1.786, `Screen` ignores `fixedHeader`.

   At 3.571 the register café header «Стати Кавоваром» is Cormorant at 86 pt. It takes three lines, 335 pt in all, and breaks «Кавовар|ом». That leaves 411 pt for a form-level strip that is 699 pt tall, so its recovery line would sit below the fold. When the header scrolls away, the whole strip fits.

**Worked example: the 8-digit code on an iPhone 17 Pro.**

- The number pad covers about 308 pt, measured on `light/customer/e03`, where the keyboard's top edge is at about y = 566.
- With a top inset of 62 (unverified), the viewport is 504 and the usable height is 472.

| Text size | Moment | Group height | Fits in 472? | What happens |
| --- | --- | --- | --- | --- |
| Default | after a wrong code | 18.9 + 8 + 48 + 8 + 37.8 (2 lines) = 121 | yes | The keyboard stays and nothing moves. |
| Largest | typing | 67.5 + 8 + 110 + 8 + 135 (the 2-line hint «8 цифр. Код діє 5 хвилин.») = 329 | yes | The group sits above the keyboard. |
| Largest | after a wrong code | 67.5 + 8 + 110 + 8 + the stacked message (57 icon + 8 + 6 lines × 67.5) ≈ 664 | no | The keyboard closes. The viewport becomes 874 − 62 − 34 = 778 (usable 746). The group's bottom now sits 61 pt past the usable area, so reveal scrolls it up 61 pt. |

**Line counts.** They come from Manrope's advance widths (`hmtx` in the app's own TTFs, without kerning) and greedy word wrapping. For example, «Перевір цифри» at 50 pt is 359 pt wide and does not fit in 354, so the message takes six lines.

The 34 pt bottom inset is unverified.

**Receipt for the 3.571 multiplier.** In `576-before/light-large-text_customer_e04`, the error lines are 68.3 pt apart. That equals 14 × 3.571 × 1.366, where 1.366 em is Manrope's line box (`hhea` 2132 + 600 over 2000 units in `Manrope_500Medium.ttf`). Measured from the pixel rows on 2026-12-19.

Phase 4's large-text capture is the proof for the layout.

### 1.9 Code fields

Both code fields use one `TextInput` for the whole code, as [MWG sms-otp-form] and [MWG forms] advise. The format hint is in the slot below the field, as the maintainer decided on 2026-12-19. §1.8 keeps it above the keyboard.

| | 8-digit email code | 8-character member code |
| --- | --- | --- |
| Label | «Код із листа» | «Код гостя» |
| Hint | «8 цифр. Код діє 5 хвилин.» | «Наприклад K7Q4-M2ZX» |
| Input | `keyboardType="number-pad"`, `textContentType="oneTimeCode"`, `autoComplete="one-time-code"`, `maxLength={8}` | `autoCapitalize="characters"`, `autoCorrect={false}`, `returnKeyType="go"` |
| Submit | by itself at 8 digits, as today | «Нарахувати за кодом», always shown (§3), or the keyboard's Go key |
| Server refusal | field error, digits kept and selected (§1.5) | field error, code kept (§2.1) |

With the hint below the field, the sign-in body text keeps only what the slot does not say: «Надіслали код на {email}.» Today the body also says «6 цифр» and «Код діє 5 хвилин».

### 1.10 Contrast of the field pattern

All ratios are from `pnpm contrast:check`, run 2026-12-19. The rest border uses the §5.1 values.

| Pair | Needs | Light | Dark |
| --- | --- | --- | --- |
| Label `c.foreground` on `c.background` | 4.5 | 13.83 | 13.53 |
| Value `c.foreground` on `c.surface` | 4.5 | 14.90 | 8.39 |
| Hint `c["text-secondary"]` on `c.background` | 4.5 | 7.77 | 6.52 |
| Error text and icon, `c.danger` on `c.background` | 4.5 | 6.06 | 7.68 |
| Rest border `c["border-strong"]` on `c.surface` / `c.background` | 3 | 3.31 / 3.07 | 4.08 / 6.58 |
| Error border `c.danger` on `c.surface` / `c.background` | 3 | 6.53 / 6.06 | 4.76 / 7.68 |
| Focus ring `c.focus` on `c.surface` / `c.background` | 3 | 10.07 / 9.35 | 5.30 / 8.55 |

## 2. Form-level error

Use it when the request failed, or the server refused the submit, and no edit to any field would fix it. Examples: no connection, a server failure, a rate limit, a daily limit.

### 2.1 Field error or form error?

**Rule:** if the answer is about a value the person typed, meaning a different value would pass, it is a field error and only a field error. That field is marked (§1), focused and announced, and no strip is shown. Otherwise it is a form-level error: the strip is shown and no field is marked.

So an unknown code is a field error. It is never both a strip and a field mark.

| Form | Case | Today | Pattern |
| --- | --- | --- | --- |
| Sign-in, email | Empty or refused address (`400`) | centred `ErrorText` under the button | field |
| Sign-in, email | 5 codes this hour, address locked, no connection | centred `ErrorText` | form |
| Sign-in, code | Wrong code (`INVALID_OTP`), expired code (`OTP_EXPIRED`) | centred `ErrorText` three controls below the field | field |
| Sign-in, code | Too many attempts (`429`), no connection | centred `ErrorText` | form: the strip goes between the field group and «Надіслати код ще раз» |
| Scan, member code | Malformed or empty | centred `ErrorText` | field |
| Scan, member code | `unknown_member_code`, `self_scan` | full-screen rejection; the typed code is lost (e21) | field: the code is kept and the camera stays |
| Scan, member code | `manual_limit_reached`, no connection | full-screen rejection | form: the strip goes above «Нарахувати за кодом»; the code is kept |
| Register café | Empty, too long | button disabled; generic strip (e10) | field |
| Register café | Request failed | strip below the promise card | form: the strip goes directly above «Зареєструвати кав'ярню» |
| Join (Shift request) | Malformed, `unknown_poster` | strip below the button | field |
| Program | Reward details missing, a refused fixed discount of 0 | full-width strip, generic save error (e22, e24) | field |
| Campaign | Empty message | strip with the counter between it and the field | field: the counter moves into the slot's trailing end |

QR scan rejections in Scanner Mode, such as `expired_token` or `token_used`, are scan outcomes, not form errors. They keep their outcome screen.

### 2.2 Placement

- **Directly above the submit button.** It sits `t.space[6]` (24) below the last field group and `t.space[4]` (16) above the button. It is read just before the action that failed.
- **When the submit button is pinned to the bottom** (register café), the strip goes between the flexible spacer and the button. The spacer absorbs the strip, so the button does not move.
- **When the form has no submit button** (the code step submits itself), the strip goes `t.space[6]` below the field group and `t.space[4]` above the next control.
- **After it appears,** `reveal` brings it into view above the keyboard (§1.8). At the largest sizes the strip can be taller than the viewport. Reveal then aligns its top, so the title, which says what failed, shows first.
- **It never auto-dismisses** (the `NoticeBanner` rule for danger). It clears when the next submit starts, or on success.
- **The form stays,** with every typed value.

### 2.3 Spec table

| Element | Token | Size | Spacing | Alignment | Light | Dark |
| --- | --- | --- | --- | --- | --- | --- |
| Strip | `c["danger-surface"]`, radius `t.radius.md` | Full column width | Padding `t.space[3]` (12) top and bottom, `t.space[4]` (16) left and right; `t.space[3]` between the icon and the text | Left | `color.danger.100` | `color.danger.900` |
| Icon | `alert`, stroke 1.8, `c.danger` | `22 × fontScale`, centred on the title's first line | — | Leading edge. Above the title at accessibility sizes (§1.7). | `color.danger.700` | `color.danger.400` |
| Title: what failed | `c.danger`, `fontFamily.body.semibold` | `t.font.size.base` (16) | — | Left, wraps | `color.danger.700` | `color.danger.400` |
| Detail: how to recover | `c["text-secondary"]`, `fontFamily.body.regular` | `t.font.size.sm` (14), replacing today's off-scale 13.5 | 2 below the title | Left, wraps | `color.neutral.700` | `color.neutral.300` |

The strip is `StatusStrip` `intent="danger"`, used without its own announcement or live region (§1.6). The shared announcer speaks «{title}. {detail}».

In light, the tint is 1.04:1 against `c.background`, so it is nearly invisible (F8). That is acceptable, because the icon and the semibold `c.danger` title identify the strip. No border is added, so the strip cannot be mistaken for a field.

### 2.4 Contrast of the form-level strip

| Pair | Light | Dark |
| --- | --- | --- |
| Title `c.danger` on `c["danger-surface"]` | 5.86 | 5.85 |
| Detail `c["text-secondary"]` on `c["danger-surface"]` | 7.51 | 4.97 |
| Icon `c.danger` on `c["danger-surface"]` (needs 3:1) | 5.86 | 5.85 |

## 3. Submit buttons: always enabled

**Decision:** every submit button is enabled. A tap on an incomplete form shows the field errors and moves focus to the first one (§1.6). A button is disabled only while its own request runs: `busy`, with the spinner and `accessibilityState.busy`. That stops a second submit.

**Why:**

1. **A disabled button never says why.** The person, and VoiceOver ("dimmed"), get no reason (F12). The tap is the moment to explain what is missing, and to move focus there.
2. **The same action gives the same result everywhere** (the `AGENTS.md` floor). Today some forms disable their button, one hides it, and others error on tap.
3. **Disabled buttons are hard to read.** At `opacity: 0.6` they are exempt from 1.4.3, so their contrast is never held to a minimum.
4. **The source:** the modern-web-guidance cross-check, row "Keep the submit button enabled".

**What changes:**

- «Зареєструвати кав'ярню» and «Продовжити за кодом» are no longer disabled while the field is empty.
- «Нарахувати за кодом» shows as soon as the fallback field does.
- The secondary `Button` loses its built-in `marginTop: t.space[2]`, so the layout's `t.space` gaps are the only spacing.

## 4. Error copy rule

Name the field the way its label does, then say the fix. Use the app's informal «ти» voice, imperative and in sentence case.

| Kind | Form | Example |
| --- | --- | --- |
| Empty | «Введи / Напиши / Обери {що}.» | «Введи email.», «Введи назву кав'ярні.», «Напиши повідомлення.» |
| Format | «{Що} — {формат}, наприклад {приклад}», with no full stop after an example code, so nobody types it | «Код — 8 літер і цифр, наприклад K7Q4-M2ZX» |
| Limit | «{Що} — до {N} символів.» | «Назва — до 80 символів.» |
| Refused value | «{Що} не підходить. {Як виправити}.» or «Такого {чого} немає — {як виправити}» | «Код не підходить. Перевір цифри або запроси новий код.», «Такого коду немає — попроси гостя перевірити код у застосунку» |
| Form-level | Title: «Не вдалося {дія}». Detail: the recovery step. | «Не вдалося зареєструвати кав'ярню» / «Перевір з'єднання й спробуй ще раз.» |

**Never:**

- «Помилка» in visible text (the icon says it);
- «некоректний» or «невірний» (they describe the person's mistake, not the fix);
- error codes;
- a «Не вдалося …» with no recovery step.

**Length:**

- An error is at most about 80 characters. At the largest size that still fits, with the field, once the keyboard closes (§1.8).
- A hint is at most 30 characters. At the largest size it wraps to 3 lines at most and fits above the keyboard.

**Copy this pattern changes.** Everything else stays as it is, because #576 keeps other copy changes out of scope.

| Where | Today | Pattern |
| --- | --- | --- |
| Register café, name over 80 (e10) | «Не вдалося зареєструвати кав'ярню» | `maxLength={80}` and the hint «Як на вивісці, до 80 символів». If the server still refuses the length: «Назва — до 80 символів.» |
| Register café, empty | button disabled | «Введи назву кав'ярні.» |
| Scan, empty fallback | button hidden | «Введи код гостя.» |
| Program, reward details missing (e22) | «Заповни деталі винагороди» | names the field by its label: «Введи знижку.» |
| Program, a fixed discount of 0 (e24) | «Не вдалося зберегти програму» | «Знижка має бути більшою за 0 ₴.» |
| Sign-in body, code step | «Надіслали 6 цифр на {email}. Код діє 5 хвилин.» | «Надіслали код на {email}.» (the rest moves into the hint) |
| Placeholders | «Код із листа», «Email», «Ім'я», «Або введи код гостя», «Код з постера, напр. K7Q4-M2ZX», «Напр.: Кав'ярня «Демо»», «Напр.: Сьогодні новий сезонний напій!» | become labels and hints; no placeholder remains |

## 5. Contrast resolutions

WCAG 1.4.11 needs 3:1 for field boundaries and 1.4.3 needs 4.5:1 for text ([W3C-MOB]). Every ratio below comes from `pnpm contrast:check` or from its own `contrastRatio` function. Each was run on 2026-12-19.

| Failure listed in #576 | Resolution | Ratio after |
| --- | --- | --- |
| `c.border` as a field border: 1.57 / 1.69 (light), 2.29 / 1.42 (dark) | `c.border` is only used for decoration: card edges, dividers, list rows. WCAG 1.4.11 does not cover these, because they do not identify a control. No control boundary uses it. The pattern moves `text-field.tsx` and `register-cafe-form.tsx` to `c["border-strong"]`. The value is unchanged. | no field uses it |
| `c["border-strong"]`: 2.31 / 2.49 (light), 2.07 on `c.surface` (dark) | Token change, §5.1 | light 3.07 / 3.31, dark 6.58 / 4.08 |
| Focus border `c.primary`: 1.90 / 1.76 (light) | Focus is the `c.focus` ring (§1.4). `register-cafe-form.tsx`'s gold focus border goes. | light 10.07 on `c.surface`, 9.35 on `c.background`; dark 5.30 / 8.55 |
| Selection border `c.primary` on `c["primary-surface"]`: 1.58 (light) | The border is decorative, because the radio dot carries the selected state. The selected dot is `c.link` in light and `c.primary` in dark. The unselected dot's ring is `c["border-strong"]`, which passes after §5.1. Phase 4 replaces the "selected option border" pair with a "selected radio dot" pair for each theme. | dot: light 8.19, dark 5.30; ring: 3.31 / 4.08 on `c.surface` |
| Dark placeholder `c["text-muted"]` on `c.surface`: 3.04 | No placeholders (decision 7). Phase 4 removes `placeholderTextColor` from `text-field.tsx` and the "placeholder" pair from the script. | the pair goes away |
| `c["text-secondary"]` on `c.surface`: 4.04 (dark) | The pattern puts no text on `c.surface` except the value (`c.foreground`, 8.39 in dark). The label, hint and error sit on `c.background`. **Rule:** a form field never sits inside a `c.surface` card; group fields with spacing instead. This already holds for every form, because the program's card holds the stepper, not a text field. | hint 7.77 (light), 6.52 (dark); label 13.83 / 13.53 |

**Outside this pattern.** Dark `c["text-secondary"]` and `c["text-muted"]` on `c.surface` stay failing where `cafe-balances.tsx` and `scan-workstation.tsx` use them. That needs its own decision.

The obvious token fix does not work. Moving dark `text-secondary` to `color.neutral.200` gives 5.95 on `c.surface`. But dark `text-muted` would still need a step lighter than `neutral.300`, which is only 4.04. The muted, secondary and body text would then collapse into one tone.

### 5.1 The token change

There is no existing token pair that reaches 3:1 as a field border in both themes, on both the field's own fill (`c.surface`) and the screen behind it (`c.background`). So `c["border-strong"]` changes value. This is an alias change in `design-tokens.json`, with no new colour and no colour in a component:

```diff
 "semantic": {
   "light": {
-    "border-strong": { "$value": "{color.neutral.300}", "$type": "color" },
+    "border-strong": { "$value": "{color.neutral.400}", "$type": "color" },
   …
   "dark": {
-    "border-strong": { "$value": "{color.secondary.600}", "$type": "color" },
+    "border-strong": { "$value": "{color.secondary.400}", "$type": "color" },
```

| Pair (script role) | Light before → after | Dark before → after |
| --- | --- | --- |
| `border-strong` on `surface` ("strong border on card") | 2.49 → **3.31** | 2.07 → **4.08** |
| `border-strong` on `background` ("strong border on screen") | 2.31 → **3.07** | 3.34 → **6.58** |

**How these were measured (2026-12-19)**

1. **Baseline.** `pnpm contrast:check` in this checkout, which exited 0.
2. **A scratch copy** outside the repo held `design-tokens.json`, `design-tokens.mjs`, `build-theme.mjs`, `check-contrast.mjs` and a scripts-only `package.json`.
3. **The copy reproduces the repo.** `pnpm run theme:build` there gave a `theme.generated.ts` identical to the committed one (`cmp`), and `pnpm run contrast:check` printed the same table.
4. **After the edit.** Only the two aliases changed, in the copy, then `theme:build` and `contrast:check` ran again.
   - The four `border-strong` rows above changed, and no other row did.
   - The script exited 1, only because three `KNOWN_FAILURES` entries now pass: "light:strong border on card", "light:strong border on screen" and "dark:strong border on card". Phase 4 deletes them in the same commit as the token change.
5. **Restore check.** This checkout's `design-tokens.json` and `theme.generated.ts` were never edited. `git status` and `git diff` on both were empty afterwards.

**Alternatives rejected**

- **Change `c.border`.** Every card edge and divider would darken, for no criterion.
- **Light `color.neutral.500`** (4.46 on `surface`, 4.14 on `background`). It passes with more margin, but every secondary button, radio ring, toggle and stepper would look heavier.
- **Dark `color.secondary.500`** (2.91 on `surface`). It fails.

**What else changes with it.** These are every `c["border-strong"]` user:

- `button.tsx`: the secondary outline;
- `notice-banner.tsx`: the border;
- `radio-card.tsx`: the unselected dot ring;
- `stepper.tsx`: the border;
- `toggle.tsx`: the border and the off-state fill;
- `bottom-sheet.tsx`: the grabber;
- `bean-row.tsx`: the empty-bean stroke.

Each gets darker in light and lighter in dark, and Phase 4's re-capture covers them. The Figma-derived design system still sets `semantic-light-border-strong` to `neutral-300` and `semantic-dark-border-strong` to `secondary-600`. It needs the same change, or the canvas and the app drift apart.

## 6. Sketches

There are 12 artboards: three screens (the sign-in code step, the scan member-code fallback, the register-café form), each at the default and the largest text size, each in light and dark.

| Screen | State sketched |
| --- | --- |
| Sign-in code step | field-level server error: a wrong code, with the digits kept |
| Scan member-code fallback | a form-level answer about a typed value: an unknown code, shown as a field error with the camera kept |
| Register café | form-level error: the request failed, with the name kept |

All 12 are on the canvas, and the maintainer approved them on 2026-12-19. The canvas is private to the maintainer, so a link opens only for them until they share it.

| Screen | Light, default | Light, largest | Dark, default | Dark, largest |
| --- | --- | --- | --- | --- |
| Sign-in code step | [1](https://claude.ai/artifact/Sw9pbWYj2KwPk7sbWaTGXp#artboard-Main) | [2](https://claude.ai/artifact/Sw9pbWYj2KwPk7sbWaTGXp#artboard-code-light-largest) | [3](https://claude.ai/artifact/Sw9pbWYj2KwPk7sbWaTGXp#artboard-code-dark-default) | [4](https://claude.ai/artifact/Sw9pbWYj2KwPk7sbWaTGXp#artboard-code-dark-largest) |
| Scan member-code fallback | [5](https://claude.ai/artifact/Sw9pbWYj2KwPk7sbWaTGXp#artboard-scan-light-default) | [6](https://claude.ai/artifact/Sw9pbWYj2KwPk7sbWaTGXp#artboard-scan-light-largest) | [7](https://claude.ai/artifact/Sw9pbWYj2KwPk7sbWaTGXp#artboard-scan-dark-default) | [8](https://claude.ai/artifact/Sw9pbWYj2KwPk7sbWaTGXp#artboard-scan-dark-largest) |
| Register café | [9](https://claude.ai/artifact/Sw9pbWYj2KwPk7sbWaTGXp#artboard-register-light-default) | [10](https://claude.ai/artifact/Sw9pbWYj2KwPk7sbWaTGXp#artboard-register-light-largest) | [11](https://claude.ai/artifact/Sw9pbWYj2KwPk7sbWaTGXp#artboard-register-dark-default) | [12](https://claude.ai/artifact/Sw9pbWYj2KwPk7sbWaTGXp#artboard-register-dark-largest) |

**Each largest-size board also has a half-scale phone.**

- **Code step and scan:** the typing state, which shows the field and its hint above the keyboard.
- **Register café:** the rejected fixed-header layout, which shows why the header scrolls (§1.8, rule 5).

**Line breaks** on these boards come from Manrope's advance widths, not from eyeballing.

## 7. For Phase 4

- **`TextField`.** It takes `label`, `hint` and `error`, and draws the whole group (§1.2 to §1.6):
  - the label;
  - the ring wrapper;
  - the field, with the border and padding swap;
  - the slot;
  - the accessibility label;
  - the hiding of the label and slot from assistive tech;
  - the minimum height from `useButtonMinHeight`.

  `register-cafe-form.tsx`'s hand-built box and the centred `ErrorText` go away.
- **Form-level error.** A `StatusStrip` danger placement with no self-announcement, the detail at `t.font.size.sm`, and the icon at `22 × fontScale`.
- **One form hook for each screen.** It handles touched and submitted state, focuses the first invalid field, calls `reveal`, and runs the shared announcer (§1.6).
- **`Screen`.** It gets the `reveal(ref)` API, top alignment while the keyboard is visible, the dismiss fallback, and a scrolling header at accessibility sizes (§1.8).
- **`check-contrast.mjs`:**
  - delete the three now-passing `KNOWN_FAILURES` entries;
  - remove the "focus border" and "placeholder" pairs;
  - swap "selected option border" for "selected radio dot";
  - add "field label" (`foreground` on `background`).
- **Tests.** As in #576's acceptance criteria, with these additions:
  - the accessibility label, at rest and in error;
  - the value surviving an error;
  - the error clearing on a valid edit and staying on an invalid one.

## 8. Unverified

Each item needs a device run in Phase 4.

- Whether VoiceOver and TalkBack speak the field's label after `sendAccessibilityEvent(ref, 'focus')` (§1.6). The fallback is defined.
- How TalkBack orders a `TextInput`'s `accessibilityLabel` and its value.
- Whether the icon matches the first line under Android 14's non-linear font scaling at 2.0 (§1.7).
- The negative-margin ring wrapper on Android (§1.4).
- The iPhone 17 Pro insets used in §1.8 and in the sketches: 62 at the top and 34 at the bottom. The keyboard height (about 308) is measured from a screenshot, ± 2 pt.
- The line counts at the largest size. They come from Manrope's advance widths without kerning, so React Native may break a line one word differently.
