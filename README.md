# Kisan Mitra

Next.js app containing the Kisan Mitra frontend and same-origin AI API routes.

```bash
npm install
npm run dev
```

Copy `.env.example` to `.env.local` and set the keys for the integrations you use. `DATABASE_URL` is only needed by the separate ESP32 heartbeat status endpoints. All secrets are server-side; never put them in `NEXT_PUBLIC_*` variables. The app and its API routes run together; there is no separate API server to deploy.

## Integrations

- `OPENAI_API_KEY`: secret used only by the backend to authenticate OpenAI API requests.
- `OPENAI_MODEL`: OpenAI chat model for Mitra and Advisory. Defaults to `gpt-4o-mini`.
- `OPENAI_VISION_MODEL`: image-capable OpenAI model for Diagnose. Defaults to `gpt-4o-mini`.
- `OPENWEATHER_API_KEY`: private OpenWeather API key used by the server-side weather route.
- `OPENWEATHER_CITY`: city query for OpenWeather. Defaults to `Sambalpur,IN`.
- `DEVICE_TOKEN`: required server-side bearer token used to authenticate ESP32 heartbeats.
- `DATABASE_URL`: pooled PostgreSQL connection string used to share and persist ESP32 heartbeat status across Vercel instances.

Mitra, Advisory, and Diagnose use the same-origin Next.js route handlers `/api/assistant`, `/api/advisory`, and `/api/diagnosis`; weather uses `/api/weather`. The three AI endpoints do not check ESP32 status and can be called directly. In the frontend, the Connect Device button runs a 15–30 second simulated connection and stores its state in `sessionStorage` for the current browser tab. It unlocks Diagnose, Advisory, and Mitra in that tab, but does not verify the ESP32 or its Wi-Fi connection. Diagnose sends the selected image from the browser to the Next.js API, which calls OpenAI vision. No image is sent to the ESP32, and ESP32 inference or diagnosis-job polling is not implemented. Diagnosis output is qualitative and does not report a calibrated confidence percentage. Weather uses OpenWeather's geocoding, current weather, and five-day/three-hour forecast APIs; the OpenWeather key remains server-side.

The API routes validate input and apply an in-memory per-IP request limit. Deploy the app behind HTTPS. On the Weather page, enter a city name to see location suggestions, then choose a result to load its conditions and forecast; `OPENWEATHER_CITY` remains the default.

## ESP32 heartbeat prototype

The fixed prototype device is `KM-ESP32-001` (ESP32-S3 N16R8). The Arduino sketch is in `firmware/KisanMitraESP32`. Copy `secrets.example.h` to `secrets.h`, replace its placeholders with your rotated hotspot credentials and device token, and upload the sketch. `secrets.h` is ignored by Git. The sketch targets `https://kishan-mitra-pi.vercel.app` and posts JSON every 30 seconds to `POST /api/device/heartbeat` using `Authorization: Bearer <DEVICE_TOKEN>` and an `X-Device-ID` header. It normalizes the base URL to avoid an extra slash in the endpoint. The payload includes `deviceId`, `status` (`online`), `firmwareVersion`, `modelVersion`, `modelLoaded`, `inferenceReady`, `freeHeap`, `freePsram`, and `rssi`. `GET /api/device/status` reads the latest heartbeat from PostgreSQL; this endpoint is independent from the simulated Connect Device UI state.

Open the sketch in Arduino IDE, install ArduinoJson 7.x, select the ESP32-S3 board, then open Serial Monitor at 115200 baud. A successful heartbeat prints HTTP status `200` and `Heartbeat accepted by the backend.` Error responses are printed for troubleshooting; do not share screenshots that show Wi-Fi passwords or tokens.

Apply `database/schema.sql` once in your PostgreSQL provider's SQL console. Set the provider's pooled connection string as `DATABASE_URL` in local `.env` and Vercel's Production environment, then redeploy. Only the heartbeat and status routes use this database; the AI routes do not depend on it.

The database-backed status is shared across Vercel instances and survives function restarts. The application uses the `postgres` Node.js driver and raw SQL; Prisma is not required.

The Wi-Fi password and bearer token previously shared for this project are exposed; rotate both before use. The sketch's `INSECURE_TLS_TEST_ONLY` setting disables certificate verification. Keep that only for isolated testing; configure CA certificate validation for production HTTPS.

The weather route returns `location`, `current` (`temperature`, `feelsLike`, `high`, `low`, `humidity`, `windSpeed`, `rainChance`, `condition`), and five forecast entries (`day`, `date`, `high`, `low`, `rainChance`, `condition`). Forecast condition values are `rain`, `sun`, or `cloud`. If OpenWeather is unavailable or the key is missing/invalid, the UI shows an error instead of presenting sample values as live.

The Next.js API routes are same-origin with the frontend, so no separate API URL or CORS setup is needed. The ESP32 and phone must still be able to reach each other on the local Wi-Fi network. HTTPS pages may be blocked from calling an HTTP-only device by browser mixed-content rules, so test the chosen deployment origin on the target device.

## Sample content

Farm entries are illustrative UI content, marked as sample/demo data. No live farm storage service is assumed or called.
# kishanMitra2.0
