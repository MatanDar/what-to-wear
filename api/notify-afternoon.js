import { handleSchedule } from "@vercel/schedules";
import { sendSlot } from "./_notify.js";

export const POST = handleSchedule(async () => {
  await sendSlot("afternoon");
});
