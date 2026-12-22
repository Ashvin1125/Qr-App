import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.tepexia.sheetflow',
  appName: 'Tepexia SheetFlow',
  webDir: 'dist/web',
  server: {
    androidScheme: 'https',
  },
  android: {
    // Allows optional LAN connection to a local HTTP /api/v1 server when desired
    allowMixedContent: true,
    backgroundColor: '#0b2c86',
  },
  plugins: {
    StatusBar: {
      backgroundColor: '#0b2c86',
      style: 'DARK',
      overlaysWebView: false,
    },
  },
};

export default config;
