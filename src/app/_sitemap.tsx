import { Redirect } from 'expo-router';

/**
 * Expo Router adds a public page here that lists every screen. `sitemap: false` in app.json only
 * removes it on phones: the web build never sees that setting. This takes its place.
 */
export default function NoSitemap() {
  return <Redirect href="/" />;
}
