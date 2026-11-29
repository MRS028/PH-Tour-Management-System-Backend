/**
 * Tests import the Express app without a database. env.ts refuses to start when a required
 * variable is missing, so CI gets harmless placeholders (a local .env, when present, still wins).
 */
process.env.NODE_ENV = "test"; // also switches the rate limiters off
const placeholders: Record<string, string> = {
  PORT: "5000",
  DB_URL: "mongodb://127.0.0.1:27017/tourpro-test",
  JWT_SECRET: "test-secret",
  JWT_EXPIRES_IN: "1d",
  BCRYPT_SALT_ROUNDS: "4",
  SUPER_ADMIN_EMAIL: "admin@example.com",
  SUPER_ADMIN_PASSWORD: "Admin@1234",
  JWT_REFRESH_SECRET: "test-refresh-secret",
  JWT_REFRESH_EXPIRES_IN: "7d",
  EXPRESS_SESSION_SECRET: "test-session",
  FRONTEND_URL: "http://localhost:3000",
  GOOGLE_CLIENT_ID: "test",
  GOOGLE_CLIENT_SECRET: "test",
  GOOGLE_CALLBACK_URL: "http://localhost:5000/api/v1/auth/google/callback",
  CLOUDINARY_CLOUD_NAME: "test",
  CLOUDINARY_API_KEY: "test",
  CLOUDINARY_API_SECRET: "test",
  CLOUDINARY_URL: "cloudinary://test:test@test",
  CLOUDINARY_FOLDER: "test",
  SSL_COMMERZ_STORE_ID: "test",
  SSL_COMMERZ_STORE_PASSWORD: "test",
  SSL_COMMERZ_PAYMNET_API: "https://sandbox.sslcommerz.com/gwprocess/v4/api.php",
  SSL_COMMERZ_VALIDATION_API: "https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php",
  SSL_COMMERZ_SUCCESS_BACKEND_URL: "http://localhost:5000/api/v1/payment/success",
  SSL_COMMERZ_FAIL_BACKEND_URL: "http://localhost:5000/api/v1/payment/fail",
  SSL_COMMERZ_CANCEL_BACKEND_URL: "http://localhost:5000/api/v1/payment/cancel",
  SSL_COMMERZ_SUCCESS_FRONTEND_URL: "http://localhost:3000/payment/success",
  SSL_COMMERZ_FAIL_FRONTEND_URL: "http://localhost:3000/payment/fail",
  SSL_COMMERZ_CANCEL_FRONTEND_URL: "http://localhost:3000/payment/cancel",
};
for (const [key, value] of Object.entries(placeholders)) process.env[key] ??= value;
