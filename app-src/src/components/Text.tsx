// Drop-in replacements for React Native's <Text> and <TextInput> that apply the Ebenoba fonts:
//   Poppins (rounded, friendly) for anything bold  ->  headings, prices, buttons
//   Inter   (clean, easy to read) for everything else
// Screens keep writing fontWeight: '700' like before; the weight picks the right font file here, because
// phones cannot make a custom font bold by themselves.
// If a screen sets its own fontFamily, that choice wins.
import React from 'react';
import { StyleSheet, Text as RNText, TextInput as RNTextInput, TextInputProps, TextProps } from 'react-native';

export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  heading: 'Poppins_600SemiBold',
  headingBold: 'Poppins_700Bold',
};

function familyFor(weight: unknown): string {
  const w = weight === 'bold' ? 700 : weight === 'normal' || weight == null ? 400 : Number(weight) || 400;
  if (w >= 800) return fonts.headingBold;
  if (w >= 700) return fonts.heading;
  if (w >= 600) return fonts.semibold;
  if (w >= 500) return fonts.medium;
  return fonts.regular;
}

// Adds the font to a style without disturbing anything else in it.
export function withFont(style: any) {
  const flat: any = StyleSheet.flatten(style) ?? {};
  if (flat.fontFamily) return style;
  return [style, { fontFamily: familyFor(flat.fontWeight), fontWeight: 'normal' as const }];
}

export const Text = React.forwardRef<RNText, TextProps>(function Text(props, ref) {
  return <RNText ref={ref} maxFontSizeMultiplier={1.2} {...props} style={withFont(props.style)} />;
});

export const TextInput = React.forwardRef<RNTextInput, TextInputProps>(function TextInput(props, ref) {
  return <RNTextInput ref={ref} maxFontSizeMultiplier={1.2} {...props} style={withFont(props.style)} />;
});
