import { sleepHoursBetween } from "@/domain/evidence/methods";

export const markerOptions = [
  ["vo2_max", "VO₂ max"],
  ["waist_circumference", "Waist"],
  ["hba1c", "HbA1c"],
  ["resting_heart_rate", "Resting heart rate"],
  ["body_fat", "Body fat"],
  ["sleep", "Sleep"],
  ["body_weight", "Body weight (not scored)"],
] as const;

export type Marker = (typeof markerOptions)[number][0];
export type Submission = { measurement: Record<string, unknown>; capturedAt: string; method: string; deviceModel?: string };

export const guidance: Record<Marker, string> = {
  vo2_max: "One lab or treadmill test is enough. Wearable estimates need 3 readings within 14 days, from the same device.",
  waist_circumference: "Take two readings, one straight after the other. They should be within 1 cm of each other.",
  hba1c: "Enter the result from your lab report, dated on the day the blood was taken.",
  resting_heart_rate: "Easiest: enter the 30-day average resting heart rate from your watch or ring app. No wearable? Count your pulse for a full minute when you wake, before getting up, on 3 different mornings.",
  body_fat: "Use the same method, device and time of day every time. At least 3 readings in each window.",
  sleep: "Log at least 10 nights within 2 weeks. Use the times your wearable shows, or your best estimate.",
  body_weight: "Shown on your profile to track trends. It doesn't affect your score.",
};

export const nowLocal = () => { const now = new Date(); now.setMinutes(now.getMinutes() - now.getTimezoneOffset()); return now.toISOString().slice(0, 16); };
const minuteOfDay = (time: string) => { const [hours, minutes] = time.split(":").map(Number); return hours! * 60 + minutes!; };
const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

export function submissions(form: FormData, marker: Marker): Submission[] {
  const method = text(form, "method");
  const deviceModel = text(form, "deviceModel") || undefined;
  if (marker === "sleep") {
    const wakeDate = text(form, "wakeDate");
    const onsetMinute = minuteOfDay(text(form, "asleepAt"));
    const wakeMinute = minuteOfDay(text(form, "wokeAt"));
    const captured = new Date(`${wakeDate}T${text(form, "wokeAt")}`);
    const duration = text(form, "totalSleep") || sleepHoursBetween(onsetMinute, wakeMinute);
    return [{ measurement: { marker, duration, unit: "hours", sleepDate: wakeDate, onsetMinute, wakeMinute, timezoneOffsetMinutes: -captured.getTimezoneOffset() }, capturedAt: captured.toISOString(), method, deviceModel }];
  }
  const capturedAt = new Date(text(form, "capturedAt")).toISOString();
  if (marker === "vo2_max") {
    const measurement = method === "Treadmill test (FRIEND)"
      ? { marker, unit: "ml/kg/min", treadmill: { speed: text(form, "speed"), speedUnit: text(form, "speedUnit"), gradePercent: text(form, "grade") || "0" } }
      : { marker, unit: "ml/kg/min", value: text(form, "value") };
    return [{ measurement, capturedAt, method, deviceModel }];
  }
  if (marker === "waist_circumference") {
    const unit = text(form, "unit");
    return ["value", "value2"].map((key) => ({ measurement: { marker, value: text(form, key), unit }, capturedAt, method, deviceModel }));
  }
  if (marker === "hba1c") return [{ measurement: { marker, value: text(form, "value"), unit: text(form, "unit"), labContext: {
    withinLabRange: form.get("flaggedLow") !== "yes", reliable: form.get("reliabilityConcern") !== "on", knownDiabetes: form.get("knownDiabetes") === "on", pregnant: form.get("pregnant") === "on",
  } }, capturedAt, method, deviceModel }];
  if (marker === "resting_heart_rate") return [{ measurement: { marker, value: text(form, "value"), unit: "bpm" }, capturedAt, method, deviceModel }];
  if (marker === "body_weight") return [{ measurement: { marker, value: text(form, "value"), unit: text(form, "unit") }, capturedAt, method, deviceModel }];
  return [{ measurement: { marker, value: text(form, "value"), unit: "%", conditionKey: text(form, "conditionKey") }, capturedAt, method, deviceModel }];
}

