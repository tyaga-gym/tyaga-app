import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { Camera, Check, Minus, Plus, RefreshCw, Sparkles, Trash2, X } from "lucide-react";
import type { MealSlot } from "@tyaga-app/core/domain/NutritionVerifier";
import type { ClarificationQuestion, PhotoDraftState } from "@tyaga-app/core/domain/PhotoAnalysisEngine";
import { compressFoodPhotoFile, NutritionApiV2 } from "../../services/NutritionApiV2";

interface PhotoAnalysisSheetProps {
  date: string;
  mealSlot: MealSlot;
  sourceSurface: "web_pwa" | "mini_app";
  bearerToken?: string;
  initialFile?: File | null;
  onClose: () => void;
  onCommitted: () => void;
}

/**
 * Interactive 3-stage photo analyzer sheet (Spec §4.3):
 *   - Stage 1 triage reshoot / front-of-pack prompt (with "Всё равно оценить")
 *   - Stage 2+3 ingredient breakdown (-25/+25g stepper + remove), 1-2 clarification chips,
 *     live accuracy shift (±145 -> ±68 ккал), always-present "Записать как есть",
 *     and 2nd angle / nutrition label multi-photo merge.
 */
export function PhotoAnalysisSheet({
  date,
  mealSlot,
  sourceSurface,
  bearerToken,
  initialFile,
  onClose,
  onCommitted,
}: PhotoAnalysisSheetProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const frame2Ref = useRef<HTMLInputElement | null>(null);
  const lastPhotoRef = useRef<{ base64: string; mimeType: string } | null>(null);
  const consumedInitialRef = useRef<File | null>(null);

  const [step, setStep] = useState<"idle" | "analyzing" | "reshoot" | "draft" | "error">(
    initialFile ? "analyzing" : "idle",
  );
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [reshootMsg, setReshootMsg] = useState("");
  const [allowForce, setAllowForce] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [draft, setDraft] = useState<PhotoDraftState | null>(null);
  const [questions, setQuestions] = useState<ClarificationQuestion[]>([]);

  const runAnalyze = useCallback(
    async (base64: string, mimeType: string, forceEstimate = false) => {
      setStep("analyzing");
      setErrorMsg("");
      try {
        const res = await NutritionApiV2.analyzePhoto(
          {
            imageBase64: base64,
            mimeType,
            date,
            mealSlot,
            sourceSurface,
            forceEstimate,
          },
          bearerToken,
        );
        if (res.status === "reject_reshoot" || res.status === "front_pack_prompt") {
          setReshootMsg(res.userMessageRu ?? "Попробуйте переснять кадр.");
          setAllowForce(Boolean(res.allowForcePhotoEstimate));
          setStep("reshoot");
          return;
        }
        if (res.status === "committed") {
          onCommitted();
          onClose();
          return;
        }
        if (res.status === "awaiting_clarification" && res.draft && res.sessionId) {
          setSessionId(res.sessionId);
          setDraft(res.draft);
          setQuestions(res.questions ?? []);
          setStep("draft");
          return;
        }
        setErrorMsg("Не удалось разобрать фото.");
        setStep("error");
      } catch (e) {
        setErrorMsg(e instanceof Error ? e.message : "Ошибка разбора фото");
        setStep("error");
      }
    },
    [bearerToken, date, mealSlot, onClose, onCommitted, sourceSurface],
  );

  const processSelectedFile = useCallback(
    async (file: File) => {
      setStep("analyzing");
      setErrorMsg("");
      try {
        const compressed = await compressFoodPhotoFile(file);
        lastPhotoRef.current = compressed;
        await runAnalyze(compressed.base64, compressed.mimeType, false);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Не удалось сжать фото");
        setStep("error");
      }
    },
    [runAnalyze],
  );

  useEffect(() => {
    if (initialFile && consumedInitialRef.current !== initialFile) {
      consumedInitialRef.current = initialFile;
      void processSelectedFile(initialFile);
    }
  }, [initialFile, processSelectedFile]);

  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await processSelectedFile(file);
  };

  const handleSecondFrame = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !sessionId) return;
    setBusy(true);
    try {
      const compressed = await compressFoodPhotoFile(file);
      const res = await NutritionApiV2.sendSecondFrame(sessionId, compressed.base64, compressed.mimeType, bearerToken);
      setDraft(res.draft);
      setQuestions(res.questions);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Не удалось обработать второй кадр");
    } finally {
      setBusy(false);
    }
  };

  const handleChip = async (questionId: string, optionId: string) => {
    if (!sessionId || busy) return;
    setBusy(true);
    try {
      const res = await NutritionApiV2.clarifyPhoto(sessionId, questionId, optionId, bearerToken);
      setDraft(res.draft);
      setQuestions(res.questions);
    } finally {
      setBusy(false);
    }
  };

  const handleIngredientEdit = async (index: number, patch: { grams?: number; remove?: boolean }) => {
    if (!sessionId || busy) return;
    setBusy(true);
    try {
      const res = await NutritionApiV2.editPhotoIngredient(sessionId, index, patch, bearerToken);
      setDraft(res.draft);
      setQuestions(res.questions);
    } finally {
      setBusy(false);
    }
  };

  const handleCommit = async () => {
    if (!sessionId || busy) return;
    setBusy(true);
    try {
      await NutritionApiV2.commitPhotoSession(sessionId, mealSlot, bearerToken);
      onCommitted();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Не удалось сохранить блюдо");
    } finally {
      setBusy(false);
    }
  };

  const sigmaNarrowed = draft && draft.initialSigmaKcal > draft.sigmaKcal + 5;

  return (
    <div className="nut-sheet-backdrop" role="dialog" aria-modal="true" aria-label="Разбор фото еды">
      <div className="nut-sheet">
        <div className="nut-sheet-head">
          <h3>Разбор фото еды</h3>
          <button type="button" className="nut-icon-btn" onClick={onClose} aria-label="Закрыть">
            <X size={18} />
          </button>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => void handleFile(e)}
        />
        <input
          ref={frame2Ref}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => void handleSecondFrame(e)}
        />

        {step === "idle" && (
          <div className="nut-photo-empty">
            <Camera size={28} aria-hidden="true" />
            <p>Снимите блюдо целиком с расстояния 30–40 см, таблицу БЖУ на этикетке или тарелку на весах.</p>
            <button type="button" className="nut-btn-primary" onClick={() => fileRef.current?.click()}>
              <Camera size={16} />
              Выбрать или снять фото
            </button>
          </div>
        )}

        {step === "analyzing" && (
          <div className="nut-photo-empty">
            <RefreshCw size={24} className="nut-spin" aria-hidden="true" />
            <p>Оцениваю качество кадра и разбираю ингредиенты…</p>
          </div>
        )}

        {step === "reshoot" && (
          <div className="nut-photo-empty">
            <p className="nut-photo-reshoot-msg">{reshootMsg}</p>
            <div className="nut-sheet-actions">
              <button type="button" className="nut-btn-primary" onClick={() => fileRef.current?.click()}>
                <Camera size={16} />
                Переснять
              </button>
              {allowForce && lastPhotoRef.current && (
                <button
                  type="button"
                  className="nut-btn-secondary"
                  onClick={() => void runAnalyze(lastPhotoRef.current!.base64, lastPhotoRef.current!.mimeType, true)}
                >
                  Всё равно оценить по фото
                </button>
              )}
            </div>
          </div>
        )}

        {step === "error" && (
          <div className="nut-photo-empty">
            <p className="nut-photo-reshoot-msg">{errorMsg}</p>
            <button type="button" className="nut-btn-primary" onClick={() => fileRef.current?.click()}>
              Попробовать другое фото
            </button>
          </div>
        )}

        {step === "draft" && draft && (
          <div className="nut-photo-draft">
            <div className="nut-photo-summary">
              <strong>{draft.dishSummary}</strong>
              <div className="nut-photo-kcal">
                <span>~{Math.round(draft.totalMacros.kcal)} ккал</span>
                <span className={`nut-photo-sigma${sigmaNarrowed ? " is-improved" : ""}`}>
                  {sigmaNarrowed
                    ? `±${Math.round(draft.initialSigmaKcal)} → ±${Math.round(draft.sigmaKcal)}`
                    : `±${Math.round(draft.sigmaKcal)}`}
                </span>
              </div>
              <div className="nut-photo-macro-tiles">
                <div className="nut-photo-mtile">
                  <span>Белки</span>
                  <b>{Math.round(draft.totalMacros.proteinG)} г</b>
                </div>
                <div className="nut-photo-mtile">
                  <span>Жиры</span>
                  <b>{Math.round(draft.totalMacros.fatG)} г</b>
                </div>
                <div className="nut-photo-mtile">
                  <span>Углеводы</span>
                  <b>{Math.round(draft.totalMacros.carbsG)} г</b>
                </div>
                <div className="nut-photo-mtile">
                  <span>Клетчатка</span>
                  <b>{Math.round(draft.totalMacros.fiberG)} г</b>
                </div>
              </div>
              {sigmaNarrowed && (
                <p className="nut-photo-improved-note">
                  <Sparkles size={13} aria-hidden="true" /> Точность улучшена — учтём в TDEE точнее.
                </p>
              )}
            </div>

            {questions.length > 0 && (
              <div className="nut-photo-questions">
                {questions.slice(0, 2).map((q) => (
                  <div key={q.id} className="nut-photo-qblock">
                    <p className="nut-photo-qtitle">{q.promptRu}</p>
                    <div className="nut-chip-row">
                      {q.options.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={busy}
                          className="nut-chip"
                          onClick={() => void handleChip(q.id, opt.id)}
                        >
                          {opt.labelRu}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="nut-photo-ings">
              {draft.ingredients.map((ing, idx) => (
                <div key={ing.id} className="nut-photo-ing-row">
                  <div className="nut-photo-ing-main">
                    <span className="nut-photo-ing-name">{ing.name}</span>
                    <span className="nut-photo-ing-kcal">
                      {Math.round((ing.per100g.kcal * ing.grams) / 100)} ккал
                    </span>
                  </div>
                  <div className="nut-photo-ing-controls">
                    <button
                      type="button"
                      disabled={busy}
                      className="nut-step-btn"
                      aria-label="Минус 25 г"
                      onClick={() => void handleIngredientEdit(idx, { grams: Math.max(5, ing.grams - 25) })}
                    >
                      <Minus size={13} />
                    </button>
                    <span className="nut-photo-ing-g">{Math.round(ing.grams)} г</span>
                    <button
                      type="button"
                      disabled={busy}
                      className="nut-step-btn"
                      aria-label="Плюс 25 г"
                      onClick={() => void handleIngredientEdit(idx, { grams: ing.grams + 25 })}
                    >
                      <Plus size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      className="nut-step-btn"
                      aria-label="Удалить ингредиент"
                      onClick={() => void handleIngredientEdit(idx, { remove: true })}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {errorMsg && <p className="nut-photo-reshoot-msg">{errorMsg}</p>}

            <div className="nut-sheet-actions">
              <button type="button" disabled={busy} className="nut-btn-primary" onClick={() => void handleCommit()}>
                <Check size={16} />
                {questions.length > 0 ? "Записать как есть" : "Записать"}
              </button>
              <button
                type="button"
                disabled={busy}
                className="nut-btn-secondary"
                onClick={() => frame2Ref.current?.click()}
              >
                <Camera size={15} />
                2-й ракурс / этикетка
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
