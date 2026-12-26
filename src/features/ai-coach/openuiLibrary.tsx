import { defineAction, defineComponent } from "@openuidev/react-lang";
import { openuiChatLibrary } from "@openuidev/react-ui";
import { z } from "zod/v4";
import {
  LiftPrescriptionCardView,
  ProgramBlueprintCardView,
  ReadinessGaugeGridView,
  StrengthMilestoneCardView,
} from "./openuiComponents";
import { promptOptions } from "./openuiPromptOptions";

export const StartSuggestedWorkout = defineAction({
  name: "StartSuggestedWorkout",
  description:
    "Launch a new active workout draft in Tyaga pre-populated with the suggested title and exercise names.",
  params: z.object({
    title: z.string().describe("Short Russian workout title, e.g. 'Верх тела · от ИИ-коуча'"),
    exerciseNames: z
      .array(z.string())
      .describe("Ordered list of 1-8 exercise names in Russian or English"),
  }),
});

export const OpenProgressSection = defineAction({
  name: "OpenProgressSection",
  description: "Navigate the user directly to a specific analytics tab in Tyaga's Progress screen.",
  params: z.object({
    tab: z.enum(["analytics", "strength", "records", "balance", "anatomy", "bodyweight"]),
  }),
});

export const SaveRoutineProgram = defineAction({
  name: "SaveRoutineProgram",
  description:
    "Save a generated single-day or multi-day training program directly into the user's Tyaga Programs library.",
  params: z.object({
    programTitle: z.string().describe("Short Russian program name, e.g. 'Верх / Низ · 4 дня'"),
    days: z.array(
      z.object({
        name: z.string().describe("Routine day title, e.g. 'Верх A · Жим и спина'"),
        weekdays: z
          .array(z.number().int().min(0).max(6))
          .optional()
          .describe("Weekday numbers 0=Mon..6=Sun"),
        restSeconds: z.number().optional().describe("Default rest interval in seconds, e.g. 120"),
        exercises: z.array(
          z.object({
            name: z.string().describe("Exercise name in Russian"),
            sets: z.number().optional().describe("Working sets count (1..8)"),
            repMin: z.number().optional().describe("Minimum reps, e.g. 6"),
            repMax: z.number().optional().describe("Maximum reps, e.g. 8"),
          }),
        ),
      }),
    ),
  }),
});

const LiftPrescriptionCard = defineComponent({
  name: "LiftPrescriptionCard",
  description:
    "Editorial strength exercise prescription tile showing exercise name, sets x reps, target weight, RIR, rest interval, technique cue, and optional muscle tag.",
  props: z.object({
    exercise: z.string().describe("Exercise name in Russian"),
    setsReps: z.string().describe("Sets and reps scheme, e.g. '3 × 6–8'"),
    targetWeight: z.string().describe("Target load, e.g. '75 кг' or 'Свой вес'"),
    rir: z.string().describe("Target effort, e.g. 'RIR 2' or 'RPE 8'"),
    rest: z.string().describe("Rest interval, e.g. '2–3 мин'"),
    cue: z.string().optional().describe("Concise biomechanics or tempo coaching cue"),
    muscle: z.string().optional().describe("Primary muscle group label, e.g. 'Грудь', 'Спина'"),
  }),
  component: LiftPrescriptionCardView,
});

const ReadinessItemSchema = z.object({
  muscle: z.string().describe("Muscle group label in Russian"),
  pct: z.number().describe("Readiness percentage 0..100"),
  status: z.enum(["fresh", "usable", "recovering", "fatigued"]),
  note: z.string().optional().describe("Short timing note, e.g. '48 ч назад'"),
});

const ReadinessGaugeGrid = defineComponent({
  name: "ReadinessGaugeGrid",
  description:
    "WHOOP/Oura-style biometric readiness grid showing 2-12 muscle groups with percentage bars and recovery status.",
  props: z.object({
    title: z.string().describe("Short section title, e.g. 'Готовность по записям'"),
    subtitle: z.string().optional().describe("Optional caveat or period label"),
    items: z.array(ReadinessItemSchema).describe("List of muscle readiness entries"),
  }),
  component: ReadinessGaugeGridView,
});

const StrengthMilestoneCard = defineComponent({
  name: "StrengthMilestoneCard",
  description:
    "Editorial strength KPI showcase with estimated 1RM, delta badge, target milestone, and progress bar (progressPct 0..100).",
  props: z.object({
    lift: z.string().describe("Exercise or total name, e.g. 'Жим штанги лёжа'"),
    e1rm: z.string().describe("Current estimated 1RM string, e.g. '102.5 кг'"),
    delta: z.string().describe("Change badge, e.g. '+4.2% за 4 нед.'"),
    nextTarget: z.string().describe("Next milestone, e.g. '110 кг'"),
    progressPct: z.number().describe("Milestone completion percentage 0..100"),
    note: z.string().optional().describe("Method or confidence subtitle"),
  }),
  component: StrengthMilestoneCardView,
});

const ProgramBlueprintExerciseSchema = z.object({
  name: z.string().describe("Exercise name in Russian"),
  sets: z.number().describe("Working sets count, e.g. 3 or 4"),
  repMin: z.number().describe("Minimum target reps, e.g. 6"),
  repMax: z.number().describe("Maximum target reps, e.g. 8"),
  rir: z.string().optional().describe("Optional effort target, e.g. 'RIR 2'"),
});

const ProgramBlueprintDaySchema = z.object({
  name: z.string().describe("Day title, e.g. 'Верх A · Жим и спина'"),
  dayLabel: z.string().describe("Weekday badge, e.g. 'Пн' or 'Пн, Чт'"),
  weekdays: z.array(z.number()).optional().describe("Optional weekday indices 0=Mon..6=Sun"),
  restSeconds: z.number().optional().describe("Default rest seconds, e.g. 120"),
  exercises: z.array(ProgramBlueprintExerciseSchema).describe("Ordered exercises for this day"),
});

const ProgramBlueprintCard = defineComponent({
  name: "ProgramBlueprintCard",
  description:
    "Interactive multi-day training program blueprint card with built-in one-click Save to Tyaga Programs button.",
  props: z.object({
    title: z.string().describe("Program name, e.g. 'Верх / Низ · Гипертрофия'"),
    goal: z.string().describe("Goal badge, e.g. 'Гипертрофия', 'Сила'"),
    frequency: z.string().describe("Frequency string, e.g. '4 дня / нед.'"),
    sessionMinutes: z.string().describe("Estimated session length, e.g. '~50 мин'"),
    summary: z.string().optional().describe("Short rationale or progression tip"),
    days: z.array(ProgramBlueprintDaySchema).describe("Ordered training days"),
  }),
  component: ProgramBlueprintCardView,
});

export const library = openuiChatLibrary.extend({
  components: {
    add: [
      { component: LiftPrescriptionCard, slots: ["Card"] },
      { component: ReadinessGaugeGrid, slots: ["Card"] },
      { component: StrengthMilestoneCard, slots: ["Card"] },
      { component: ProgramBlueprintCard, slots: ["Card"] },
    ],
  },
  actions: {
    add: [StartSuggestedWorkout, OpenProgressSection, SaveRoutineProgram],
  },
});

export { promptOptions };
export default library;
