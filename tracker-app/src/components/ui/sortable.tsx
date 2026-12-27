import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, Platform, View, type ViewStyle } from 'react-native';
import { moveId } from '@life/domain';
import { useTheme } from '@/theme';
import { Icon } from './icon';

type Drag = { id: string; from: number; to: number; height: number };

/** On the web (the PWA) the grip must not scroll the page or select text while you drag it. */
const webGrip = Platform.OS === 'web' ? ({ cursor: 'grab', touchAction: 'none', userSelect: 'none' } as unknown as ViewStyle) : null;

/**
 * A list you put in your own order: hold the grip on the left of a row and drag it up or down.
 * VoiceOver users get "Move up" and "Move down" actions on the grip.
 * Put it inside a `Panel list` (it draws its own lines between rows), and turn the screen's scrolling off while
 * `onDragChange(true)`, so the finger moves the row and not the page.
 */
export function SortableList({
  ids,
  label,
  renderItem,
  onReorder,
  onDragChange,
}: {
  ids: readonly string[];
  /** What a screen reader calls each row */
  label: (id: string) => string;
  /** The row; `grip` goes first in it */
  renderItem: (id: string, grip: ReactNode) => ReactNode;
  /** The new order (saving it is the caller's) */
  onReorder: (ids: string[]) => void;
  onDragChange?: (dragging: boolean) => void;
}) {
  const { colors } = useTheme();
  const [drag, setDrag] = useState<Drag | null>(null);
  const [dy] = useState(() => new Animated.Value(0));
  const heights = useRef(new Map<string, number>());
  const live = useRef({ ids, drag: null as Drag | null, onReorder, onDragChange });
  useLayoutEffect(() => {
    live.current.ids = ids;
    live.current.onReorder = onReorder;
    live.current.onDragChange = onDragChange;
  });

  /** The place a row dragged `d` points from `from` points to: it passes a neighbour once past its middle. */
  const targetFor = (from: number, d: number) => {
    const list = live.current.ids;
    const step = d > 0 ? 1 : -1;
    let to = from;
    let passed = 0;
    for (let i = from + step; i >= 0 && i < list.length; i += step) {
      const h = heights.current.get(list[i]!) ?? 0;
      if (Math.abs(d) > passed + h / 2) {
        to = i;
        passed += h;
      } else break;
    }
    return to;
  };

  const [control] = useState(() => ({
    begin(id: string) {
      const from = live.current.ids.indexOf(id);
      if (from < 0) return;
      const d = { id, from, to: from, height: heights.current.get(id) ?? 0 };
      live.current.drag = d;
      dy.setValue(0);
      setDrag(d);
      live.current.onDragChange?.(true);
    },
    move(gdy: number) {
      const d = live.current.drag;
      if (!d) return;
      dy.setValue(gdy);
      const to = targetFor(d.from, gdy);
      if (to !== d.to) {
        live.current.drag = { ...d, to };
        setDrag(live.current.drag);
      }
    },
    end() {
      const d = live.current.drag;
      live.current.drag = null;
      dy.setValue(0);
      setDrag(null);
      live.current.onDragChange?.(false);
      if (d && d.to !== d.from) live.current.onReorder(moveId(live.current.ids, d.id, d.to));
    },
    step(id: string, by: number) {
      const list = live.current.ids;
      const at = list.indexOf(id);
      const to = at + by;
      if (at < 0 || to < 0 || to >= list.length) return;
      live.current.onReorder(moveId(list, id, to));
    },
  }));

  /** How far a row that is not dragged moves aside to make room. */
  const shift = (i: number) => {
    if (!drag) return 0;
    const h = drag.height;
    if (drag.from < i && i <= drag.to) return -h;
    if (drag.to <= i && i < drag.from) return h;
    return 0;
  };

  return (
    <View>
      {ids.map((id, i) => {
        const dragging = drag?.id === id;
        return (
          <Animated.View
            key={id}
            onLayout={(e) => heights.current.set(id, e.nativeEvent.layout.height)}
            style={[
              i > 0 && { borderTopWidth: 1, borderTopColor: colors.line },
              { transform: [{ translateY: dragging ? dy : shift(i) }] },
              dragging && { zIndex: 10, elevation: 6, backgroundColor: colors.surface, borderRadius: 10, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
            ]}
          >
            {renderItem(id, <Grip id={id} label={label(id)} control={control} />)}
          </Animated.View>
        );
      })}
    </View>
  );
}

function Grip({ id, label, control }: { id: string; label: string; control: { begin: (id: string) => void; move: (dy: number) => void; end: () => void; step: (id: string, by: number) => void } }) {
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        // The list keeps the finger: the scroll view may not take it over mid-drag
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: () => control.begin(id),
        onPanResponderMove: (_, g) => control.move(g.dy),
        onPanResponderRelease: () => control.end(),
        onPanResponderTerminate: () => control.end(),
      }),
    [id, control],
  );
  return (
    <View
      {...responder.panHandlers}
      accessible
      accessibilityRole="button"
      accessibilityLabel={`Move ${label}`}
      accessibilityHint="Hold and drag up or down to change the order"
      accessibilityActions={[
        { name: 'moveUp', label: 'Move up' },
        { name: 'moveDown', label: 'Move down' },
      ]}
      onAccessibilityAction={(e) => control.step(id, e.nativeEvent.actionName === 'moveUp' ? -1 : 1)}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }}
      style={[{ paddingVertical: 12, paddingRight: 4, marginLeft: -4 }, webGrip]}
    >
      <Icon name="grip" size={18} color="inkMuted" />
    </View>
  );
}
