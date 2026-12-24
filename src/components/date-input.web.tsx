import { useState } from 'react';

import type { DateInputProps } from '@/components/date-input';
import { FieldBox } from '@/components/ui';
import { look } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

/** The browser's own calendar, which can also be typed into. */
export function DateInput({ label, value, onChange, from }: DateInputProps) {
  const theme = useTheme();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const [focused, setFocused] = useState(false);
  return (
    <FieldBox label={label} focused={focused}>
      <input
        type="date"
        aria-label={label}
        value={value}
        min={from}
        max="9999-12-31"
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={{
          fontFamily: 'system-ui, sans-serif',
          fontSize: look === 'android' ? 16 : 17,
          width: '100%',
          boxSizing: 'border-box',
          color: theme.text,
          colorScheme: scheme,
          background: 'transparent',
          border: 'none',
          outline: 'none',
          minHeight: look === 'android' ? 56 : 46,
          padding: look === 'android' ? '24px 16px 8px' : '0 14px',
        }}
      />
    </FieldBox>
  );
}
