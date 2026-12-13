// Keeps every screen clear of the phone's on-screen keys and keyboard.
//  - The system navigation bar (3 buttons or the gesture line) is measured live. It can appear and disappear (some phones hide it),
//    and the space under the screen follows it: content sits on the bar when it is there and at the bottom edge when it is not.
//  - When the keyboard opens, the whole screen (including a chat's message bar) is lifted to sit just above it.
import React, { createContext, useContext, useEffect, useState } from 'react';
import { Dimensions, Keyboard, KeyboardEvent, Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const Ctx = createContext({ bottom: 0, keyboard: 0 });
/** bottom: space to keep free under content right now (0 while the keyboard is open); keyboard: keyboard height. */
export const useBottomSpace = () => useContext(Ctx);

export function KeyboardInsetProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const [kb, setKb] = useState(0);
  useEffect(() => {
    const show = (e: KeyboardEvent) => setKb(Math.max(0, Math.round(e.endCoordinates?.height ?? 0)));
    const hide = () => setKb(0);
    const subs = Platform.OS === 'ios'
      ? [Keyboard.addListener('keyboardWillChangeFrame', (e) => (e.endCoordinates.screenY >= Dimensions.get('window').height - 1 ? hide() : show(e))), Keyboard.addListener('keyboardWillHide', hide)]
      : [Keyboard.addListener('keyboardDidShow', show), Keyboard.addListener('keyboardDidHide', hide)];
    return () => subs.forEach((s) => s.remove());
  }, []);
  const value = { bottom: kb > 0 ? 0 : insets.bottom, keyboard: kb };
  return (
    <Ctx.Provider value={value}>
      {/* the keyboard covers the navigation bar, so while it is open its full height is reserved here */}
      <View style={{ flex: 1, paddingBottom: kb }}>{children}</View>
    </Ctx.Provider>
  );
}
