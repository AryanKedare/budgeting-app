/** Always light, also when the device is set to dark. Phones get the same from userInterfaceStyle in app.json. */
export function useColorScheme(): 'light' | 'dark' {
  return 'light';
}
