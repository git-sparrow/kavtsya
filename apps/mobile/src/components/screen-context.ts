import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type RefObject,
} from "react";
import {
  Keyboard,
  type ScrollView,
  useWindowDimensions,
  type View,
} from "react-native";

export const ACCESSIBILITY_FONT_SCALE = 1.786;
/** At the accessibility text sizes a row stacks, so its text gets the full width. */
export const useLargeText = () =>
  useWindowDimensions().fontScale >= ACCESSIBILITY_FONT_SCALE;
type Group = RefObject<View | null>;
const ScreenContext = createContext({
  reveal: (_group: Group) => {},
  revealAfterFailedSubmit: (_group: Group) => {},
  forget: (_group: Group) => {},
});
export const ScreenProvider = ScreenContext.Provider;
export const useScreen = () => useContext(ScreenContext);

export function useScreenScroll(margin: number) {
  const scroll = useRef<ScrollView>(null);
  const content = useRef<View>(null);
  const height = useRef(0);
  const offset = useRef(0);
  const active = useRef<Group | null>(null);
  const failed = useRef<Group | null>(null);
  const dismissed = useRef<Group | null>(null);

  const screen = useMemo(() => {
    function reveal(group: Group) {
      active.current = group;
      if (failed.current !== group) failed.current = null;
      requestAnimationFrame(() => {
        const node = group.current;
        if (
          !node ||
          !content.current ||
          active.current !== group ||
          !height.current
        )
          return;
        node.measureLayout(content.current, (_x, top, _width, size) => {
          if (active.current !== group || group.current !== node) return;
          const tall = size > height.current - 2 * margin;
          if (tall && failed.current === group && Keyboard.isVisible()) {
            failed.current = null;
            dismissed.current = group;
            Keyboard.dismiss();
            return;
          }
          if (Keyboard.isVisible()) failed.current = null;
          let y = offset.current;
          if (tall || top < y + margin) y = top - margin;
          else if (top + size > y + height.current - margin)
            y = top + size + margin - height.current;
          if (y !== offset.current)
            scroll.current?.scrollTo({ y, animated: true });
        });
      });
    }
    return {
      reveal,
      revealAfterFailedSubmit(group: Group) {
        failed.current = group;
        reveal(group);
      },
      forget(group: Group) {
        if (active.current === group) active.current = null;
        if (failed.current === group) failed.current = null;
      },
    };
  }, [margin]);

  const refresh = useCallback(() => {
    if (active.current) screen.reveal(active.current);
  }, [screen]);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", refresh);
    const change = Keyboard.addListener("keyboardDidChangeFrame", refresh);
    const hide = Keyboard.addListener("keyboardDidHide", () => {
      const group = dismissed.current;
      dismissed.current = null;
      failed.current = null;
      if (group && !active.current) screen.reveal(group);
      else refresh();
    });
    return () => {
      show.remove();
      change.remove();
      hide.remove();
    };
  }, [screen, refresh]);
  function resize(viewport: number) {
    height.current = viewport;
    refresh();
  }
  function recordOffset(y: number) {
    offset.current = y;
  }
  return { screen, scroll, content, resize, recordOffset };
}
