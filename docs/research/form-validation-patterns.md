# Form validation patterns: primary sources

Sources for the form validation pattern in #576. Phases 2 to 4 cite this file. Every source was read on 2026-12-18. The confirmation table checks each rule and number from the issue's acceptance criteria against the mobile sources. The sections after it list each source's rules with a short quote.

## How the sources were read

The two design-system sites render with JavaScript, so a plain page fetch returns no body text. Each source was read from the data that its page loads:

- Apple HIG: the JSON that each page loads, `https://developer.apple.com/tutorials/data/design/human-interface-guidelines/<page>.json`.
- Material Design 3: the content JSON that each page loads, `https://m3.material.io/_dsm/content/m3/2026-12-17_12-20-16/<page id>.json`. The text-field page JSON has `updatedTimestamp` 2026-12-09.
- React Native: the 0.86 docs, which match the app's `react-native` 0.86.3. The source files are in `facebook/react-native-website` at `website/versioned_docs/version-0.86/`. The prop list was also checked against `Libraries/Components/View/ViewAccessibility.d.ts` in the installed `react-native@0.86.3`, after `pnpm install --frozen-lockfile` in this repo.
- W3C: the HTML of the Group Draft Note dated 6 May 2025, and of WCAG2ICT for the CSS pixel definition.
- modern-web-guidance: raw Markdown at commit `f86bda7`. The guides live under `skills/modern-web-guidance/guides/`, not at the repo root.

## Sources

| Id | Source | Link |
| --- | --- | --- |
| HIG-TF | Apple HIG, Text fields | [hig-tf] |
| HIG-A11Y | Apple HIG, Accessibility | [hig-a11y] |
| HIG-TYPE | Apple HIG, Typography | [hig-type] |
| HIG-VO | Apple HIG, VoiceOver | [hig-vo] |
| HIG-BTN | Apple HIG, Buttons | [hig-btn] |
| HIG-LAYOUT | Apple HIG, Layout | [hig-layout] |
| M3-TF | Material 3, Text fields: Overview, Specs, Guidelines, and Accessibility tabs | [m3-tf] |
| M3-STRUCT | Material 3, Designing: Structure (target sizes) | [m3-struct] |
| M3-CONTRAST | Material 3, Designing: Color contrast | [m3-contrast] |
| MDC-TF | Material Components for Android, `TextField.md` | [mdc-tf] |
| RN-A11Y | React Native 0.86, Accessibility | [rn-a11y] |
| RN-AI | React Native 0.86, `AccessibilityInfo` | [rn-ai] |
| RN-TI | React Native 0.86, `TextInput` | [rn-ti] |
| W3C-MOB | W3C, Guidance on Applying WCAG 2.2 to Mobile Applications (Group Draft Note, 6 May 2025) | [w3c-mob] |
| W3C-ICT | W3C, WCAG2ICT, Applying "CSS pixel" to non-web software | [w3c-ict] |
| MWG | GoogleChrome/modern-web-guidance at `f86bda7`: `forms.md`, `required-field-feedback.md`, `accessible-error-announcement.md`, `sms-otp-form.md` | [mwg-forms], [mwg-req], [mwg-ann], [mwg-otp] |

W3C-MOB is a draft note. W3C does not endorse it. For 1.4.3, 1.4.4, 1.4.11, 2.5.8, and 3.3.2, its mobile-specific section reads "Placeholder. Note: Work In Progress". For those criteria, only the WCAG2ICT text that it quotes applies.

## Confirmation table

Each verdict states what the mobile sources say: Apple, Material, React Native, and W3C. modern-web-guidance is the origin of the behaviour rules, so it does not count as confirmation.

### Behaviour rules

| Rule from #576 | Verdict | Evidence |
| --- | --- | --- |
| An error appears only after the person leaves the field or submits. | Confirmed by Apple, with one exception. | [HIG-TF][hig-tf]: "when entering an email address, it's best to validate when people switch to another field; when creating a user name or password, validation needs to happen before people switch to another field." Kavtsya has no user name or password field, so the exception does not apply today. Material does not address timing. |
| After a failed submit, focus moves to the first field in error. | Not addressed. | No mobile source states this rule. React Native gives two mechanisms. `TextInput` `.focus()` "makes the native input request focus" ([RN-TI][rn-ti]). `AccessibilityInfo.sendAccessibilityEvent(ref, 'focus')` moves screen-reader focus ([RN-AI][rn-ai]). |
| One announcement per screen for a newly shown error. | Not addressed. Material leans the other way. | [M3-TF][m3-tf] Accessibility: "When there's an error, the role is Alert." That role applies to each field's message, so three invalid fields give three alerts. [MDC-TF][mdc-tf]: each `TextInputLayout` error has a polite live region by default. [HIG-VO][hig-vo] asks only to "Inform VoiceOver when visible content or layout changes occur." In React Native, `announceForAccessibility` interrupts current speech by default. Only iOS can queue it behind current speech ([RN-AI][rn-ai]). |
| Every field has a visible label. The placeholder is not the label. | Confirmed. Material is strict and Apple is soft. | [M3-TF][m3-tf] Guidelines: "Label text should: Always be visible". [HIG-TF][hig-tf]: "Because placeholder text disappears when people start typing, it can also be useful to include a separate label". WCAG 3.3.2 requires a label or instructions, but it does not say whether a placeholder counts ([W3C-MOB][w3c-mob-332]). |
| Label-to-field spacing is smaller than group-to-group spacing. | Confirmed as a principle, with no numbers. | [HIG-TF][hig-tf]: "leave enough space between them so people can easily see which input field belongs with each introductory label." [HIG-LAYOUT][hig-layout]: use "negative space" to "show which elements are related". A Material label sits inside the field, so Material has no label-to-field gap. Its gap between fields is at least 20dp ([M3-TF][m3-tf] Guidelines). |
| A format hint for the code field stays above the field. | Not addressed. Material convention contradicts it. **Decided 2026-12-19 by the maintainer: the hint goes below the field**, in Material's supporting-text slot, like every other field's hint. The keyboard must not cover it, so the screen keeps the field and its hint above the keyboard. | No mobile source addresses keyboard or autofill covering a hint. [M3-TF][m3-tf] puts supporting text below every field (anatomy item 9, "Supporting text"). The above-the-field rule comes only from [MWG sms-otp-form][mwg-otp], for web autofill pop-ups. |

### Typography, spacing, and state rules

| Rule from #576 | Verdict | Evidence |
| --- | --- | --- |
| The error differs from the hint in more than colour, by weight, icon, or both. | Confirmed. | [M3-TF][m3-tf]: "Use an error icon when showing an error state. This provides an additional indicator." [HIG-A11Y][hig-a11y]: "Convey information with more than color alone." WCAG 1.4.1 applies directly to mobile apps ([W3C-MOB][w3c-mob-141]). |
| The hint and the error sit directly under the field, aligned to its leading edge. | Partly confirmed by Material: under the field, but inset from its edge, and wrapped errors may change the spacing. Phase 3 sets the exact alignment; the large-text capture checks it. | [M3-TF][m3-tf] Specs: supporting text has an inset of 12dp (baseline) or 16dp (expressive), and a top padding of 4dp or 2dp. |
| Swapping a hint for an error causes no layout jump. | Confirmed by Material. | [M3-TF][m3-tf]: "Replace supporting text with error text when a text field is invalid. This maintains layout height without pushing content down." Longer errors "can wrap to multiple lines as long as spacing between fields adjusts automatically." [MDC-TF][mdc-tf]: "Non-null error text will replace any existing helper text." |
| At the largest text size, nothing clips or overlaps. | Confirmed. | [HIG-TYPE][hig-type]: "Make sure your app's layout adapts to all font sizes" and "Keep text truncation to a minimum as font size increases." [M3-TF][m3-tf]: "Don't truncate label text." |

### Numbers flagged unverified in #576

| Number | Verdict | Evidence |
| --- | --- | --- |
| 4.5:1 for hint, label, placeholder, and error text (1.4.3) | Confirmed. | WCAG 1.4.3: "at least 4.5:1". Large-scale text needs 3:1 ([W3C-MOB][w3c-mob-143]). [HIG-A11Y][hig-a11y] table: "Up to 17 pts, All, 4.5:1". "18 pts, All, 3:1". "All, Bold, 3:1". Apple's bold row is looser than WCAG's large-text definition, so use WCAG's. [M3-CONTRAST][m3-contrast]: "Small text: At least 4.5:1", with large text at "14 pt bold/18 pt regular and up". [M3-TF][m3-tf] Accessibility writes "4:5:1", which is a typo for 4.5:1. [HIG-A11Y][hig-a11y]: "check the minimum contrast in both light and dark appearances." |
| 3:1 for field borders in every state (1.4.11) | Confirmed. | WCAG 1.4.11: "at least 3:1 against adjacent color(s)" for "Visual information required to identify user interface components and states". WCAG2ICT replaces "user agent" with "user agent or platform software" ([W3C-MOB][w3c-mob-1411]). [M3-TF][m3-tf]: "Icons must provide at least 3:1 contrast." Inactive components are exempt from 1.4.3 and 1.4.11. |
| 44 pt touch target on iOS | Confirmed. | [HIG-A11Y][hig-a11y]: iOS "Default control size 44x44 pt, Minimum control size 28x28 pt". [HIG-BTN][hig-btn]: "a button needs a hit region of at least 44x44 pt". |
| 48 dp touch target on Android | Confirmed. | [M3-STRUCT][m3-struct]: "consider making touch targets at least 48 x 48dp", "about 9mm", and "Note: iOS recommends 44 x 44dp targets." [M3-TF][m3-tf]: icon buttons in a field must "meet minimum tap targets". [MDC-TF][mdc-tf]: start and end icons have a minimum size of `48dp`. |
| 2.5.8 Target Size (Minimum) | Confirmed. The WCAG floor is 24, below both platform numbers. | WCAG 2.5.8: "at least 24 by 24 CSS pixels", with spacing, equivalent, inline, and essential exceptions ([W3C-MOB][w3c-mob-258]). [W3C-ICT][w3c-ict]: non-web software uses "points (pt) for iOS and macOS, density-independent pixels (dp) for Android". So 44 pt and 48 dp are platform guidance above the WCAG AA floor of 24 pt or 24 dp. |
| 1.4.4: every message is readable in full in the large-text pass | Confirmed. | WCAG 1.4.4: text resizes "up to 200 percent without loss of content or functionality". WCAG2ICT note 2: where the platform does not scale all text to 200%, scale "to the extent supported by user settings in the platform" ([W3C-MOB][w3c-mob-144]). [HIG-A11Y][hig-a11y]: "give people the option to enlarge text by at least 200 percent". In React Native, `TextInput` `allowFontScaling` defaults to `true` ([RN-TI][rn-ti]). |
| 1.4.1 and 3.3.1: an error is identified in text and by more than colour | Confirmed. | WCAG 3.3.1: "the item that is in error is identified and the error is described to the user in text". The criterion "applies directly as written" ([W3C-MOB][w3c-mob-331]). For 1.4.1, see the first row of the typography table. |
| The error is announced when it appears and is read with its field | Confirmed as a goal. React Native has no direct mechanism. | [M3-TF][m3-tf]: "Supporting text should be included as helper text description, like the aria-describedby field on web. As a fallback, the main label can contain both label text and supporting text." WCAG 4.1.3 for non-web software: status messages must reach assistive technology "without receiving focus", through platform accessibility services ([W3C-MOB][w3c-mob-413]). For the React Native gaps, see the next section. |

## React Native 0.86 mechanisms

React Native has no prop that marks a field invalid or ties a message to a field. The installed 0.86.3 types have no `aria-invalid`, `aria-describedby`, or `aria-errormessage`. `accessibilityState` has only `disabled`, `selected`, `checked`, `busy`, and `expanded` ([RN-A11Y][rn-a11y]). The table lists what exists.

| Mechanism | Platforms | What it does |
| --- | --- | --- |
| `accessibilityLabel`, `aria-label` | iOS, Android | The screen reader speaks this string when the element is selected. By default, the label joins all child `Text` nodes with spaces ([RN-A11Y][rn-a11y]). |
| `accessibilityHint` | iOS, Android | On iOS, VoiceOver reads the hint after the label "if the user has hints enabled" ([RN-A11Y][rn-a11y]). So an error must not exist only in the hint. |
| `accessibilityLabelledBy`, `aria-labelledby` | Android only | Links a `TextInput` to the `nativeID` of a label element ([RN-A11Y][rn-a11y]). |
| `accessibilityLiveRegion`, `aria-live` | Android only | Values are `none` (or `off`), `polite`, and `assertive`. TalkBack announces changes to the view ([RN-A11Y][rn-a11y]). |
| `AccessibilityInfo.announceForAccessibility(text)` | iOS, Android | Posts a string for the screen reader to announce. It interrupts current speech by default ([RN-AI][rn-ai]). |
| `announceForAccessibilityWithOptions(text, { queue, priority })` | Options are iOS only | `queue: true` waits behind current speech. `priority` is `'low'`, `'default'`, or `'high'` ([RN-AI][rn-ai]). |
| `announcementFinished` event | iOS only | Fires when an announcement ends ([RN-AI][rn-ai]). |
| `AccessibilityInfo.sendAccessibilityEvent(ref, 'focus')` | iOS, Android | Moves screen-reader focus. The target view needs `accessible={true}`. `setAccessibilityFocus` is deprecated in favour of this method ([RN-AI][rn-ai]). |
| `TextInput` `.focus()` | iOS, Android | Requests input focus, which opens the keyboard ([RN-TI][rn-ti]). |
| `TextInput` `allowFontScaling`, `maxFontSizeMultiplier` | iOS, Android | Font scaling follows the system text size by default. `maxFontSizeMultiplier` caps it ([RN-TI][rn-ti]). |

The following conclusions are inferred from the sources above, not stated by any one of them:

- To read the error with its field on both platforms, put it in the field's `accessibilityLabel`, as the [M3-TF][m3-tf] fallback describes. Do not use `accessibilityHint` alone.
- Android can announce a new error through a live region. iOS has no live region in React Native, so it needs `announceForAccessibility`. One shared announcement call per screen gives the same result on both platforms.
- Each new error is spoken once, by exactly one path. When a submit fails field validation, focus moves to the first invalid field, whose `accessibilityLabel` already carries the error, so that move is the announcement and the shared call stays silent. Unverified: whether the screen reader follows the move and speaks the label. On Android, `sendAccessibilityEvent(ref, 'focus')` sends an input-focus event (`TYPE_VIEW_FOCUSED`), which is not the same as accessibility focus, and when focus is already on the field, as after submitting with the keyboard's Go key, nothing moves at all. Phase 4 checks both cases, focus moving from another element and staying on the field, with TalkBack and VoiceOver; wherever the label is not spoken, the shared call speaks the error instead, still once. Every other new error goes through the one shared call: an error that appears on blur, and a form-level error with no invalid field to focus, such as a campaign that passes validation and then fails to send. The shared call must not cut off speech: on iOS, `announceForAccessibilityWithOptions(message, { queue: true })` waits for current speech ([RN-AI][rn-ai]); on Android, a polite live region. Phase 4 checks the sequencing on device.

## modern-web-guidance cross-check

The rules carry over to the app. The HTML, CSS, and ARIA mechanisms do not, because React Native has no DOM.

| modern-web-guidance rule | Carries over | Web mechanism that does not carry over | React Native equivalent |
| --- | --- | --- | --- |
| Validate on blur if the field was edited, clear the error once an edit resolves it, and block on submit ([forms.md][mwg-forms] section 4) | Yes. An edit that leaves the value invalid keeps the error, as #576's tests require. | `:user-invalid`, `ValidityState`, `setCustomValidity` | Touched and submitted flags in form state, with `onBlur`, `onChangeText`, and a submit handler. |
| Move focus to the first invalid field or an error summary after a failed submit ([forms.md][mwg-forms], [accessible-error-announcement.md][mwg-ann]) | Yes, as the first invalid field, which #576 requires | Native validation focus, and `novalidate` | `TextInput` `.focus()` and `sendAccessibilityEvent(ref, 'focus')`. |
| Announce an error that appears on blur through one polite live region for the page ([accessible-error-announcement.md][mwg-ann]) | Yes | `aria-live` region | `announceForAccessibilityWithOptions(message, { queue: true })` on iOS, so it waits for current speech. A polite live region on Android. |
| Mark the field invalid, and link the message to the field only while the field is invalid ([accessible-error-announcement.md][mwg-ann], [required-field-feedback.md][mwg-req]) | Yes | `aria-invalid`, `aria-describedby` | None in React Native 0.86. Put the error in `accessibilityLabel`. |
| Show error text so that colour is not the only signal. Start each message with an icon that has a text alternative, or word every message as an error ([required-field-feedback.md][mwg-req]) | Yes | `:user-invalid` styling | Icon plus text. Material confirms the error icon. |
| Use a visible label, not a placeholder, and keep format instructions in the label or in persistent helper text ([forms.md][mwg-forms] section 2) | Yes | `<label for>` | A `Text` label above the field, with `accessibilityLabelledBy` on Android. |
| The gap between a label and its input is smaller than the gap between groups ([forms.md][mwg-forms] section 2) | Yes | CSS `gap` and `margin` | `t.space` tokens. |
| Keep the submit button enabled, and disable it only after a valid submit ([forms.md][mwg-forms] section 4, [required-field-feedback.md][mwg-req]) | Yes | `disabled` attribute | `Pressable` `disabled` with `accessibilityState.disabled`. |
| Put the code-field format hint above the input, because autofill and keyboards cover it ([sms-otp-form.md][mwg-otp]) | Partly. Material places supporting text below the field. | `autocomplete="one-time-code"`, WebOTP | `autoComplete="one-time-code"` works on both platforms, and `sms-otp` is Android only. On iOS, `textContentType="oneTimeCode"` marks a field for "a code arriving in an SMS" ([RN-TI][rn-ti]). |
| Use one input for the whole code, not one box per digit ([sms-otp-form.md][mwg-otp], [forms.md][mwg-forms] section 3) | Yes | `inputmode="numeric"` | One `TextInput` with `keyboardType="number-pad"`, a value that works on both platforms ([RN-TI][rn-ti]). |
| Tap targets are at least 48px ([forms.md][mwg-forms] section 5) | Yes, as 44 pt on iOS and 48 dp on Android | CSS `min-height` | `minHeight` and `hitSlop`. |

## Gaps

- No mobile source addresses these three behaviour rules: focus on the first invalid field after submit, one announcement per screen, and a code-field hint above the field. They rest on modern-web-guidance alone. Phase 3 should treat them as Kavtsya decisions, not platform requirements. The maintainer has decided the last one: the hint goes below the field (2026-12-19).
- Material's per-field Alert role conflicts with one announcement per screen when a submit shows several errors. #576 already requires one announcement per screen, so the spec keeps that rule; Material's per-field alert is context, not an option.
- W3C-MOB has no mobile-specific text yet for 1.4.3, 1.4.4, 1.4.11, 2.5.8, or 3.3.2. Only the WCAG2ICT text that it quotes applies.

[hig-tf]: https://developer.apple.com/design/human-interface-guidelines/text-fields
[hig-a11y]: https://developer.apple.com/design/human-interface-guidelines/accessibility
[hig-type]: https://developer.apple.com/design/human-interface-guidelines/typography
[hig-vo]: https://developer.apple.com/design/human-interface-guidelines/voiceover
[hig-btn]: https://developer.apple.com/design/human-interface-guidelines/buttons
[hig-layout]: https://developer.apple.com/design/human-interface-guidelines/layout
[m3-tf]: https://m3.material.io/components/text-fields/guidelines
[m3-struct]: https://m3.material.io/foundations/designing/structure
[m3-contrast]: https://m3.material.io/foundations/designing/color-contrast
[mdc-tf]: https://github.com/material-components/material-components-android/blob/master/docs/components/TextField.md
[rn-a11y]: https://reactnative.dev/docs/0.86/accessibility
[rn-ai]: https://reactnative.dev/docs/0.86/accessibilityinfo
[rn-ti]: https://reactnative.dev/docs/0.86/textinput
[w3c-mob]: https://www.w3.org/TR/wcag2mobile-22/
[w3c-mob-141]: https://www.w3.org/TR/wcag2mobile-22/#success-criterion-1-4-1-use-of-color
[w3c-mob-143]: https://www.w3.org/TR/wcag2mobile-22/#success-criterion-1-4-3-contrast-minimum
[w3c-mob-144]: https://www.w3.org/TR/wcag2mobile-22/#success-criterion-1-4-4-resize-text
[w3c-mob-1411]: https://www.w3.org/TR/wcag2mobile-22/#success-criterion-1-4-11-non-text-contrast
[w3c-mob-258]: https://www.w3.org/TR/wcag2mobile-22/#success-criterion-2-5-8-target-size-minimum
[w3c-mob-331]: https://www.w3.org/TR/wcag2mobile-22/#success-criterion-3-3-1-error-identification
[w3c-mob-332]: https://www.w3.org/TR/wcag2mobile-22/#success-criterion-3-3-2-labels-or-instructions
[w3c-mob-413]: https://www.w3.org/TR/wcag2mobile-22/#success-criterion-4-1-3-status-messages
[w3c-ict]: https://www.w3.org/TR/wcag2ict-22/#applying-css-pixel-to-non-web-documents-and-software
[mwg-forms]: https://github.com/GoogleChrome/modern-web-guidance/blob/f86bda736bdb4cf7391e097b74adb0c2c8b700d0/skills/modern-web-guidance/guides/forms/forms.md
[mwg-req]: https://github.com/GoogleChrome/modern-web-guidance/blob/f86bda736bdb4cf7391e097b74adb0c2c8b700d0/skills/modern-web-guidance/guides/forms/required-field-feedback.md
[mwg-ann]: https://github.com/GoogleChrome/modern-web-guidance/blob/f86bda736bdb4cf7391e097b74adb0c2c8b700d0/skills/modern-web-guidance/guides/accessibility/accessible-error-announcement.md
[mwg-otp]: https://github.com/GoogleChrome/modern-web-guidance/blob/f86bda736bdb4cf7391e097b74adb0c2c8b700d0/skills/modern-web-guidance/guides/forms/sms-otp-form.md
