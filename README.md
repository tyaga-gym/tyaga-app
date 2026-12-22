# `@tyaga-app/app`

Единый React 19 + Vite 6 + PWA + Android Capacitor 8 клиент экосистемы Тяга.

- Потребляет доменную логику, типы, каталог и миграции из `@tyaga-app/core`.
- Потребляет платформо-независимый `handleApi` из `@tyaga-app/api-core` только в офлайн-сборке Android (`vite build --mode device`, `sql.js` + IndexedDB).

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
