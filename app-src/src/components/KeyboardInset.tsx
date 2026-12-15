// Keeps every screen clear of the phone's on-screen keys and keyboard.
//  - The system navigation bar (3 buttons or the gesture line) is measured live. It can appear and disappear (some phones hide it),
//    and the space under the screen follows it: content sits on the bar when it is there and at the bottom edge when it is not.
//  - When the keyboard opens, the whole screen (including a chat's message bar) is lifted to sit just above it.
import React, { createContext, useContext, useEffect, useState } from 'react';
import { Dimensions, Keyboard, KeyboardEvent, Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const Ctx = createContext({ bottom: 0, keyboard: 0 });
/** bottom: space kept free under content (the navigation bar); keyboard: extra height the keyboard covers right now. */
export const useBottomSpace = () => useContext(Ctx);

export function KeyboardInsetProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const [kb, setKb] = useState(0);
  useEffect(() => {
    const show = (e: KeyboardEvent) => {
      const h = Math.max(0, Math.round(e.endCoordinates?.height ?? 0));
      // How much of the screen the keyboard really covers, measured from where its top edge is. On Android the height reported
      // by the phone leaves out the navigation bar, which the keyboard sits above, so that bar is added below (see `value`).
      const fromTop = Math.max(0, Math.round(Dimensions.get('screen').height - (e.endCoordinates?.screenY ?? Dimensions.get('screen').height)));
      setKb(Platform.OS === 'android' ? Math.max(h, fromTop - insets.bottom) : Math.max(h, fromTop));
    };
    const hide = () => setKb(0);
    const subs = Platform.OS === 'ios'
      ? [Keyboard.addListener('keyboardWillChangeFrame', (e) => (e.endCoordinates.screenY >= Dimensions.get('window').height - 1 ? hide() : show(e))), Keyboard.addListener('keyboardWillHide', hide)]
      : [Keyboard.addListener('keyboardDidShow', show), Keyboard.addListener('keyboardDidHide', hide)];
    return () => subs.forEach((s) => s.remove());
  }, [insets.bottom]);
  // Android keeps the navigation-bar space under the content even while typing (the keyboard sits above that bar);
  // iOS keyboards already cover the home-indicator area, so no extra space there.
  const value = { bottom: Platform.OS === 'android' || kb === 0 ? insets.bottom : 0, keyboard: kb };
  return (
    <Ctx.Provider value={value}>
      <View style={{ flex: 1, paddingBottom: kb }}>{children}</View>
    </Ctx.Provider>
  );
}
