# `@tyaga-app/app`

Единый React 19 + Vite 6 + PWA + Android Capacitor 8 клиент экосистемы `@tyaga-app`.

## Роль в архитектуре
- Потребляет доменную логику, типы, каталог и миграции из `@tyaga-app/core`.
- Потребляет платформо-независимый `handleApi` из `@tyaga-app/api-core` только в офлайн-сборке Android (`vite build --mode device`, `sql.js` + IndexedDB).
- **Не обращается** напрямую к `tyaga-verified-core`: опциональная shadow-проверка Rust/Go sidecar живёт исключительно на стороне `tyaga-api`.

## Локальный запуск и конфигурация
- Скопируйте `.env.device.example` в `.env.device` для подключения Android-сборки к облачному API (`VITE_CLOUD_URL`).
- Запустить API + веб одновременно можно из `tyaga-dev` (`make up`, `make up-verifier` или `make up-node`).
- Android-релизы собираются workflow `.github/workflows/android-release.yml` при наличии секретов подписи (`TYAGA_KEYSTORE_*`, `TYAGA_SIGNING_CERT_SHA256`).

## Проверки
```bash
npm ci
npm run check:deps
npm run lint
npm run typecheck
npm run typecheck:tests
npm test
npm run build
```

Браузерные проверки (требуется `npm run build`):
```bash
npx playwright install chromium
CI=1 npm run test:e2e
npm run test:e2e:visual
```

Локально `@tyaga-app/core` и `@tyaga-app/api-core` подключены через `file:../...`; CI и `android-release.yml` делают checkout соседних репо `tyaga-gym/tyaga-core` и `tyaga-gym/tyaga-api` (для приватных репо задайте org-секрет `ORG_READ_TOKEN`).

## Лицензия
Код приложения распространяется по **MIT + NO CLAUDE License (`MITNC-1.0`)** — см. [`LICENSE`](LICENSE). Сторонние библиотеки, шрифты, анатомические карты и данные каталога сохраняют исходные лицензии (`THIRD_PARTY_NOTICES.md`).
