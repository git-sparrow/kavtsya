import { normalizeMemberCode } from "@kavtsya/shared";
import { useForm } from "@/features/form/use-form";
import { codeError } from "@/features/form/rules";
import { formMessage } from "@/features/form/form-state";
import { memberCodeFailure } from "./scan-copy";
import { useRef, useState } from "react";

import type {
  PurchaseResult,
  RedemptionResult,
  ScanRejection,
} from "@kavtsya/shared";

import {
  confirmRedemption as confirmRedemptionRequest,
  issuePurchase,
  issuePurchaseByMemberCode,
  ScanRejectionError,
  RedemptionRejectionError,
} from "@/lib/api";

export type ScanState =
  | { phase: "scanning"; sendingCode?: boolean }
  | { phase: "sending" }
  | { phase: "issued"; result: PurchaseResult; confirming?: boolean }
  | {
      phase: "redeemed";
      result: PurchaseResult;
      redemption: RedemptionResult;
      confirming?: boolean;
    }
  // `code` is the #50 taxonomy reason when the API named one (keys the two-line
  // recovery copy, 2f); null for a transport failure the barista can only retry.
  | { phase: "rejected"; code: ScanRejection | null; message: string };

/**
 * The scan screen's state machine (#20, #22): one recognised QR fires one
 * `POST /api/purchases`, then the screen holds the outcome until the CafeOwner
 * taps "scan next". The camera keeps emitting the same barcode many times a
 * second, so an in-flight ref (not just state, which updates async) gates the
 * request — the server's single-use `jti` is the real guarantee; this just
 * avoids pointless duplicate calls.
 *
 * Off the held outcome the CafeOwner can also confirm a Redemption (#22) — a
 * distinct action, no second scan. Banking works by confirming again while the
 * balance still covers the threshold.
 *
 * The typed member code (#21) enters the same machine through the same gate:
 * a refusal releases the gate for another attempt without dropping the camera.
 */
export function useScanPurchase(cafeId: string) {
  const [state, setState] = useState<ScanState>({ phase: "scanning" });
  const inFlight = useRef(false);
  // The current confirm attempt's idempotency key: kept across a failed tap so
  // the retry replays server-side instead of spending twice, cleared on
  // success or a key collision; transport failures keep it for safe replay.
  const confirmKey = useRef<string | null>(null);

  const [typedCode, setTypedCode] = useState("");
  const form = useForm({
    values: { code: typedCode },
    labels: { code: "Код гостя" },
    rules: { code: (value) => codeError(value, "member") },
  });
  async function onScanned(qrToken: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setState({ phase: "sending" });
    form.apply({ ok: true });
    try {
      const result = await issuePurchase(cafeId, qrToken);
      setState({ phase: "issued", result });
    } catch (e) {
      setState({
        phase: "rejected",
        code: e instanceof ScanRejectionError ? e.code : null,
        message:
          e instanceof Error ? e.message : "Не вдалося нарахувати зернятко",
      });
    }
  }

  function submitTypedCode() {
    if (inFlight.current) return;
    return form.submit(async () => {
      inFlight.current = true;
      setState({ phase: "scanning", sendingCode: true });
      try {
        const result = await issuePurchaseByMemberCode(
          cafeId,
          normalizeMemberCode(typedCode),
        );
        setState({ phase: "issued", result });
        return { ok: true };
      } catch (e) {
        inFlight.current = false;
        setState({ phase: "scanning" });
        return memberCodeFailure(
          e instanceof ScanRejectionError ? e.code : null,
          e instanceof Error ? e.message : "Не вдалося нарахувати зернятко",
        );
      }
    });
  }

  async function confirmRedemption() {
    if (
      (state.phase !== "issued" && state.phase !== "redeemed") ||
      state.confirming
    )
      return;
    const before = state;
    form.start();
    // Uniqueness is all the key needs (it guards a retry, not a secret), so
    // no crypto dependency: the clock plus two random suffixes.
    confirmKey.current ??= `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
    setState({ ...before, confirming: true });
    try {
      const redemption = await confirmRedemptionRequest(
        cafeId,
        before.result.customerId,
        confirmKey.current,
      );
      confirmKey.current = null;
      setState({
        phase: "redeemed",
        result: { ...before.result, balance: redemption.balance },
        redemption,
      });
    } catch (e) {
      if (
        e instanceof RedemptionRejectionError &&
        e.code === "idempotency_conflict"
      ) {
        confirmKey.current = null;
      }
      setState(before);
      form.apply({
        form: formMessage(
          e instanceof Error ? e.message : "Не вдалося видати винагороду",
        ),
      });
    }
  }

  function scanNext() {
    setTypedCode("");
    form.apply({ ok: true });
    inFlight.current = false;
    confirmKey.current = null;
    setState({ phase: "scanning" });
  }

  return {
    state,
    onScanned,
    code: form.field("code", setTypedCode),
    formError: form.formError,
    submitTypedCode,
    confirmRedemption,
    scanNext,
  };
}
