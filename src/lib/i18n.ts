// Sign-in screen copy. Crew pick their language before signing in.
export const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "th", label: "ไทย" },
  { code: "es", label: "Español" },
] as const;
export type Lang = (typeof LANGUAGES)[number]["code"];

export const SIGN_IN_TEXT: Record<Lang, Record<string, string>> = {
  en: {
    title: "Sign in", sub: "We'll send you a code", phone: "Phone number", email: "Email",
    send: "Send code", codeTitle: "Enter your code", sentTo: "Sent to ", verify: "Sign in",
    resend: "Use a different number or email", badPhone: "Enter your full phone number, starting with +",
    badEmail: "Enter a valid email", badCode: "Type all 6 digits", passkey: "Use Face ID or fingerprint", or: "or",
    notFound: "We couldn't find you in Spectre. Ask your superintendent to add you.",
  },
  th: {
    title: "เข้าสู่ระบบ", sub: "เราจะส่งรหัสให้คุณ", phone: "หมายเลขโทรศัพท์", email: "อีเมล",
    send: "ส่งรหัส", codeTitle: "ใส่รหัสของคุณ", sentTo: "ส่งไปที่ ", verify: "เข้าสู่ระบบ",
    resend: "ใช้หมายเลขหรืออีเมลอื่น", badPhone: "ใส่หมายเลขโทรศัพท์เต็ม เริ่มด้วย +",
    badEmail: "ใส่อีเมลให้ถูกต้อง", badCode: "ใส่รหัสให้ครบ 6 หลัก", passkey: "ใช้ Face ID หรือลายนิ้วมือ", or: "หรือ",
    notFound: "ไม่พบชื่อคุณใน Spectre กรุณาให้หัวหน้าเพิ่มชื่อคุณ",
  },
  es: {
    title: "Iniciar sesión", sub: "Te enviaremos un código", phone: "Teléfono", email: "Correo",
    send: "Enviar código", codeTitle: "Escribe tu código", sentTo: "Enviado a ", verify: "Entrar",
    resend: "Usar otro número o correo", badPhone: "Escribe tu número completo, empezando con +",
    badEmail: "Escribe un correo válido", badCode: "Escribe los 6 dígitos", passkey: "Usar Face ID o huella", or: "o",
    notFound: "No te encontramos en Spectre. Pide a tu superintendente que te agregue.",
  },
};
