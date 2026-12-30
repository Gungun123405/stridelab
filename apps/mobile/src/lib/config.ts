// Where the backend lives. EXPO_PUBLIC_ variables are read from the .env file when the
// app is bundled. On a real phone, "localhost" means the phone itself, so this must be the
// address of your computer on the same Wi-Fi, for example http://192.168.1.7:3000
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "http://10.0.2.2:3000").replace(/\/$/, "");
