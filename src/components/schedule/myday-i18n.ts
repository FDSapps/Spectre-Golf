// "My jobs" screen copy in each person's preferred language. Job names and
// notes are written by the superintendent and shown as written.
const en = {
  title: "My jobs",
  today: "Today",
  notOut:
    "Today's run sheet isn't out yet. You'll get a message in Crew Chat when it is.",
  none: "You have no jobs on today's run sheet.",
  morning: "Morning",
  afternoon: "Afternoon",
  machine: "Machine",
  done: "Done",
  notDone: "Not done",
  why: "Why wasn't it done?",
  whyHint: "e.g. Rain, machine broke, ran out of time",
  hours: "Hours spent",
  save: "Save",
  saved: "Saved",
  undo: "Change",
  hoursTotal: "Hours logged today",
};
export type MyDayCopy = typeof en;
const es: MyDayCopy = {
  title: "Mis trabajos",
  today: "Hoy",
  notOut:
    "La hoja de trabajo de hoy aún no está lista. Recibirás un mensaje en Crew Chat cuando lo esté.",
  none: "No tienes trabajos en la hoja de hoy.",
  morning: "Por la mañana",
  afternoon: "Por la tarde",
  machine: "Máquina",
  done: "Hecho",
  notDone: "No hecho",
  why: "¿Por qué no se hizo?",
  whyHint: "p. ej. Lluvia, máquina averiada, faltó tiempo",
  hours: "Horas dedicadas",
  save: "Guardar",
  saved: "Guardado",
  undo: "Cambiar",
  hoursTotal: "Horas registradas hoy",
};
const th: MyDayCopy = {
  title: "งานของฉัน",
  today: "วันนี้",
  notOut: "ตารางงานวันนี้ยังไม่ออก คุณจะได้รับข้อความใน Crew Chat เมื่อออกแล้ว",
  none: "วันนี้คุณไม่มีงานในตารางงาน",
  morning: "ช่วงเช้า",
  afternoon: "ช่วงบ่าย",
  machine: "เครื่องจักร",
  done: "เสร็จแล้ว",
  notDone: "ไม่เสร็จ",
  why: "ทำไมถึงไม่เสร็จ?",
  whyHint: "เช่น ฝนตก เครื่องเสีย เวลาไม่พอ",
  hours: "ชั่วโมงที่ใช้",
  save: "บันทึก",
  saved: "บันทึกแล้ว",
  undo: "แก้ไข",
  hoursTotal: "ชั่วโมงที่บันทึกวันนี้",
};
export function myDayCopy(lang: string): MyDayCopy {
  return lang === "es" ? es : lang === "th" ? th : en;
}
