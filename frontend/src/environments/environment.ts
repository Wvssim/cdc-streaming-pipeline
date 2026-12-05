// Environnement par défaut (build de production) : le front appelle les vraies APIs
// (documents-api, audit-service, blockchain-service, siem-service, notification-service,
// ocr-service) via src/app/core/api-config.ts. Ne pas activer `demo` ici.
export const environment = {
  demo: false,
};
