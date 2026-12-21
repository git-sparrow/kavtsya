import { signInProvidersSchema, type SignInProviders } from "@kavtsya/shared";
import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
import { Platform, TurboModuleRegistry } from "react-native";

import { apiFetch } from "@/lib/auth-client";
import { useApiResource } from "@/lib/use-api-resource";

export type Provider = keyof SignInProviders;

export type AppleCredential = {
  provider: "apple";
  user: string;
  authorizationCode: string;
  idToken: {
    token: string;
    nonce: string;
    user?: { name: { firstName?: string; lastName?: string } };
  };
};

export type SocialCredential =
  AppleCredential | { provider: "google"; idToken: { token: string } };

type GoogleSignin =
  typeof import("@react-native-google-signin/google-signin").GoogleSignin;

const googleWebClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
const googleIosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

let googleSignIn: GoogleSignin | undefined;

async function loadProviders() {
  const { data, error } = await apiFetch("/api/sign-in/providers");
  const providers = error ? null : signInProvidersSchema.safeParse(data);
  if (!providers?.success) return null;

  return {
    apple:
      providers.data.apple &&
      Platform.OS === "ios" &&
      (await AppleAuthentication.isAvailableAsync().catch(() => false)),
    google:
      providers.data.google &&
      !!googleWebClientId &&
      (Platform.OS === "android" ||
        (Platform.OS === "ios" && !!googleIosClientId)) &&
      !!TurboModuleRegistry.get("RNGoogleSignin"),
  };
}

export function useSignInProviders() {
  return useApiResource(loadProviders, "").data;
}

async function authorizeApple(): Promise<AppleCredential | null> {
  const bytes = await Crypto.getRandomBytesAsync(32);
  const rawNonce = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  const nonce = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    rawNonce,
    { encoding: Crypto.CryptoEncoding.HEX },
  );

  try {
    const { identityToken, authorizationCode, fullName, user } =
      await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
        nonce,
      });

    if (!identityToken || !authorizationCode)
      throw new Error("Missing Apple sign-in credential");

    const firstName = fullName?.givenName || undefined;
    const lastName = fullName?.familyName || undefined;
    return {
      provider: "apple",
      user,
      authorizationCode,
      idToken: {
        token: identityToken,
        nonce: rawNonce,
        ...(firstName || lastName
          ? { user: { name: { firstName, lastName } } }
          : {}),
      },
    };
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      error.code === "ERR_REQUEST_CANCELED"
    )
      return null;
    throw error;
  }
}

async function authorizeGoogle(): Promise<SocialCredential | null> {
  if (!googleSignIn) {
    // The package's entry point requires its native module, which Expo Go lacks.
    const { GoogleSignin } =
      await import("@react-native-google-signin/google-signin");
    GoogleSignin.configure({
      webClientId: googleWebClientId,
      iosClientId: googleIosClientId,
    });
    googleSignIn = GoogleSignin;
  }

  // Missing or outdated services reject with this code; the boolean form of
  // the check gets the same code so both read as one failure (spec §5).
  if (Platform.OS === "android" && !(await googleSignIn.hasPlayServices()))
    throw Object.assign(new Error("Google Play Services unavailable"), {
      code: "PLAY_SERVICES_NOT_AVAILABLE",
    });

  const response = await googleSignIn.signIn();
  if (response.type === "cancelled") return null;

  const { idToken } = response.data;
  if (!idToken) throw new Error("Missing Google ID token");
  return { provider: "google", idToken: { token: idToken } };
}

export function authorizeSocialSignIn(provider: Provider) {
  return provider === "apple" ? authorizeApple() : authorizeGoogle();
}
