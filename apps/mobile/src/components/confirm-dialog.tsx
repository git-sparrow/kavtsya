import { announce } from "@/lib/announce";
import { useCallback, useRef } from "react";
import {
  AccessibilityInfo,
  findNodeHandle,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/avatar";
import { Button } from "@/components/button";
import { Icon, type IconName } from "@/components/icon";
import { Heading, Text } from "@/components/text";
import { fontFamily, useTheme } from "@/theme";

/**
 * How hard the dialog pushes back (catalog §10):
 * - `neutral` — reversible action: confirm is `primary`, focus starts on it (6c, 6d, 8c).
 * - `danger` — irreversible: confirm is solid `danger` and focus starts on the
 *   SAFE action, so a screen-reader user never lands on the destructive button (6b, 7d).
 */
export type ConfirmTone = "neutral" | "danger";

/** The context chip above the title: a glyph on a tinted circle, or a person. */
export type ConfirmChip =
  { glyph: IconName; tone?: "primary" | "danger" } | { avatar: string };

/** A stable no-op, so a non-dismissible dialog doesn't allocate one per render. */
const noop = () => {};

/**
 * The app's confirm dialog (catalog §10, redesign turn 6) — the replacement for
 * OS alerts, so a destructive question is asked in the brand's own type and «ти»
 * voice: scrim, `radius-xl` card, a context chip that names *what* is affected,
 * a serif title, the consequences in `text-secondary`, then full-width 48pt
 * buttons stacked with the confirm on top.
 *
 * Rules the anatomy enforces, not the caller:
 * - Buttons carry verbs, never «Так/Ні» — `confirmLabel`/`cancelLabel` are required.
 * - Focus placement follows `tone` (safe action first on a danger dialog), and the
 *   card traps assistive focus while it is open (`accessibilityViewIsModal`).
 * - The question is spoken on open — focus sits on a button, so without the
 *   announcement a screen-reader user would hear the verb and not the
 *   consequences. (React Native has no `alertdialog` role: the modal flag traps
 *   focus, `role="alert"` + the announcement carry the rest of §10's contract.)
 * - The scrim and the OS back gesture cancel — except when `dismissible` is off
 *   (the delete-account class of dialog, where only an explicit button decides).
 *
 * Render it only while it should be open (`{pending ? <ConfirmDialog …/> : null}`);
 * `busy` keeps it open with the confirm button spinning, so the caller can await
 * the server before it closes (and a second tap can't double-submit).
 */
export function ConfirmDialog({
  tone = "neutral",
  chip,
  title,
  body,
  confirmLabel,
  cancelLabel,
  dismissible = true,
  busy = false,
  onConfirm,
  onCancel,
  testID,
}: {
  tone?: ConfirmTone;
  chip?: ConfirmChip;
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  dismissible?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  testID?: string;
}) {
  const t = useTheme();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // The scrim's padding on every side, so the card never outgrows the screen.
  const maxCardHeight = height - insets.top - insets.bottom - 2 * t.space[6];
  const confirmRef = useRef<View>(null);
  const cancelRef = useRef<View>(null);

  // On open: speak the question, then park focus on the safe action (danger) or
  // the confirm (neutral). Both happen in `onShow` — before the modal is mounted
  // there is no node to focus.
  const onShow = useCallback(() => {
    announce(`${title}. ${body}`);
    const target = tone === "danger" ? cancelRef.current : confirmRef.current;
    const node = target && findNodeHandle(target);
    if (node) AccessibilityInfo.setAccessibilityFocus(node);
  }, [tone, title, body]);

  const dismiss = dismissible ? onCancel : noop;

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onShow={onShow}
      onRequestClose={dismiss}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: t.c.scrim,
          justifyContent: "center",
          padding: t.space[6],
        }}
      >
        <Pressable
          testID={testID ? `${testID}.scrim` : undefined}
          // Tapping the scrim cancels (unless the dialog is non-dismissible), but
          // it is a pointer affordance only: as an accessibility element it would
          // duplicate the real «Скасувати» button in a full-screen target.
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          onPress={dismiss}
          style={StyleSheet.absoluteFill}
        />
        {/* A sibling of the scrim, not its child: a card nested in the scrim's
            Pressable never lets its ScrollView take the drag. The card itself is
            not an accessibility element — as one it would swallow the chip, text,
            and buttons into a single aggregated announcement. */}
        <View
          testID={testID}
          accessible={false}
          accessibilityViewIsModal
          // VoiceOver's two-finger scrub dismisses like the scrim and Android Back.
          onAccessibilityEscape={dismiss}
          style={{
            backgroundColor: t.c.surface,
            borderRadius: t.radius.xl,
            borderWidth: 1,
            borderColor: t.c.border,
            overflow: "hidden",
          }}
        >
          {/* Scrolls when enlarged text makes the dialog taller than the screen. */}
          <ScrollView
            style={{ maxHeight: maxCardHeight }}
            contentContainerStyle={{ padding: t.space[5], gap: t.space[4] }}
          >
            {chip ? <ContextChip chip={chip} tone={tone} /> : null}

            {/* Title + consequences read as one element; the buttons stay
              separately reachable because the group wraps only the text. */}
            <View
              accessible
              accessibilityRole="alert"
              accessibilityLiveRegion="assertive"
              accessibilityLabel={`${title}. ${body}`}
              style={{ gap: t.space[2] }}
            >
              <Heading size={23} accessibilityRole="header">
                {title}
              </Heading>
              <Text
                style={{
                  fontSize: t.font.size.base,
                  lineHeight: t.font.size.base * t.font.lineHeight.snug,
                  fontFamily: fontFamily.body.regular,
                  color: t.c["text-secondary"],
                }}
              >
                {body}
              </Text>
            </View>

            {/* Confirm on top, the safe action below it — `secondary` carries its
              own `space-2` top margin, which completes the gap. */}
            <View style={{ gap: t.space[1] }}>
              <Button
                ref={confirmRef}
                title={confirmLabel}
                variant={tone === "danger" ? "danger" : "primary"}
                busy={busy}
                testID={testID ? `${testID}.confirm` : undefined}
                onPress={onConfirm}
              />
              <Button
                ref={cancelRef}
                title={cancelLabel}
                variant="secondary"
                disabled={busy}
                testID={testID ? `${testID}.cancel` : undefined}
                onPress={onCancel}
              />
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/**
 * The context chip: whichever thing the dialog is about, shown before the
 * question — a person (avatar + name) for staff actions (6c/6d), or a glyph on a
 * tinted circle for account-level ones (the danger warning of 6b, the storefront
 * of 7a). Decorative on its own; the title and body carry the meaning.
 */
function ContextChip({ chip, tone }: { chip: ConfirmChip; tone: ConfirmTone }) {
  const t = useTheme();

  if ("avatar" in chip) {
    return (
      <View
        style={{ flexDirection: "row", alignItems: "center", gap: t.space[3] }}
      >
        <Avatar name={chip.avatar} size={32} />
        <Text
          style={{
            flexShrink: 1,
            fontSize: t.font.size.base,
            fontFamily: fontFamily.body.bold,
            color: t.c.foreground,
          }}
        >
          {chip.avatar}
        </Text>
      </View>
    );
  }

  const danger = (chip.tone ?? tone) === "danger";
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: 54,
        height: 54,
        borderRadius: t.radius.full,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: danger
          ? t.c["danger-surface"]
          : t.c["primary-surface"],
        // `primary-surface` collapses onto `surface` in dark (standing rule) —
        // ring the circle so it doesn't vanish.
        borderWidth: t.themeName === "dark" ? 1 : 0,
        borderColor: danger ? t.c.danger : t.c.primary,
      }}
    >
      <Icon
        name={chip.glyph}
        size={26}
        color={danger ? t.c.danger : t.c.primary}
        strokeWidth={1.8}
      />
    </View>
  );
}
