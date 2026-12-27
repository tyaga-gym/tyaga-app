import assert from "node:assert/strict";
import test from "node:test";
import { createParser } from "@openuidev/lang-core";
import { library, promptOptions } from "../src/features/ai-coach/openuiLibrary";
import { tyagaOpenUiDarkTheme, tyagaOpenUiLightTheme } from "../src/features/ai-coach/openuiTheme";

test("Tyaga OpenUI library parses bespoke strength components and actions with zero validation errors", () => {
  const parser = createParser(library.toJSONSchema(), library.root);
  const sample = [
    'root = Card([header, milestone, readiness, lift, blueprint, actions])',
    'header = CardHeader("Жим лёжа — анализ", "По последним записям")',
    'milestone = StrengthMilestoneCard("Жим штанги лёжа", "93 кг", "+2.5%", "100 кг", 78, "Формула Эпли")',
    'readiness = ReadinessGaugeGrid("Готовность мышц", "Оценка за 10 дн.", [{ muscle: "Грудь", pct: 92, status: "fresh", note: "48 ч" }, { muscle: "Спина", pct: 64, status: "recovering", note: "24 ч" }])',
    'lift = LiftPrescriptionCard("Жим штанги лёжа", "3 × 6–8", "72.5 кг", "RIR 2", "2.5 мин", "Лопатки сведены", "Грудь")',
    'blueprint = ProgramBlueprintCard("Верх / Низ", "Гипертрофия", "4 дня / нед.", "~50 мин", "Сбалансированный сплит", [{ name: "Верх A", dayLabel: "Пн", weekdays: [0], restSeconds: 120, exercises: [{ name: "Жим штанги лёжа", sets: 4, repMin: 6, repMax: 8, rir: "RIR 2" }] }])',
    'actions = Buttons([Button("Запустить тренировку", @StartSuggestedWorkout("Верх тела", ["Жим штанги лёжа"]), "primary"), Button("Открыть Силу", @OpenProgressSection("strength"), "secondary")])',
  ].join("\n");

  const parsed = parser.parse(sample);
  assert.ok(parsed.root, "root Card parsed");
  assert.deepEqual(parsed.meta.errors, []);
  assert.ok(promptOptions.preamble && promptOptions.preamble.includes("Тяга"));
  assert.ok(tyagaOpenUiLightTheme.interactiveAccentDefault);
  assert.ok(tyagaOpenUiDarkTheme.interactiveAccentDefault);
});
