import { Pressable, Text, View } from 'react-native';

import { ChevronBack } from './icons';
import { nav } from './nav';

// Back button like Boss (chevron); swiping from the left edge does the same.
export function BackBar({ right }: { right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, minHeight: 44 }}>
      <Pressable onPress={nav.back} hitSlop={8} accessibilityRole="button" accessibilityLabel="Wstecz"
        style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
        <ChevronBack color="#fff" />
      </Pressable>
      {right ?? <Text> </Text>}
    </View>
  );
}
