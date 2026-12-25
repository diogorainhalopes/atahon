import { StyleSheet, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { MagnifyingGlass, X } from 'phosphor-react-native';
import { color, radius, size, space, type } from '@theme';
import { IconButton } from './IconButton';
import { Text } from './Text';

const input = {
  placeholderTextColor: color.faint,
  selectionColor: color.accent,
  cursorColor: color.accent,
  autoCapitalize: 'none',
  autoCorrect: false,
} as const satisfies TextInputProps;

export interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  error?: string | null;
  trailing?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function TextField({ label, error, trailing, style, ...rest }: TextFieldProps) {
  return (
    <View style={[styles.field, style]}>
      <View style={[styles.box, !!error && styles.boxError]}>
        <TextInput {...input} placeholder={label} accessibilityLabel={label} {...rest} style={styles.input} />
        {trailing}
      </View>
      {!!error && (
        <Text variant="caption" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      )}
    </View>
  );
}

export interface SearchFieldProps extends Omit<TextInputProps, 'style' | 'onChange'> {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  style?: StyleProp<ViewStyle>;
}

export function SearchField({ label, value, onChangeText, style, ...rest }: SearchFieldProps) {
  return (
    <View style={[styles.box, styles.search, style]}>
      <MagnifyingGlass size={size.iconSmall} color={color.muted} />
      <TextInput
        {...input}
        returnKeyType="search"
        placeholder={label}
        accessibilityLabel={label}
        {...rest}
        value={value}
        onChangeText={onChangeText}
        style={styles.input}
      />
      {value.length > 0 && <IconButton icon={X} label="Clear search" onPress={() => onChangeText('')} />}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.sm },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: size.touch,
    paddingLeft: space.lg,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: color.clear,
    backgroundColor: color.raised,
  },
  boxError: { borderColor: color.danger },
  search: { gap: 10 },
  input: { flex: 1, minHeight: size.touch, paddingVertical: 0, paddingRight: space.lg, color: color.paper, ...type.body, lineHeight: undefined },
});
