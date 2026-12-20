import type {
  LoyaltyProgram,
  RewardDefaults,
  RewardType,
} from "@kavtsya/shared";
import { useCallback, useState } from "react";

import {
  InvalidRequestError,
  fetchProgram,
  fetchRewardDefaults,
  updateProgram,
} from "@/lib/api";
import { useApiResource } from "@/lib/use-api-resource";
import { useForm } from "@/features/form/use-form";
import { formMessage } from "@/features/form/form-state";
import { useAnnounce } from "@/lib/announce";

import { clampThreshold } from "./program";
import {
  buildReward,
  rewardParamError,
  rewardRefusal,
  REWARD_PARAM,
  rewardParamValue,
} from "./reward";

/** Everything the editor needs before it can render a form: read as one resource. */
type ProgramSetup = LoyaltyProgram & { defaults: RewardDefaults };

/** The editable form, seeded from the server and owned by the CafeOwner after that. */
type Form = {
  threshold: string;
  rewardType: RewardType | null;
  param: string;
};

const EMPTY_FORM: Form = { threshold: "10", rewardType: null, param: "" };

function formFor({ threshold, reward }: LoyaltyProgram): Form {
  return {
    threshold: String(threshold),
    rewardType: reward?.type ?? null,
    param: rewardParamValue(reward),
  };
}

/**
 * Drives the loyalty-program editor for one Café (#18): loads the current
 * threshold + Reward and the platform-default Reward set on mount, holds the
 * form state, validates, and writes back. The server stays the authority on
 * valid Rewards — this only mirrors what it returns. Editing anything clears
 * the "saved" flag so the confirmation never lingers over stale input.
 */
export function useProgramEditor(cafeId: string) {
  const setup = useApiResource(
    useCallback(async (): Promise<ProgramSetup> => {
      const [program, defaults] = await Promise.all([
        fetchProgram(cafeId),
        fetchRewardDefaults(),
      ]);
      return { ...program, defaults };
    }, [cafeId]),
    "Не вдалося завантажити програму",
  );

  const [form, setForm] = useState<Form>(EMPTY_FORM);
  // The form is seeded from the server exactly once per read, then belongs to
  // the CafeOwner — so this remembers WHICH read seeded it rather than a
  // boolean, applied during that very render (the sanctioned
  // adjust-state-on-render pattern, as in `useMemberCode`). Their edits are
  // never overwritten by a read they have already seen.
  const [seededFrom, setSeededFrom] = useState<ProgramSetup | null>(null);
  if (setup.data && setup.data !== seededFrom) {
    setSeededFrom(setup.data);
    setForm(formFor(setup.data));
  }

  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [edited, setEdited] = useState(false);
  const readError = edited ? null : setup.error;
  useAnnounce(readError ?? undefined);
  const paramSpec = form.rewardType ? REWARD_PARAM[form.rewardType] : undefined;
  const validation = useForm({
    labels: { param: paramSpec?.label ?? "" },
    values: { param: form.param },
    rules: { param: (value) => rewardParamError(form.rewardType, value) },
  });

  function edit(change: Partial<Form>) {
    if (saving) return;
    setForm((current) => ({ ...current, ...change }));
    setSaved(false);
    setEdited(true);
  }
  function stepThreshold(delta: number) {
    edit({ threshold: String(clampThreshold(Number(form.threshold), delta)) });
  }
  function selectReward(type: RewardType | null) {
    if (saving || type === form.rewardType) return;
    validation.resetField("param");
    edit({ rewardType: type, param: "" });
  }
  async function save() {
    if (saving) return;
    setSaved(false);
    setEdited(true);
    await validation.submit(async () => {
      setSaving(true);
      try {
        const written = await updateProgram(cafeId, {
          threshold: Number(form.threshold),
          reward: buildReward(form.rewardType, form.param),
        });
        setForm(formFor(written));
        setSaved(true);
        return { ok: true };
      } catch (error) {
        if (error instanceof InvalidRequestError && form.rewardType) {
          const reason = rewardRefusal(form.rewardType);
          if (reason) return { field: "param", error: reason };
        }
        return {
          form: formMessage(
            error instanceof Error
              ? error.message
              : "Не вдалося зберегти програму",
          ),
        };
      } finally {
        setSaving(false);
      }
    });
  }
  return {
    loading: setup.loading,
    formError:
      validation.formError ?? (readError ? formMessage(readError) : undefined),
    saving,
    saved,
    defaults: setup.data?.defaults ?? [],
    threshold: form.threshold,
    stepThreshold,
    rewardType: form.rewardType,
    selectReward,
    param: form.param,
    paramField: paramSpec
      ? {
          ...validation.field("param", (param) => edit({ param })),
          hint: paramSpec.hint,
          keyboardType: paramSpec.numeric
            ? ("number-pad" as const)
            : ("default" as const),
        }
      : undefined,
    save,
  };
}
