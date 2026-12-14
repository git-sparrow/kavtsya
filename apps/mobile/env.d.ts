// Metro inlines EXPO_PUBLIC_* variables at build time. Declare just what we
// read, instead of pulling in @types/node (the wrong environment for RN).
declare const process: {
  env: {
    EXPO_PUBLIC_API_URL?: string;
    EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?: string;
    EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?: string;
    EXPO_PUBLIC_SENTRY_DSN?: string;
  };
};
